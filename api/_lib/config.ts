export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_TIMEOUT_MS = 9_000;
export const DEFAULT_BURST_LIMIT = 6;
export const DEFAULT_DAILY_SUBJECT_LIMIT = 25;
export const DEFAULT_GLOBAL_DAILY_LIMIT = 400;

const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/i;
const DEPRECATED_MODEL_PATTERN = /^(models\/)?gemini-(1\.|2\.0|2\.5)/i;

export type EnvRecord = Record<string, string | undefined>;

export interface ServerConfig {
  apiKey: string;
  model: string;
  modelConfigError: string | null;
  timeoutMs: number;
  isProduction: boolean;
  allowDevInMemoryRateLimit: boolean;
  upstashUrl: string;
  upstashToken: string;
  burstLimit: number;
  dailySubjectLimit: number;
  globalDailyLimit: number;
  allowedOrigins: string[];
}

export function getRuntimeEnv(): EnvRecord {
  const proc = (globalThis as { process?: { env?: EnvRecord } }).process;
  return proc?.env ?? {};
}

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function validateConfiguredModel(rawModel: string | undefined): {
  model: string;
  error: string | null;
} {
  const trimmed = rawModel?.trim();
  if (!trimmed) {
    return { model: DEFAULT_GEMINI_MODEL, error: null };
  }
  if (!MODEL_ID_PATTERN.test(trimmed)) {
    return { model: '', error: 'Configured server model identifier format is invalid.' };
  }
  if (DEPRECATED_MODEL_PATTERN.test(trimmed)) {
    return { model: '', error: 'Configured server model identifier belongs to a deprecated family.' };
  }
  return { model: trimmed, error: null };
}

export function getServerConfig(envOverride?: EnvRecord): ServerConfig {
  const env = envOverride ?? getRuntimeEnv();
  const isProduction =
    env.VERCEL_ENV === 'production' ||
    env.VERCEL_ENV === 'preview' ||
    env.NODE_ENV === 'production';

  const { model, error: modelConfigError } = validateConfiguredModel(env.GEMINI_MODEL);

  const allowedOrigins = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return {
    apiKey: env.GEMINI_API_KEY?.trim() ?? '',
    model,
    modelConfigError,
    timeoutMs: parsePositiveInt(env.GEMINI_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 2_000, 12_000),
    isProduction,
    allowDevInMemoryRateLimit: !isProduction && env.ALLOW_IN_MEMORY_RATE_LIMIT_DEV === 'true',
    upstashUrl: (env.UPSTASH_REDIS_REST_URL ?? '').trim().replace(/\/+$/, ''),
    upstashToken: env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? '',
    burstLimit: parsePositiveInt(env.GEMINI_RATE_LIMIT_BURST, DEFAULT_BURST_LIMIT, 1, 120),
    dailySubjectLimit: parsePositiveInt(env.GEMINI_RATE_LIMIT_DAILY_SUBJECT, DEFAULT_DAILY_SUBJECT_LIMIT, 1, 1000),
    globalDailyLimit: parsePositiveInt(env.GEMINI_RATE_LIMIT_GLOBAL_DAILY, DEFAULT_GLOBAL_DAILY_LIMIT, 1, 10000),
    allowedOrigins,
  };
}
