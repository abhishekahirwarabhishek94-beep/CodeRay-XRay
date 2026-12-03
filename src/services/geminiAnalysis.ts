import { ExplanationLanguage, LanguageId } from '../engine/types';

export type GeminiAnalyzeMode = 'explain' | 'summary-bigo' | 'insights-errors';

export interface ExplainAiResult {
  mode: 'explain';
  lineSummary: string;
  whyItMatters: string;
  beginnerAnalogy: string;
  executionTakeaway: string;
  memoryOrFlowTip: string;
}

export interface SummaryBigOAiResult {
  mode: 'summary-bigo';
  conciseSummary: string;
  timeComplexity: string;
  spaceComplexity: string;
  complexityReasoning: string[];
  optimizationHint: string;
}

export interface InsightsErrorsAiResult {
  mode: 'insights-errors';
  overallAssessment: string;
  prioritizedFixes: Array<{
    title: string;
    line: number;
    rootCause: string;
    howToFix: string;
  }>;
  qualityImprovements: string[];
}

export type GeminiAiResult =
  | ExplainAiResult
  | SummaryBigOAiResult
  | InsightsErrorsAiResult;

export interface GeminiDiagnosticContext {
  code: string;
  severity: string;
  line: number;
  message: string;
}

export interface GeminiAnalyzeParams {
  mode: GeminiAnalyzeMode;
  language: LanguageId;
  explanationLang: ExplanationLanguage;
  consentAccepted: boolean;
  code: string;
  activeLine?: number;
  activeLineCode?: string;
  updatedVariables?: string[];
  diagnostics?: GeminiDiagnosticContext[];
  staticTimeComplexityHint?: string;
  haltedReasonHint?: string;
}

export type GeminiClientResponse<T extends GeminiAiResult = GeminiAiResult> =
  | {
      ok: true;
      data: T;
      model: string;
      cached: boolean;
      remainingDaily?: number;
    }
  | {
      ok: false;
      code: string;
      message: string;
      retryAfterSeconds?: number;
      aborted?: boolean;
      fallbackRecommended: true;
    };

const MAX_CACHE_ENTRIES = 48;
const responseCache = new Map<string, { data: GeminiAiResult; model: string }>();

function fnv1aHash(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function buildGeminiCacheKey(params: GeminiAnalyzeParams): string {
  const diagSig = (params.diagnostics ?? [])
    .slice(0, 8)
    .map((d) => `${d.code}:${d.line}:${d.message.slice(0, 80)}`)
    .join('|');
  const varsSig = (params.updatedVariables ?? []).slice(0, 8).join('|');
  return [
    params.mode,
    params.language,
    params.explanationLang,
    params.mode === 'explain' ? String(params.activeLine ?? 0) : '',
    fnv1aHash(params.code),
    fnv1aHash(varsSig),
    fnv1aHash(diagSig),
  ].join('::');
}

function setLruCache(key: string, value: { data: GeminiAiResult; model: string }): void {
  if (responseCache.has(key)) {
    responseCache.delete(key);
  } else if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) {
      responseCache.delete(oldestKey);
    }
  }
  responseCache.set(key, value);
}

export function getCachedGeminiAnalysis<T extends GeminiAiResult>(
  params: GeminiAnalyzeParams
): { data: T; model: string } | null {
  const key = buildGeminiCacheKey(params);
  const hit = responseCache.get(key);
  if (!hit || hit.data.mode !== params.mode) return null;
  // Refresh LRU recency
  responseCache.delete(key);
  responseCache.set(key, hit);
  return { data: hit.data as T, model: hit.model };
}

export function clearGeminiClientCacheForTests(): void {
  responseCache.clear();
}

export async function requestGeminiAnalysis<T extends GeminiAiResult>(
  params: GeminiAnalyzeParams,
  options?: {
    signal?: AbortSignal;
    forceRefresh?: boolean;
    fetchImpl?: typeof fetch;
  }
): Promise<GeminiClientResponse<T>> {
  if (!params.consentAccepted) {
    return {
      ok: false,
      code: 'CONSENT_REQUIRED',
      message: 'Please accept the free-tier Gemini data notice before sending code.',
      fallbackRecommended: true,
    };
  }

  if (!params.code.trim()) {
    return {
      ok: false,
      code: 'EMPTY_CODE',
      message: 'Write some code first to run AI analysis.',
      fallbackRecommended: true,
    };
  }

  if (!options?.forceRefresh) {
    const cached = getCachedGeminiAnalysis<T>(params);
    if (cached) {
      return {
        ok: true,
        data: cached.data,
        model: cached.model,
        cached: true,
      };
    }
  }

  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      code: 'NETWORK_UNAVAILABLE',
      message: 'Network fetch is unavailable. Showing offline deterministic analysis.',
      fallbackRecommended: true,
    };
  }

  try {
    const response = await fetchImpl('/api/ai/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
      signal: options?.signal,
    });

    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      error?: string;
      model?: string;
      data?: T;
      retryAfterSeconds?: number;
      quota?: { remainingDaily?: number };
    } | null;

    if (!response.ok || !payload?.ok || !payload.data) {
      return {
        ok: false,
        code: payload?.code ?? `HTTP_${response.status}`,
        message:
          payload?.error ??
          'Gemini AI could not complete the request. Showing local deterministic analysis.',
        retryAfterSeconds: payload?.retryAfterSeconds,
        fallbackRecommended: true,
      };
    }

    const cacheKey = buildGeminiCacheKey(params);
    const model = payload.model ?? 'gemini-3.5-flash-lite';
    setLruCache(cacheKey, { data: payload.data, model });

    return {
      ok: true,
      data: payload.data,
      model,
      cached: false,
      remainingDaily: payload.quota?.remainingDaily,
    };
  } catch (err) {
    const isAborted =
      err instanceof Error && (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    return {
      ok: false,
      code: isAborted ? 'CANCELLED' : 'NETWORK_ERROR',
      message: isAborted
        ? 'AI request cancelled.'
        : 'Unable to reach /api/ai/analyze right now. Showing local deterministic analysis.',
      aborted: isAborted,
      fallbackRecommended: true,
    };
  }
}
