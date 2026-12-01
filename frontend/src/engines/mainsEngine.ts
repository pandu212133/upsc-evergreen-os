import { loadGatewayConfig } from './vault';

export interface MainsRubricBreakdown {
  questionDemand: number; // /2
  introContext: number; // /1
  coreArguments: number; // /4
  multidimensional: number; // /2
  factsEvidence: number; // /2
  criticalBalance: number; // /1
  structurePresentation: number; // /1
  wayForwardConclusion: number; // /2
}

export interface MainsEvaluationResult {
  totalScore: number; // /15
  breakdown: MainsRubricBreakdown;
  strengths: string[];
  missingDimensions: string[];
  actionableImprovements: string[];
}

function clamp(n: unknown, max: number): number {
  const num = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Math.max(0, Math.min(max, Math.round(num * 10) / 10));
}

export function normalizeMainsEvaluation(raw: Partial<MainsEvaluationResult> | undefined): MainsEvaluationResult {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const b: Partial<MainsRubricBreakdown> =
    safe.breakdown && typeof safe.breakdown === 'object' ? safe.breakdown : {};

  const breakdown: MainsRubricBreakdown = {
    questionDemand: clamp(b.questionDemand, 2),
    introContext: clamp(b.introContext, 1),
    coreArguments: clamp(b.coreArguments, 4),
    multidimensional: clamp(b.multidimensional, 2),
    factsEvidence: clamp(b.factsEvidence, 2),
    criticalBalance: clamp(b.criticalBalance, 1),
    structurePresentation: clamp(b.structurePresentation, 1),
    wayForwardConclusion: clamp(b.wayForwardConclusion, 2),
  };

  const totalScore = Number(
    (
      breakdown.questionDemand +
      breakdown.introContext +
      breakdown.coreArguments +
      breakdown.multidimensional +
      breakdown.factsEvidence +
      breakdown.criticalBalance +
      breakdown.structurePresentation +
      breakdown.wayForwardConclusion
    ).toFixed(1)
  );

  const toList = (v: unknown) =>
    Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean) : [];

  return {
    totalScore,
    breakdown,
    strengths: toList(safe.strengths),
    missingDimensions: toList(safe.missingDimensions),
    actionableImprovements: toList(safe.actionableImprovements),
  };
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export async function evaluateMainsAnswer(params: {
  question: string;
  answerText: string;
  wordLimit: 150 | 250;
  nimKey: string;
}): Promise<MainsEvaluationResult> {
  const cfg = loadGatewayConfig();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-NIM-Key': params.nimKey,
  };
  if (cfg.gatewayToken) {
    headers['X-Gateway-Token'] = cfg.gatewayToken;
  }

  const systemPrompt = `You are a strict UPSC CSE Mains evaluator. Evaluate the aspirant's answer against the 15-mark rubric.
Return STRICT JSON:
{
  "breakdown": {
    "questionDemand": 0-2,
    "introContext": 0-1,
    "coreArguments": 0-4,
    "multidimensional": 0-2,
    "factsEvidence": 0-2,
    "criticalBalance": 0-1,
    "structurePresentation": 0-1,
    "wayForwardConclusion": 0-2
  },
  "strengths": ["2-3 specific strengths"],
  "missingDimensions": ["2-3 missing UPSC dimensions, committees, or data points"],
  "actionableImprovements": ["2-3 concrete edits to gain +2 to +3 marks"]
}`;

  const res = await fetch(`${cfg.gatewayUrl.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: cfg.deepModel,
      expectJson: true,
      maxTokens: 1600,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Question (${params.wordLimit} words): ${params.question}\n\nAspirant Answer (${countWords(
            params.answerText
          )} words):\n${params.answerText}`,
        },
      ],
    }),
  });

  const data = (await res.json()) as {
    ok: boolean;
    json?: Partial<MainsEvaluationResult>;
    error?: string;
    message?: string;
  };

  if (!res.ok || !data.ok || !data.json) {
    throw new Error(data.message || data.error || `Mains evaluation failed (HTTP ${res.status})`);
  }

  return normalizeMainsEvaluation(data.json);
}
