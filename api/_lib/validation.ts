export type AnalyzeMode = 'explain' | 'summary-bigo' | 'insights-errors';
export type SupportedLanguage = 'cpp' | 'python' | 'java' | 'javascript' | 'htmlcss';
export type ExplanationLang = 'en' | 'hi';

export interface BoundedDiagnosticInput {
  code: string;
  severity: string;
  line: number;
  message: string;
}

export interface ValidatedAnalyzeRequest {
  mode: AnalyzeMode;
  language: SupportedLanguage;
  explanationLang: ExplanationLang;
  consentAccepted: true;
  code: string;
  activeLine?: number;
  activeLineCode?: string;
  updatedVariables?: string[];
  diagnostics?: BoundedDiagnosticInput[];
  staticTimeComplexityHint?: string;
  haltedReasonHint?: string;
}

export const MAX_BODY_BYTES = 16 * 1024; // 16 KB hard limit
export const MAX_CODE_CHARS = 4_500;
export const MAX_CODE_LINES = 200;
export const MAX_DIAGNOSTICS = 8;
export const MAX_UPDATED_VARS = 8;

const VALID_MODES = new Set<AnalyzeMode>(['explain', 'summary-bigo', 'insights-errors']);
const VALID_LANGS = new Set<SupportedLanguage>(['cpp', 'python', 'java', 'javascript', 'htmlcss']);
const VALID_EXP_LANGS = new Set<ExplanationLang>(['en', 'hi']);

export interface ValidationResult<T> {
  ok: boolean;
  status?: number;
  errorCode?: string;
  message?: string;
  data?: T;
}

function stripUnsafeControlChars(text: string): string {
  // Keep tabs/newlines, strip NUL and C0 control chars
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function verifyRequestOrigin(
  request: Request,
  allowedOrigins: string[],
  isProduction: boolean
): ValidationResult<null> {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return {
      ok: false,
      status: 403,
      errorCode: 'FORBIDDEN_ORIGIN',
      message: 'Cross-site requests are not permitted.',
    };
  }

  const origin = request.headers.get('origin')?.trim().toLowerCase();
  if (!origin) {
    return { ok: true, data: null };
  }

  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return {
      ok: false,
      status: 403,
      errorCode: 'FORBIDDEN_ORIGIN',
      message: 'Invalid request origin.',
    };
  }

  if (allowedOrigins.includes(origin)) {
    return { ok: true, data: null };
  }

  const requestHost =
    (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').trim().toLowerCase();
  if (requestHost && originHost === requestHost) {
    return { ok: true, data: null };
  }

  if (!isProduction && (originHost.startsWith('localhost:') || originHost.startsWith('127.0.0.1:'))) {
    return { ok: true, data: null };
  }

  return {
    ok: false,
    status: 403,
    errorCode: 'FORBIDDEN_ORIGIN',
    message: 'Origin is not authorized to access this endpoint.',
  };
}

export async function readBoundedJsonBody(request: Request): Promise<ValidationResult<unknown>> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      status: 415,
      errorCode: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Content-Type must be application/json.',
    };
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return {
        ok: false,
        status: 413,
        errorCode: 'PAYLOAD_TOO_LARGE',
        message: 'Request body exceeds the 16 KB size limit.',
      };
    }
  }

  let rawText = '';
  try {
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > MAX_BODY_BYTES) {
      return {
        ok: false,
        status: 413,
        errorCode: 'PAYLOAD_TOO_LARGE',
        message: 'Request body exceeds the 16 KB size limit.',
      };
    }
    rawText = new TextDecoder().decode(buffer);
  } catch {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_BODY',
      message: 'Unable to read request body.',
    };
  }

  if (!rawText.trim()) {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_JSON',
      message: 'Request JSON body cannot be empty.',
    };
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_JSON',
      message: 'Malformed JSON request body.',
    };
  }
}

export function validateAnalyzePayload(raw: unknown): ValidationResult<ValidatedAnalyzeRequest> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_PAYLOAD',
      message: 'Request body must be a JSON object.',
    };
  }

  const body = raw as Record<string, unknown>;

  if (body.consentAccepted !== true) {
    return {
      ok: false,
      status: 400,
      errorCode: 'CONSENT_REQUIRED',
      message: 'Explicit user consent is required before sending code to Gemini.',
    };
  }

  if (typeof body.mode !== 'string' || !VALID_MODES.has(body.mode as AnalyzeMode)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_MODE',
      message: 'Invalid analysis mode.',
    };
  }

  if (typeof body.language !== 'string' || !VALID_LANGS.has(body.language as SupportedLanguage)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_LANGUAGE',
      message: 'Unsupported programming language.',
    };
  }

  if (
    typeof body.explanationLang !== 'string' ||
    !VALID_EXP_LANGS.has(body.explanationLang as ExplanationLang)
  ) {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_EXPLANATION_LANG',
      message: 'Explanation language must be "en" or "hi".',
    };
  }

  if (typeof body.code !== 'string') {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_CODE',
      message: 'Source code must be a string.',
    };
  }

  const cleanedCode = stripUnsafeControlChars(body.code);
  if (!cleanedCode.trim()) {
    return {
      ok: false,
      status: 400,
      errorCode: 'EMPTY_CODE',
      message: 'Source code cannot be empty.',
    };
  }

  if (cleanedCode.length > MAX_CODE_CHARS) {
    return {
      ok: false,
      status: 413,
      errorCode: 'CODE_TOO_LARGE',
      message: `Source code exceeds ${MAX_CODE_CHARS} characters limit.`,
    };
  }

  const lineCount = cleanedCode.split(/\r?\n/).length;
  if (lineCount > MAX_CODE_LINES) {
    return {
      ok: false,
      status: 413,
      errorCode: 'TOO_MANY_LINES',
      message: `Source code exceeds ${MAX_CODE_LINES} lines limit.`,
    };
  }

  let activeLine: number | undefined;
  if (body.activeLine !== undefined) {
    if (
      typeof body.activeLine !== 'number' ||
      !Number.isInteger(body.activeLine) ||
      body.activeLine < 1 ||
      body.activeLine > MAX_CODE_LINES
    ) {
      return {
        ok: false,
        status: 400,
        errorCode: 'INVALID_ACTIVE_LINE',
        message: 'activeLine must be a valid integer line number.',
      };
    }
    activeLine = body.activeLine;
  }

  let activeLineCode: string | undefined;
  if (typeof body.activeLineCode === 'string') {
    activeLineCode = stripUnsafeControlChars(body.activeLineCode).slice(0, 300);
  }

  let updatedVariables: string[] | undefined;
  if (Array.isArray(body.updatedVariables)) {
    updatedVariables = body.updatedVariables
      .filter((item): item is string => typeof item === 'string')
      .slice(0, MAX_UPDATED_VARS)
      .map((item) => stripUnsafeControlChars(item).slice(0, 120));
  }

  let diagnostics: BoundedDiagnosticInput[] | undefined;
  if (body.diagnostics !== undefined) {
    if (!Array.isArray(body.diagnostics)) {
      return {
        ok: false,
        status: 400,
        errorCode: 'INVALID_DIAGNOSTICS',
        message: 'diagnostics must be an array.',
      };
    }
    diagnostics = body.diagnostics
      .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && !Array.isArray(d)))
      .slice(0, MAX_DIAGNOSTICS)
      .map((d) => ({
        code: typeof d.code === 'string' ? stripUnsafeControlChars(d.code).slice(0, 64) : 'UNKNOWN',
        severity: typeof d.severity === 'string' ? stripUnsafeControlChars(d.severity).slice(0, 24) : 'error',
        line:
          typeof d.line === 'number' && Number.isFinite(d.line)
            ? Math.max(1, Math.min(MAX_CODE_LINES, Math.trunc(d.line)))
            : 1,
        message: typeof d.message === 'string' ? stripUnsafeControlChars(d.message).slice(0, 220) : '',
      }));
  }

  const staticTimeComplexityHint =
    typeof body.staticTimeComplexityHint === 'string'
      ? stripUnsafeControlChars(body.staticTimeComplexityHint).slice(0, 48)
      : undefined;

  const haltedReasonHint =
    typeof body.haltedReasonHint === 'string'
      ? stripUnsafeControlChars(body.haltedReasonHint).slice(0, 200)
      : undefined;

  return {
    ok: true,
    data: {
      mode: body.mode as AnalyzeMode,
      language: body.language as SupportedLanguage,
      explanationLang: body.explanationLang as ExplanationLang,
      consentAccepted: true,
      code: cleanedCode,
      activeLine,
      activeLineCode,
      updatedVariables,
      diagnostics,
      staticTimeComplexityHint,
      haltedReasonHint,
    },
  };
}
