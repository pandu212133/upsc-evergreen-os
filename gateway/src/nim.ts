/**
 * NVIDIA NIM client with capability routing, diagnostics, bounded exponential backoff + jitter,
 * <think> stripping, and resilient JSON normalization & truncation recovery.
 */

export interface NimDiagnostics {
  ok: boolean;
  status: number;
  code: string;
  message: string;
  model?: string;
}

const DEFAULT_FAST_MODEL = 'meta/llama-3.1-8b-instruct';
const DEFAULT_DEEP_MODEL = 'deepseek-ai/deepseek-r1';

export function diagnoseNimHttpStatus(status: number, model?: string): NimDiagnostics {
  switch (status) {
    case 401:
      return {
        ok: false,
        status,
        code: 'INVALID_API_KEY',
        message: 'HTTP 401: Invalid or expired NVIDIA NIM API key (nvapi-...). Re-enter your key in AI Vault.',
        model,
      };
    case 403:
      return {
        ok: false,
        status,
        code: 'FORBIDDEN_MODEL',
        message: `HTTP 403: Your NVIDIA NIM account does not have access to ${model || 'this model'}.`,
        model,
      };
    case 404:
      return {
        ok: false,
        status,
        code: 'MODEL_NOT_FOUND',
        message: `HTTP 404: Model "${model || 'unknown'}" was not found on NVIDIA NIM. Refresh live models in Vault.`,
        model,
      };
    case 410:
      return {
        ok: false,
        status,
        code: 'MODEL_RETIRED',
        message: `HTTP 410: Model ${model || ''} has been retired/deprecated by NVIDIA NIM. Refresh /api/models to pick an active model.`,
        model,
      };
    case 429:
      return {
        ok: false,
        status,
        code: 'RATE_LIMITED',
        message: 'HTTP 429: NVIDIA NIM rate limit or free credit quota reached. Retry after a short cooldown.',
        model,
      };
    default:
      if (status >= 500) {
        return {
          ok: false,
          status,
          code: 'UPSTREAM_ERROR',
          message: `HTTP ${status}: NVIDIA NIM upstream service error. Bounded retries exhausted.`,
          model,
        };
      }
      return {
        ok: false,
        status,
        code: 'REQUEST_ERROR',
        message: `HTTP ${status}: Request rejected by NVIDIA NIM.`,
        model,
      };
  }
}

async function sleepWithJitter(attempt: number): Promise<void> {
  const baseMs = 350 * Math.pow(2, attempt);
  const jitterMs = Math.floor(Math.random() * 250);
  await new Promise((resolve) => setTimeout(resolve, baseMs + jitterMs));
}

export async function fetchNimWithBackoff(
  url: string,
  init: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let lastResponse: Response | undefined;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, init);
    if (res.status !== 429 && res.status < 500) {
      return res;
    }
    lastResponse = res;
    if (attempt < maxRetries) {
      await sleepWithJitter(attempt);
    }
  }
  return lastResponse!;
}

export interface DiscoveredModel {
  id: string;
  tier: 'fast' | 'deep';
}

export async function discoverNimModels(baseUrl: string, apiKey: string): Promise<{
  models: DiscoveredModel[];
  recommendedFast: string;
  recommendedDeep: string;
}> {
  const res = await fetchNimWithBackoff(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!res.ok) {
    const diag = diagnoseNimHttpStatus(res.status);
    throw new Error(diag.message);
  }

  const payload = (await res.json()) as { data?: Array<{ id: string }> };
  const excludedTerms = [
    'embed',
    'rerank',
    'guard',
    'shield',
    'sdxl',
    'flux',
    'diffusion',
    'whisper',
    'tts',
    'asr',
    'nmt',
    'translate',
    'riva',
    'safety',
    'moderation',
    'gliner',
    'nvclip',
    'deplot',
    'kosmos',
    'paligemma',
    'vila',
    'neva',
    'retriever',
    'parse',
    'nemotron-parse',
    'reward',
  ];
  const rawIds = (payload.data || [])
    .map((m) => m.id)
    .filter((id) => Boolean(id) && !excludedTerms.some((term) => id.toLowerCase().includes(term)));

  const models: DiscoveredModel[] = rawIds.map((id) => {
    const lower = id.toLowerCase();
    const isDeep =
      lower.includes('r1') ||
      lower.includes('70b') ||
      lower.includes('405b') ||
      lower.includes('72b') ||
      lower.includes('large') ||
      lower.includes('thinking');
    return { id, tier: isDeep ? 'deep' : 'fast' };
  });

  const preferredFast = [
    'meta/llama-3.1-8b-instruct',
    'meta/llama-3.2-3b-instruct',
    'qwen/qwen2.5-7b-instruct',
    'mistralai/mistral-7b-instruct',
    'google/gemma-2-9b-it',
  ];
  const preferredDeep = [
    'meta/llama-3.3-70b-instruct',
    'meta/llama-3.1-70b-instruct',
    'qwen/qwen2.5-72b-instruct',
    'deepseek-ai/deepseek-r1',
    'mistralai/mistral-large-2-instruct',
  ];

  const recommendedFast =
    preferredFast.find((p) => models.some((m) => m.id === p)) ||
    models.find((m) => m.tier === 'fast' && m.id.includes('instruct'))?.id ||
    models.find((m) => m.tier === 'fast')?.id ||
    DEFAULT_FAST_MODEL;

  const recommendedDeep =
    preferredDeep.find((p) => models.some((m) => m.id === p)) ||
    models.find((m) => m.tier === 'deep' && m.id.includes('instruct'))?.id ||
    models.find((m) => m.tier === 'deep')?.id ||
    DEFAULT_DEEP_MODEL;

  return { models, recommendedFast, recommendedDeep };
}

/**
 * Strips <think>...</think> reasoning blocks and Markdown code fences.
 */
export function stripThinkAndFences(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fencedMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  return withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

/**
 * Normalizes slightly malformed LLM JSON (trailing commas, missing array commas)
 * and recovers truncated JSON arrays/objects.
 */
export function parseResilientJson<T = unknown>(rawContent: string, reasoningFallback?: string): T {
  const candidates = [rawContent, reasoningFallback].filter(
    (c): c is string => typeof c === 'string' && c.trim().length > 0
  );

  for (const candidate of candidates) {
    let cleaned = stripThinkAndFences(candidate);
    const firstBrace = cleaned.search(/[\{\[]/);
    if (firstBrace > 0) {
      cleaned = cleaned.slice(firstBrace);
    }

    const normalized = cleaned
      .replace(/\}\s*(?=\{)/g, '},')
      .replace(/,\s*([}\]])/g, '$1');

    try {
      return JSON.parse(normalized) as T;
    } catch {
      const lastObjEnd = normalized.lastIndexOf('}');
      const lastArrEnd = normalized.lastIndexOf(']');
      const cutPos = Math.max(lastObjEnd, lastArrEnd);
      if (cutPos > 0) {
        const sliced = normalized.slice(0, cutPos + 1).replace(/,\s*$/, '');
        const openBrackets = (sliced.match(/\[/g) || []).length - (sliced.match(/\]/g) || []).length;
        const openBraces = (sliced.match(/\{/g) || []).length - (sliced.match(/\}/g) || []).length;
        const suffix = ']'.repeat(Math.max(0, openBrackets)) + '}'.repeat(Math.max(0, openBraces));
        try {
          return JSON.parse(sliced + suffix) as T;
        } catch {
          // try next candidate
        }
      }
    }
  }

  throw new Error('Unable to parse structured JSON from AI response.');
}
