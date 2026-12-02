import {
  diagnoseNimHttpStatus,
  discoverNimModels,
  fetchNimWithBackoff,
  parseResilientJson,
  stripThinkAndFences,
} from './nim';
import { fetchAllUpscFeeds, fetchBriefingWindow } from './rss';
import { runPublicSearch } from './search';
import { safeFetchExternal, SsrfBlockedError } from './ssrf';

export interface Env {
  APP_KV: KVNamespace;
  APP_VERSION?: string;
  NVIDIA_NIM_BASE_URL?: string;
  NVIDIA_API_KEY?: string;
  GATEWAY_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
}

const DIGEST_KV_KEY = 'upsc:digest:latest';
const DEFAULT_ALLOWED_ORIGINS = ['https://pandu212133.github.io'];

function resolveAllowedOrigin(origin: string | null | undefined, env?: Env): string {
  if (!origin) return DEFAULT_ALLOWED_ORIGINS[0];
  const configured = env?.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const allowed = [...DEFAULT_ALLOWED_ORIGINS, ...configured];
  if (allowed.includes(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return DEFAULT_ALLOWED_ORIGINS[0];
}

function corsHeaders(origin?: string | null, env?: Env): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(origin, env),
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-NIM-Key, X-Gateway-Token',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(data: unknown, status = 200, origin?: string | null, env?: Env): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin, env),
    },
  });
}

async function checkRateLimit(request: Request, env: Env, bucket: string, limitPerMin = 30): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const minuteKey = `rl:${bucket}:${ip}:${Math.floor(Date.now() / 60_000)}`;
  const raw = await env.APP_KV.get(minuteKey).catch(() => null);
  const count = raw ? Number.parseInt(raw, 10) || 0 : 0;
  if (count >= limitPerMin) return false;
  await env.APP_KV.put(minuteKey, String(count + 1), { expirationTtl: 120 }).catch(() => undefined);
  return true;
}

function resolveNimApiKey(request: Request, env: Env): { key: string | null; mode: 'byok' | 'gateway' | 'none' } {
  const byok = request.headers.get('X-NIM-Key')?.trim();
  if (byok && byok.startsWith('nvapi-')) {
    return { key: byok, mode: 'byok' };
  }

  const gatewayToken = request.headers.get('X-Gateway-Token')?.trim();
  if (env.NVIDIA_API_KEY && env.GATEWAY_TOKEN && gatewayToken === env.GATEWAY_TOKEN) {
    return { key: env.NVIDIA_API_KEY, mode: 'gateway' };
  }

  return { key: null, mode: 'none' };
}

function landingHtml(version: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>UPSC Evergreen OS Gateway</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0b1120; color: #e2e8f0; margin: 0; padding: 2rem; }
    .card { max-width: 680px; margin: 2rem auto; background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 1.75rem; }
    h1 { margin-top: 0; font-size: 1.4rem; color: #38bdf8; }
    code { background: #1e293b; padding: 0.15rem 0.4rem; border-radius: 6px; font-size: 0.9rem; }
    ul { line-height: 1.8; padding-left: 1.25rem; }
    .badge { display: inline-block; background: #064e3b; color: #6ee7b7; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.8rem; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">LIVE · v${version}</span>
    <h1>UPSC Evergreen OS — Cloudflare Gateway</h1>
    <p>Zero-cost, SSRF-protected API gateway for Daily UPSC Digest (KV + 6h Cron), NVIDIA NIM BYOK routing, and zero-key academic/government retrieval.</p>
    <ul>
      <li><code>GET /health</code> — Gateway health &amp; KV status</li>
      <li><code>GET /api/providers</code> — Available zero-key search &amp; RSS sources</li>
      <li><code>GET /api/digest</code> — Cached 6-hour IST UPSC digest</li>
      <li><code>POST /api/digest/sync</code> — Trigger live RSS &amp; cluster refresh</li>
      <li><code>GET /api/models</code> — Live NVIDIA NIM model discovery</li>
      <li><code>POST /api/test</code> — Verify NVIDIA NIM key &amp; diagnostics</li>
      <li><code>POST /api/chat</code> — Dual-track synthesis proxy</li>
      <li><code>POST /api/fetch</code> — SSRF-safe external URL extractor</li>
      <li><code>POST /api/search</code> — Wikipedia, OpenAlex, Crossref, arXiv, Europe PMC</li>
    </ul>
  </div>
</body>
</html>`;
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    const digest = await fetchAllUpscFeeds();
    if (digest.totalItems > 0) {
      await env.APP_KV.put(DIGEST_KV_KEY, JSON.stringify(digest), { expirationTtl: 60 * 60 * 24 * 7 });
    }
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const url = new URL(request.url);
    const version = env.APP_VERSION || '1.0.0';
    const nimBase = env.NVIDIA_NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    }

    if (request.method === 'GET' && url.pathname === '/') {
      const accept = request.headers.get('Accept') || '';
      if (accept.includes('application/json')) {
        return jsonResponse({ service: 'upsc-evergreen-gateway', version, status: 'ok' }, 200, origin, env);
      }
      return new Response(landingHtml(version), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...corsHeaders(origin, env) },
      });
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      const hasKv = Boolean(env.APP_KV);
      return jsonResponse(
        {
          status: 'ok',
          version,
          kvBound: hasKv,
          timestamp: new Date().toISOString(),
        },
        200,
        origin
      );
    }

    if (request.method === 'GET' && url.pathname === '/api/providers') {
      return jsonResponse(
        {
          version,
          ai: {
            provider: 'NVIDIA NIM',
            modes: ['byok', ...(env.NVIDIA_API_KEY ? ['gateway'] : [])],
          },
          rssFeeds: [
            'PIB India (Official)',
            'RBI Press Releases',
            'SEBI Official Releases',
            'MEA (External Affairs)',
            'The Hindu (National, Economy, IR, Environment, AP)',
            'Indian Express (Explained)',
          ],
          searchAdapters: [
            'govin',
            'prs',
            'sc',
            'appsc',
            'wikipedia',
            'openalex',
            'crossref',
            'arxiv',
            'europepmc',
          ],
        },
        200,
        origin
      );
    }

    if (request.method === 'GET' && url.pathname === '/api/digest') {
      const cached = await env.APP_KV.get(DIGEST_KV_KEY);
      if (cached) {
        return new Response(cached, {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin, env) },
        });
      }
      const fresh = await fetchAllUpscFeeds();
      if (fresh.totalItems > 0) {
        await env.APP_KV.put(DIGEST_KV_KEY, JSON.stringify(fresh), { expirationTtl: 60 * 60 * 24 * 7 });
      }
      return jsonResponse(fresh, 200, origin, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/briefing') {
      const allowed = await checkRateLimit(request, env, 'briefing', 12);
      if (!allowed) {
        return jsonResponse({ error: 'Rate limit exceeded for briefing. Try again in 1 minute.' }, 429, origin, env);
      }
      const body = (await request.json().catch(() => ({}))) as {
        date?: string;
        window?: '06-18' | '18-06';
      };
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const dateStr = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : yesterday;
      const win = body.window === '18-06' ? '18-06' : '06-18';
      try {
        const briefing = await fetchBriefingWindow(dateStr, win);
        return jsonResponse({ ok: true, ...briefing }, 200, origin, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: (err as Error).message }, 400, origin, env);
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/digest/sync') {
      const allowed = await checkRateLimit(request, env, 'sync', 6);
      if (!allowed) {
        return jsonResponse({ error: 'Rate limit exceeded for digest sync. Try again in 1 minute.' }, 429, origin, env);
      }
      const fresh = await fetchAllUpscFeeds();
      if (fresh.totalItems > 0) {
        await env.APP_KV.put(DIGEST_KV_KEY, JSON.stringify(fresh), { expirationTtl: 60 * 60 * 24 * 7 });
        return jsonResponse(fresh, 200, origin, env);
      }
      const previous = await env.APP_KV.get(DIGEST_KV_KEY);
      if (previous) {
        const parsed = JSON.parse(previous) as Record<string, unknown>;
        return jsonResponse({ ...parsed, stale: true, failedSources: fresh.failedSources }, 200, origin, env);
      }
      return jsonResponse(fresh, 200, origin, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/briefing') {
      const allowed = await checkRateLimit(request, env, 'briefing', 12);
      if (!allowed) {
        return jsonResponse({ error: 'Rate limit exceeded for briefing. Try again in 1 minute.' }, 429, origin, env);
      }
      const body = (await request.json().catch(() => ({}))) as {
        date?: string;
        window?: '06-18' | '18-06';
      };
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const dateStr = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : yesterday;
      const win = body.window === '18-06' ? '18-06' : '06-18';
      try {
        const briefing = await fetchBriefingWindow(dateStr, win);
        return jsonResponse({ ok: true, ...briefing }, 200, origin, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: (err as Error).message }, 400, origin, env);
      }
    }

    if (request.method === 'GET' && url.pathname === '/api/models') {
      const { key } = resolveNimApiKey(request, env);
      if (!key) {
        return jsonResponse({ error: 'Missing NVIDIA NIM API key (X-NIM-Key or X-Gateway-Token).' }, 401, origin);
      }
      try {
        const discovered = await discoverNimModels(nimBase, key);
        return jsonResponse(discovered, 200, origin);
      } catch (err) {
        return jsonResponse({ error: (err as Error).message }, 502, origin);
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/test') {
      const { key, mode } = resolveNimApiKey(request, env);
      if (!key) {
        return jsonResponse(
          { ok: false, status: 401, code: 'MISSING_KEY', message: 'Provide nvapi-... in AI Vault.' },
          401,
          origin
        );
      }
      const body = (await request.json().catch(() => ({}))) as { model?: string };
      const model = body.model || 'meta/llama-3.1-8b-instruct';

      const res = await fetchNimWithBackoff(`${nimBase}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Reply with OK' }],
          max_tokens: 8,
          temperature: 0,
        }),
      });

      if (!res.ok) {
        const diag = diagnoseNimHttpStatus(res.status, model);
        return jsonResponse(diag, res.status, origin);
      }

      return jsonResponse({ ok: true, status: 200, mode, model, message: 'NVIDIA NIM connection verified.' }, 200, origin);
    }

    if (request.method === 'POST' && url.pathname === '/api/chat') {
      const { key } = resolveNimApiKey(request, env);
      if (!key) {
        return jsonResponse({ error: 'Missing NVIDIA NIM API key.' }, 401, origin);
      }

      const body = (await request.json().catch(() => ({}))) as {
        model?: string;
        messages?: Array<{ role: string; content: string }>;
        expectJson?: boolean;
        maxTokens?: number;
        temperature?: number;
      };

      if (!body.messages || body.messages.length === 0) {
        return jsonResponse({ error: 'messages array is required.' }, 400, origin);
      }

      let model = body.model || 'meta/llama-3.1-8b-instruct';
      if (/translate|riva|embed|rerank|guard/i.test(model)) {
        try {
          const discovered = await discoverNimModels(nimBase, key);
          model = discovered.recommendedFast;
        } catch {
          model = 'meta/llama-3.1-8b-instruct';
        }
      }
      let res = await fetchNimWithBackoff(`${nimBase}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: body.messages,
          max_tokens: Math.min(body.maxTokens || 2400, 4096),
          temperature: body.temperature ?? 0.2,
        }),
      });

      // Auto-discover an active model if the configured/default model returns 404 or 410
      if (res.status === 404 || res.status === 410) {
        try {
          const discovered = await discoverNimModels(nimBase, key);
          const fallbackModel =
            model.toLowerCase().includes('r1') || model.toLowerCase().includes('70b')
              ? discovered.recommendedDeep
              : discovered.recommendedFast;
          if (fallbackModel && fallbackModel !== model) {
            model = fallbackModel;
            res = await fetchNimWithBackoff(`${nimBase}/chat/completions`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${key}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model,
                messages: body.messages,
                max_tokens: Math.min(body.maxTokens || 2400, 4096),
                temperature: body.temperature ?? 0.2,
              }),
            });
          }
        } catch {
          // fall through to standard diagnostics
        }
      }

      if (!res.ok) {
        const diag = diagnoseNimHttpStatus(res.status, model);
        return jsonResponse(diag, res.status, origin, env);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content || '';
      const reasoning = data.choices?.[0]?.message?.reasoning_content || '';

      if (body.expectJson) {
        try {
          const parsed = parseResilientJson(rawContent, reasoning);
          return jsonResponse({ ok: true, model, json: parsed, raw: stripThinkAndFences(rawContent) }, 200, origin, env);
        } catch (err) {
          // Retry once with a stronger discovered instruct model if the first model failed JSON
          try {
            const discovered = await discoverNimModels(nimBase, key);
            const stronger = discovered.recommendedDeep !== model ? discovered.recommendedDeep : discovered.recommendedFast;
            if (stronger && stronger !== model) {
              const retryRes = await fetchNimWithBackoff(`${nimBase}/chat/completions`, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${key}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  model: stronger,
                  messages: body.messages,
                  max_tokens: Math.min(body.maxTokens || 2400, 4096),
                  temperature: 0.15,
                }),
              });
              if (retryRes.ok) {
                const retryData = (await retryRes.json()) as {
                  choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
                };
                const rRaw = retryData.choices?.[0]?.message?.content || '';
                const rReason = retryData.choices?.[0]?.message?.reasoning_content || '';
                const parsedRetry = parseResilientJson(rRaw, rReason);
                return jsonResponse({ ok: true, model: stronger, json: parsedRetry, raw: stripThinkAndFences(rRaw) }, 200, origin, env);
              }
            }
          } catch {
            // fall through to diagnostic 422
          }

          const preview = stripThinkAndFences(rawContent || reasoning).slice(0, 140);
          return jsonResponse(
            {
              ok: false,
              error: `${(err as Error).message} (model: ${model}, preview: ${preview || 'empty'})`,
              raw: stripThinkAndFences(rawContent || reasoning),
            },
            422,
            origin,
            env
          );
        }
      }

      return jsonResponse(
        { ok: true, model, content: stripThinkAndFences(rawContent || reasoning) },
        200,
        origin
      );
    }

    if (request.method === 'POST' && url.pathname === '/api/fetch') {
      const allowed = await checkRateLimit(request, env, 'fetch', 20);
      if (!allowed) {
        return jsonResponse({ ok: false, error: 'Rate limit exceeded for /api/fetch.' }, 429, origin, env);
      }
      const body = (await request.json().catch(() => ({}))) as { url?: string };
      if (!body.url) {
        return jsonResponse({ error: 'url is required.' }, 400, origin, env);
      }
      try {
        const result = await safeFetchExternal(body.url);
        return jsonResponse({ ok: true, ...result }, 200, origin, env);
      } catch (err) {
        const status = err instanceof SsrfBlockedError ? 403 : 502;
        return jsonResponse({ ok: false, error: (err as Error).message }, status, origin, env);
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/search') {
      const allowed = await checkRateLimit(request, env, 'search', 30);
      if (!allowed) {
        return jsonResponse({ ok: false, error: 'Rate limit exceeded for /api/search.' }, 429, origin, env);
      }
      const body = (await request.json().catch(() => ({}))) as { query?: string; providers?: string[] };
      if (!body.query || body.query.trim().length < 2) {
        return jsonResponse({ error: 'query (min 2 chars) is required.' }, 400, origin);
      }
      const results = await runPublicSearch(body.query.trim(), body.providers || []);
      return jsonResponse({ ok: true, query: body.query.trim(), count: results.length, results }, 200, origin);
    }

    return jsonResponse({ error: 'Not Found', path: url.pathname }, 404, origin);
  },
};
