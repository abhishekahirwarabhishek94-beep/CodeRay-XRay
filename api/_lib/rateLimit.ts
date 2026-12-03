import { ServerConfig } from './config';

export interface QuotaSubject {
  kind: 'user' | 'ip';
  /** Hashed opaque identifier safe for logs and Redis keys (never stores raw IP). */
  hashedId: string;
  /** IP limits only guard against shared/NAT abuse; true user reliability requires auth. */
  isReliableUserQuota: boolean;
}

export interface RateLimitDecision {
  allowed: boolean;
  status: 200 | 429 | 503;
  code: 'OK' | 'RATE_LIMITED_BURST' | 'RATE_LIMITED_DAILY' | 'GLOBAL_DAILY_CAP' | 'RATE_LIMIT_UNAVAILABLE';
  message: string;
  retryAfterSeconds: number;
  remainingBurst: number;
  remainingDaily: number;
  subject: QuotaSubject;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Future authentication extension point:
 * Verify a signed session / JWT here when authentication is introduced.
 * Never trust raw unsigned client identity headers like x-user-id.
 */
export type ResolveAuthenticatedUser = (request: Request) => Promise<string | null> | string | null;

const UPSTASH_TIMEOUT_MS = 2_500;

export const ATOMIC_RATE_LIMIT_LUA = `
local burstKey = KEYS[1]
local dailyKey = KEYS[2]
local globalKey = KEYS[3]

local burstLimit = tonumber(ARGV[1])
local dailyLimit = tonumber(ARGV[2])
local globalLimit = tonumber(ARGV[3])
local burstTtl = tonumber(ARGV[4])
local dailyTtl = tonumber(ARGV[5])

local curGlobal = tonumber(redis.call('GET', globalKey) or '0')
if curGlobal >= globalLimit then
  local ttl = redis.call('TTL', globalKey)
  if ttl < 1 then ttl = dailyTtl end
  return {0, 'global_daily', ttl, 0, 0}
end

local curDaily = tonumber(redis.call('GET', dailyKey) or '0')
if curDaily >= dailyLimit then
  local ttl = redis.call('TTL', dailyKey)
  if ttl < 1 then ttl = dailyTtl end
  return {0, 'subject_daily', ttl, 0, 0}
end

local curBurst = tonumber(redis.call('GET', burstKey) or '0')
if curBurst >= burstLimit then
  local ttl = redis.call('TTL', burstKey)
  if ttl < 1 then ttl = burstTtl end
  return {0, 'burst', ttl, 0, math.max(0, dailyLimit - curDaily)}
end

local nextBurst = redis.call('INCR', burstKey)
if nextBurst == 1 then redis.call('EXPIRE', burstKey, burstTtl) end

local nextDaily = redis.call('INCR', dailyKey)
if nextDaily == 1 then redis.call('EXPIRE', dailyKey, dailyTtl) end

local nextGlobal = redis.call('INCR', globalKey)
if nextGlobal == 1 then redis.call('EXPIRE', globalKey, dailyTtl) end

return {1, 'ok', 0, math.max(0, burstLimit - nextBurst), math.max(0, dailyLimit - nextDaily)}
`.trim();

async function sha256Short(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extractClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown-ip';
}

export async function resolveQuotaSubject(
  request: Request,
  resolveAuthUser?: ResolveAuthenticatedUser
): Promise<QuotaSubject> {
  if (resolveAuthUser) {
    const userId = await resolveAuthUser(request);
    if (userId && userId.trim()) {
      return {
        kind: 'user',
        hashedId: await sha256Short(`user:${userId.trim()}`),
        isReliableUserQuota: true,
      };
    }
  }
  const clientIp = extractClientIp(request);
  return {
    kind: 'ip',
    hashedId: await sha256Short(`ip:${clientIp}`),
    isReliableUserQuota: false,
  };
}

// Strict local-development-only fallback store (NEVER used in production or preview)
const devMemoryBuckets = new Map<string, { count: number; expiresAt: number }>();

function checkDevInMemoryRateLimit(
  subject: QuotaSubject,
  config: ServerConfig,
  nowMs: number
): RateLimitDecision {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const burstKey = `dev:burst:${subject.kind}:${subject.hashedId}`;
  const dailyKey = `dev:daily:${subject.kind}:${subject.hashedId}:${day}`;
  const globalKey = `dev:global:${day}`;

  const readValid = (key: string) => {
    const entry = devMemoryBuckets.get(key);
    if (!entry || entry.expiresAt <= nowMs) {
      devMemoryBuckets.delete(key);
      return null;
    }
    return entry;
  };

  const gEntry = readValid(globalKey);
  if (gEntry && gEntry.count >= config.globalDailyLimit) {
    return {
      allowed: false,
      status: 429,
      code: 'GLOBAL_DAILY_CAP',
      message: 'Daily AI service safety limit reached. Please use local offline analysis.',
      retryAfterSeconds: Math.max(1, Math.ceil((gEntry.expiresAt - nowMs) / 1000)),
      remainingBurst: 0,
      remainingDaily: 0,
      subject,
    };
  }

  const dEntry = readValid(dailyKey);
  if (dEntry && dEntry.count >= config.dailySubjectLimit) {
    return {
      allowed: false,
      status: 429,
      code: 'RATE_LIMITED_DAILY',
      message: 'Daily AI request limit reached for your connection. Offline analysis remains available.',
      retryAfterSeconds: Math.max(1, Math.ceil((dEntry.expiresAt - nowMs) / 1000)),
      remainingBurst: 0,
      remainingDaily: 0,
      subject,
    };
  }

  const bEntry = readValid(burstKey);
  if (bEntry && bEntry.count >= config.burstLimit) {
    return {
      allowed: false,
      status: 429,
      code: 'RATE_LIMITED_BURST',
      message: 'Too many AI requests in a short time. Please wait a moment and try again.',
      retryAfterSeconds: Math.max(1, Math.ceil((bEntry.expiresAt - nowMs) / 1000)),
      remainingBurst: 0,
      remainingDaily: Math.max(0, config.dailySubjectLimit - (dEntry?.count ?? 0)),
      subject,
    };
  }

  const nextBurst = (bEntry?.count ?? 0) + 1;
  devMemoryBuckets.set(burstKey, { count: nextBurst, expiresAt: bEntry?.expiresAt ?? nowMs + 60_000 });
  const nextDaily = (dEntry?.count ?? 0) + 1;
  devMemoryBuckets.set(dailyKey, { count: nextDaily, expiresAt: dEntry?.expiresAt ?? nowMs + 86_400_000 });
  const nextGlobal = (gEntry?.count ?? 0) + 1;
  devMemoryBuckets.set(globalKey, { count: nextGlobal, expiresAt: gEntry?.expiresAt ?? nowMs + 86_400_000 });

  return {
    allowed: true,
    status: 200,
    code: 'OK',
    message: 'Allowed',
    retryAfterSeconds: 0,
    remainingBurst: Math.max(0, config.burstLimit - nextBurst),
    remainingDaily: Math.max(0, config.dailySubjectLimit - nextDaily),
    subject,
  };
}

export async function enforceRateLimit(
  request: Request,
  config: ServerConfig,
  options?: {
    fetchImpl?: FetchLike;
    resolveAuthUser?: ResolveAuthenticatedUser;
    nowMs?: number;
  }
): Promise<RateLimitDecision> {
  const subject = await resolveQuotaSubject(request, options?.resolveAuthUser);
  const nowMs = options?.nowMs ?? Date.now();

  const hasUpstash = Boolean(config.upstashUrl && config.upstashToken);
  if (!hasUpstash) {
    if (config.allowDevInMemoryRateLimit) {
      return checkDevInMemoryRateLimit(subject, config, nowMs);
    }
    return {
      allowed: false,
      status: 503,
      code: 'RATE_LIMIT_UNAVAILABLE',
      message: 'AI rate-limiting storage is unavailable. Using offline deterministic analysis.',
      retryAfterSeconds: 60,
      remainingBurst: 0,
      remainingDaily: 0,
      subject,
    };
  }

  const dayKey = new Date(nowMs).toISOString().slice(0, 10);
  const burstKey = `coderay:rl:burst:${subject.kind}:${subject.hashedId}`;
  const dailyKey = `coderay:rl:daily:${subject.kind}:${subject.hashedId}:${dayKey}`;
  const globalKey = `coderay:rl:global:${dayKey}`;

  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTASH_TIMEOUT_MS);

  try {
    const res = await fetchImpl(config.upstashUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.upstashToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        'EVAL',
        ATOMIC_RATE_LIMIT_LUA,
        '3',
        burstKey,
        dailyKey,
        globalKey,
        String(config.burstLimit),
        String(config.dailySubjectLimit),
        String(config.globalDailyLimit),
        '60',
        '86400',
      ]),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        allowed: false,
        status: 503,
        code: 'RATE_LIMIT_UNAVAILABLE',
        message: 'AI rate-limiting storage is unavailable. Using offline deterministic analysis.',
        retryAfterSeconds: 60,
        remainingBurst: 0,
        remainingDaily: 0,
        subject,
      };
    }

    const payload = (await res.json()) as { result?: unknown; error?: string };
    if (payload.error || !Array.isArray(payload.result) || payload.result.length < 5) {
      return {
        allowed: false,
        status: 503,
        code: 'RATE_LIMIT_UNAVAILABLE',
        message: 'AI rate-limiting check failed safely. Using offline deterministic analysis.',
        retryAfterSeconds: 60,
        remainingBurst: 0,
        remainingDaily: 0,
        subject,
      };
    }

    const [allowedNum, reason, retryAfterNum, remBurstNum, remDailyNum] = payload.result;
    const allowed = Number(allowedNum) === 1;
    const retryAfterSeconds = Math.max(0, Number(retryAfterNum) || 0);
    const remainingBurst = Math.max(0, Number(remBurstNum) || 0);
    const remainingDaily = Math.max(0, Number(remDailyNum) || 0);

    if (allowed) {
      return {
        allowed: true,
        status: 200,
        code: 'OK',
        message: 'Allowed',
        retryAfterSeconds: 0,
        remainingBurst,
        remainingDaily,
        subject,
      };
    }

    if (reason === 'global_daily') {
      return {
        allowed: false,
        status: 429,
        code: 'GLOBAL_DAILY_CAP',
        message: 'Daily AI service safety cap reached. Local offline analysis remains active.',
        retryAfterSeconds: Math.max(1, retryAfterSeconds),
        remainingBurst: 0,
        remainingDaily: 0,
        subject,
      };
    }

    if (reason === 'subject_daily') {
      return {
        allowed: false,
        status: 429,
        code: 'RATE_LIMITED_DAILY',
        message: 'Daily AI quota reached for this IP/client. Local offline analysis remains active.',
        retryAfterSeconds: Math.max(1, retryAfterSeconds),
        remainingBurst: 0,
        remainingDaily: 0,
        subject,
      };
    }

    return {
      allowed: false,
      status: 429,
      code: 'RATE_LIMITED_BURST',
      message: 'Too many AI requests in a short window. Please wait before trying again.',
      retryAfterSeconds: Math.max(1, retryAfterSeconds),
      remainingBurst: 0,
      remainingDaily,
      subject,
    };
  } catch {
    return {
      allowed: false,
      status: 503,
      code: 'RATE_LIMIT_UNAVAILABLE',
      message: 'AI rate-limiting storage could not be reached. Using offline deterministic analysis.',
      retryAfterSeconds: 60,
      remainingBurst: 0,
      remainingDaily: 0,
      subject,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function clearDevRateLimitStoreForTests(): void {
  devMemoryBuckets.clear();
}
