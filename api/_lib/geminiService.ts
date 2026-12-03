import { GoogleGenAI } from '@google/genai';
import { ServerConfig } from './config';
import { AnalyzeSuccessData, buildPromptSpec, validateParsedAiOutput } from './prompts';
import { ValidatedAnalyzeRequest } from './validation';

export interface GeminiClientLike {
  interactions: {
    create: (
      params: {
        model: string;
        system_instruction: string;
        input: string;
        store: boolean;
        generation_config: {
          max_output_tokens: number;
        };
        response_format: {
          type: 'text';
          mime_type: 'application/json';
          schema: Record<string, unknown>;
        };
      },
      options?: {
        timeout_ms?: number;
        maxRetries?: number;
        signal?: AbortSignal;
      }
    ) => Promise<{ output_text?: string }>;
  };
}

export interface GeminiExecutionSuccess {
  ok: true;
  data: AnalyzeSuccessData;
  model: string;
}

export interface GeminiExecutionFailure {
  ok: false;
  status: 429 | 502 | 503 | 504;
  code:
    | 'AI_NOT_CONFIGURED'
    | 'MODEL_CONFIGURATION_INVALID'
    | 'QUOTA_EXCEEDED'
    | 'MODEL_UNAVAILABLE'
    | 'UPSTREAM_TIMEOUT'
    | 'INVALID_AI_RESPONSE'
    | 'UPSTREAM_ERROR';
  message: string;
}

export type GeminiExecutionResult = GeminiExecutionSuccess | GeminiExecutionFailure;

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { name?: string; message?: string; code?: string };
  const name = record.name?.toLowerCase() ?? '';
  const msg = record.message?.toLowerCase() ?? '';
  return (
    name === 'aborterror' ||
    name === 'requesttimeouterror' ||
    name.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted')
  );
}

function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const record = err as { status?: unknown; statusCode?: unknown };
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  return null;
}

export async function runGeminiAnalysis(
  reqPayload: ValidatedAnalyzeRequest,
  config: ServerConfig,
  options?: {
    client?: GeminiClientLike;
    requestSignal?: AbortSignal;
  }
): Promise<GeminiExecutionResult> {
  if (config.modelConfigError) {
    return {
      ok: false,
      status: 503,
      code: 'MODEL_CONFIGURATION_INVALID',
      message: 'Configured AI model is unavailable on this deployment. Using offline analysis.',
    };
  }

  if (!options?.client && !config.apiKey) {
    return {
      ok: false,
      status: 503,
      code: 'AI_NOT_CONFIGURED',
      message: 'AI tutor is not configured on this server. Showing offline deterministic analysis.',
    };
  }

  const prompt = buildPromptSpec(reqPayload);
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  if (options?.requestSignal) {
    if (options.requestSignal.aborted) {
      controller.abort();
    } else {
      options.requestSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, config.timeoutMs);

  try {
    const client: GeminiClientLike =
      options?.client ?? (new GoogleGenAI({ apiKey: config.apiKey }) as unknown as GeminiClientLike);

    // Explicitly sets store: false to opt out of Interactions API retrieval history.
    // Note: this does NOT guarantee zero retention or exempt prompts from free-tier terms.
    // maxRetries: 0 avoids multiplying free-tier quota hits or breaching Vercel duration.
    const interaction = await Promise.race([
      client.interactions.create(
        {
          model: config.model,
          system_instruction: prompt.systemInstruction,
          input: prompt.input,
          store: false,
          generation_config: {
            max_output_tokens: 650,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: prompt.schema,
          },
        },
        {
          timeout_ms: config.timeoutMs,
          maxRetries: 0,
          signal: controller.signal,
        }
      ),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          'abort',
          () => {
            const abortErr = new Error(timedOut ? 'Gemini request timed out' : 'Request aborted');
            abortErr.name = timedOut ? 'RequestTimeoutError' : 'AbortError';
            reject(abortErr);
          },
          { once: true }
        );
      }),
    ]);

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return {
        ok: false,
        status: 502,
        code: 'INVALID_AI_RESPONSE',
        message: 'AI returned an empty response. Falling back to local deterministic analysis.',
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        status: 502,
        code: 'INVALID_AI_RESPONSE',
        message: 'AI returned unreadable structured output. Falling back to local analysis.',
      };
    }

    const validated = validateParsedAiOutput(reqPayload.mode, parsedJson);
    if (!validated) {
      return {
        ok: false,
        status: 502,
        code: 'INVALID_AI_RESPONSE',
        message: 'AI response did not match the expected structure. Falling back to local analysis.',
      };
    }

    return {
      ok: true,
      data: validated,
      model: config.model,
    };
  } catch (err) {
    if (timedOut || isTimeoutError(err)) {
      return {
        ok: false,
        status: 504,
        code: 'UPSTREAM_TIMEOUT',
        message: 'Gemini request timed out. Showing local deterministic analysis.',
      };
    }

    const status = extractHttpStatus(err);
    if (status === 429) {
      return {
        ok: false,
        status: 429,
        code: 'QUOTA_EXCEEDED',
        message: 'Gemini API free-tier quota limit reached. Showing local deterministic analysis.',
      };
    }

    if (status === 403 || status === 404) {
      return {
        ok: false,
        status: 503,
        code: 'MODEL_UNAVAILABLE',
        message: 'Configured Gemini model is unavailable for this deployment. Using local analysis.',
      };
    }

    return {
      ok: false,
      status: 502,
      code: 'UPSTREAM_ERROR',
      message: 'Unable to reach Gemini right now. Showing local deterministic analysis.',
    };
  } finally {
    clearTimeout(timeoutHandle);
    options?.requestSignal?.removeEventListener('abort', onParentAbort);
  }
}
