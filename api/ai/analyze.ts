import { EnvRecord, getServerConfig } from '../_lib/config';
import { GeminiClientLike, runGeminiAnalysis } from '../_lib/geminiService';
import { logApiEvent } from '../_lib/logger';
import { enforceRateLimit, FetchLike, ResolveAuthenticatedUser } from '../_lib/rateLimit';
import { readBoundedJsonBody, validateAnalyzePayload, verifyRequestOrigin } from '../_lib/validation';

export interface AnalyzeHandlerDeps {
  env?: EnvRecord;
  geminiClient?: GeminiClientLike;
  rateLimitFetch?: FetchLike;
  resolveAuthUser?: ResolveAuthenticatedUser;
  nowMs?: () => number;
}

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...BASE_HEADERS,
      ...(extraHeaders ?? {}),
    },
  });
}

export function createAnalyzeHandler(deps?: AnalyzeHandlerDeps) {
  return async function handleAnalyze(request: Request): Promise<Response> {
    const startMs = Date.now();
    const requestId =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID().slice(0, 12)
        : String(startMs);

    if (request.method.toUpperCase() !== 'POST') {
      logApiEvent({
        requestId,
        status: 405,
        code: 'METHOD_NOT_ALLOWED',
        durationMs: Date.now() - startMs,
      });
      return jsonResponse(
        405,
        {
          ok: false,
          code: 'METHOD_NOT_ALLOWED',
          error: 'Only POST requests are supported.',
          fallbackRecommended: true,
        },
        { Allow: 'POST' }
      );
    }

    const config = getServerConfig(deps?.env);

    const originCheck = verifyRequestOrigin(request, config.allowedOrigins, config.isProduction);
    if (!originCheck.ok) {
      const status = originCheck.status ?? 403;
      const code = originCheck.errorCode ?? 'FORBIDDEN_ORIGIN';
      logApiEvent({
        requestId,
        status,
        code,
        durationMs: Date.now() - startMs,
      });
      return jsonResponse(status, {
        ok: false,
        code,
        error: originCheck.message ?? 'Forbidden origin.',
        fallbackRecommended: true,
      });
    }

    const rawBody = await readBoundedJsonBody(request);
    if (!rawBody.ok) {
      const status = rawBody.status ?? 400;
      const code = rawBody.errorCode ?? 'INVALID_BODY';
      logApiEvent({
        requestId,
        status,
        code,
        durationMs: Date.now() - startMs,
      });
      return jsonResponse(status, {
        ok: false,
        code,
        error: rawBody.message ?? 'Invalid request body.',
        fallbackRecommended: true,
      });
    }

    const validated = validateAnalyzePayload(rawBody.data);
    if (!validated.ok || !validated.data) {
      const status = validated.status ?? 400;
      const code = validated.errorCode ?? 'VALIDATION_ERROR';
      logApiEvent({
        requestId,
        status,
        code,
        durationMs: Date.now() - startMs,
      });
      return jsonResponse(status, {
        ok: false,
        code,
        error: validated.message ?? 'Invalid request payload.',
        fallbackRecommended: true,
      });
    }

    const reqPayload = validated.data;

    const rateDecision = await enforceRateLimit(request, config, {
      fetchImpl: deps?.rateLimitFetch,
      resolveAuthUser: deps?.resolveAuthUser,
      nowMs: deps?.nowMs?.(),
    });

    const quotaHeaders: Record<string, string> = {
      'X-Quota-Scope': rateDecision.subject.kind,
      'X-RateLimit-Remaining-Burst': String(rateDecision.remainingBurst),
      'X-RateLimit-Remaining-Daily': String(rateDecision.remainingDaily),
    };

    if (!rateDecision.allowed) {
      if (rateDecision.retryAfterSeconds > 0) {
        quotaHeaders['Retry-After'] = String(rateDecision.retryAfterSeconds);
      }
      logApiEvent({
        requestId,
        status: rateDecision.status,
        code: rateDecision.code,
        mode: reqPayload.mode,
        language: reqPayload.language,
        subjectKind: rateDecision.subject.kind,
        durationMs: Date.now() - startMs,
        remainingDaily: rateDecision.remainingDaily,
      });
      return jsonResponse(
        rateDecision.status,
        {
          ok: false,
          code: rateDecision.code,
          error: rateDecision.message,
          retryAfterSeconds: rateDecision.retryAfterSeconds,
          fallbackRecommended: true,
        },
        quotaHeaders
      );
    }

    const aiResult = await runGeminiAnalysis(reqPayload, config, {
      client: deps?.geminiClient,
      requestSignal: request.signal,
    });

    if (!aiResult.ok) {
      logApiEvent({
        requestId,
        status: aiResult.status,
        code: aiResult.code,
        mode: reqPayload.mode,
        language: reqPayload.language,
        subjectKind: rateDecision.subject.kind,
        durationMs: Date.now() - startMs,
        remainingDaily: rateDecision.remainingDaily,
      });
      return jsonResponse(
        aiResult.status,
        {
          ok: false,
          code: aiResult.code,
          error: aiResult.message,
          fallbackRecommended: true,
        },
        quotaHeaders
      );
    }

    logApiEvent({
      requestId,
      status: 200,
      code: 'OK',
      mode: reqPayload.mode,
      language: reqPayload.language,
      subjectKind: rateDecision.subject.kind,
      durationMs: Date.now() - startMs,
      remainingDaily: rateDecision.remainingDaily,
    });

    return jsonResponse(
      200,
      {
        ok: true,
        model: aiResult.model,
        data: aiResult.data,
        quota: {
          scope: rateDecision.subject.kind,
          remainingBurst: rateDecision.remainingBurst,
          remainingDaily: rateDecision.remainingDaily,
        },
      },
      quotaHeaders
    );
  };
}

const defaultHandler = createAnalyzeHandler();

export default {
  fetch(request: Request): Promise<Response> {
    return defaultHandler(request);
  },
};
