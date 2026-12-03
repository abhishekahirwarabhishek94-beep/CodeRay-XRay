import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAnalyzeHandler } from '../../../api/ai/analyze';
import { validateConfiguredModel, DEFAULT_GEMINI_MODEL } from '../../../api/_lib/config';
import { GeminiClientLike } from '../../../api/_lib/geminiService';
import { ATOMIC_RATE_LIMIT_LUA, clearDevRateLimitStoreForTests } from '../../../api/_lib/rateLimit';
import { getLanguageConfig } from '../index';
import { LineAndConceptView } from '../../components/learning/LineAndConceptView';
import { InsightsAndErrorsView } from '../../components/learning/InsightsAndErrorsView';
import {
  clearGeminiClientCacheForTests,
  ExplainAiResult,
  requestGeminiAnalysis,
} from '../../services/geminiAnalysis';
import { DEFAULT_SANDBOX_PREFERENCES } from '../../utils/settingsStorage';

function makeValidRequest(overrides?: Record<string, unknown>, headers?: Record<string, string>) {
  const payload = {
    mode: 'explain',
    language: 'cpp',
    explanationLang: 'en',
    consentAccepted: true,
    code: 'int main() {\n  int x = 10;\n  return 0;\n}',
    activeLine: 2,
    activeLineCode: 'int x = 10;',
    updatedVariables: ['x = 10'],
    ...(overrides ?? {}),
  };
  return new Request('https://coderay.example.com/api/ai/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://coderay.example.com',
      Host: 'coderay.example.com',
      'x-forwarded-for': '203.0.113.42',
      ...(headers ?? {}),
    },
    body: JSON.stringify(payload),
  });
}

function createAllowingUpstashFetch(remainingBurst = 5, remainingDaily = 24) {
  return vi.fn(async (_url: string, _init?: RequestInit) => {
    return new Response(
      JSON.stringify({ result: [1, 'ok', 0, remainingBurst, remainingDaily] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  });
}

function collectNonTestSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectNonTestSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 1: Vercel Serverless Gemini Backend & Security', () => {
  beforeEach(() => {
    clearDevRateLimitStoreForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('defaults server model to gemini-3.5-flash-lite and rejects deprecated or malformed model IDs without silent switching', () => {
    expect(validateConfiguredModel(undefined)).toEqual({
      model: DEFAULT_GEMINI_MODEL,
      error: null,
    });
    expect(validateConfiguredModel('gemini-3.6-flash')).toEqual({
      model: 'gemini-3.6-flash',
      error: null,
    });
    expect(validateConfiguredModel('gemini-2.5-flash').error).toBeTruthy();
    expect(validateConfiguredModel('gemini-1.5-pro').error).toBeTruthy();
    expect(validateConfiguredModel('bad model id!').error).toBeTruthy();
  });

  it('rejects non-POST methods, cross-site origins, bad media types, missing consent, and oversized payloads', async () => {
    const handler = createAnalyzeHandler({
      env: { ALLOW_IN_MEMORY_RATE_LIMIT_DEV: 'true', GEMINI_API_KEY: 'test-placeholder' },
    });

    const getRes = await handler(new Request('https://coderay.example.com/api/ai/analyze', { method: 'GET' }));
    expect(getRes.status).toBe(405);

    const originRes = await handler(
      makeValidRequest(undefined, { Origin: 'https://evil.example.org', 'Sec-Fetch-Site': 'cross-site' })
    );
    expect(originRes.status).toBe(403);

    const ctRes = await handler(
      new Request('https://coderay.example.com/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain', Host: 'coderay.example.com' },
        body: '{}',
      })
    );
    expect(ctRes.status).toBe(415);

    const noConsentRes = await handler(makeValidRequest({ consentAccepted: false }));
    expect(noConsentRes.status).toBe(400);
    expect(await noConsentRes.json()).toMatchObject({ code: 'CONSENT_REQUIRED', fallbackRecommended: true });

    const hugeCodeRes = await handler(makeValidRequest({ code: 'x = 1\n'.repeat(1200) }));
    expect(hugeCodeRes.status).toBe(413);

    const invalidModeRes = await handler(makeValidRequest({ mode: 'execute-shell' }));
    expect(invalidModeRes.status).toBe(400);
  });

  it('fails closed (503) in production when persistent Upstash Redis rate-limit store is unconfigured or unreachable', async () => {
    const mockGemini: GeminiClientLike = {
      interactions: { create: vi.fn() },
    };

    const unconfiguredProdHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-placeholder',
        ALLOW_IN_MEMORY_RATE_LIMIT_DEV: 'true', // must be ignored in production
      },
      geminiClient: mockGemini,
    });

    const res1 = await unconfiguredProdHandler(makeValidRequest());
    expect(res1.status).toBe(503);
    expect(await res1.json()).toMatchObject({ code: 'RATE_LIMIT_UNAVAILABLE', fallbackRecommended: true });
    expect(mockGemini.interactions.create).not.toHaveBeenCalled();

    const failingFetch = vi.fn(async () => new Response('Redis down', { status: 500 }));
    const brokenRedisHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-placeholder',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: failingFetch,
      geminiClient: mockGemini,
    });

    const res2 = await brokenRedisHandler(makeValidRequest());
    expect(res2.status).toBe(503);
    expect(mockGemini.interactions.create).not.toHaveBeenCalled();
  });

  it('executes atomic Upstash Lua rate limiting for burst, daily IP abuse protection, global safety cap, and auth user quotas', async () => {
    const mockGemini: GeminiClientLike = {
      interactions: {
        create: vi.fn(async () => ({
          output_text: JSON.stringify({
            lineSummary: 'Declares integer x initialized to 10.',
            whyItMatters: 'Initializes state before use.',
            beginnerAnalogy: 'Like labeling a box x and putting 10 inside.',
            executionTakeaway: 'x becomes 10 on stack.',
            memoryOrFlowTip: 'Always initialize primitives in C++.',
          }),
        })),
      },
    };

    const upstashBurstDenied = vi.fn(async () =>
      new Response(JSON.stringify({ result: [0, 'burst', 42, 0, 19] }), { status: 200 })
    );

    const burstHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-placeholder',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: upstashBurstDenied,
      geminiClient: mockGemini,
    });

    const burstRes = await burstHandler(makeValidRequest());
    expect(burstRes.status).toBe(429);
    expect(burstRes.headers.get('Retry-After')).toBe('42');
    expect(burstRes.headers.get('X-Quota-Scope')).toBe('ip');
    const bodyText = await burstRes.text();
    expect(JSON.parse(bodyText)).toMatchObject({ code: 'RATE_LIMITED_BURST', fallbackRecommended: true });

    const [, init] = upstashBurstDenied.mock.calls[0] as unknown as [string, RequestInit];
    const parsedEval = JSON.parse(String(init.body)) as string[];
    expect(parsedEval[0]).toBe('EVAL');
    expect(parsedEval[1]).toBe(ATOMIC_RATE_LIMIT_LUA);
    expect(parsedEval[2]).toBe('3');
    expect(parsedEval[3]).toContain('coderay:rl:burst:ip:');
    expect(parsedEval[3]).not.toContain('203.0.113.42'); // IP must be hashed

    const upstashGlobalDenied = vi.fn(async () =>
      new Response(JSON.stringify({ result: [0, 'global_daily', 3600, 0, 0] }), { status: 200 })
    );
    const globalHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-placeholder',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: upstashGlobalDenied,
      resolveAuthUser: () => 'student-123',
      geminiClient: mockGemini,
    });
    const globalRes = await globalHandler(makeValidRequest());
    expect(globalRes.status).toBe(429);
    expect(globalRes.headers.get('X-Quota-Scope')).toBe('user');
    expect(await globalRes.json()).toMatchObject({ code: 'GLOBAL_DAILY_CAP', fallbackRecommended: true });
  });

  it('handles missing API key (503), upstream quota (429), timeout (504), and never logs student source code', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const secretSentinel = 'SECRET_TEST_KEY_DO_NOT_LEAK';
    const studentSecretCode = 'int superUniqueStudentIdentifier999 = 42;';

    // 1. Missing API key (no injected geminiClient)
    const missingKeyHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: createAllowingUpstashFetch(),
    });
    const missingRes = await missingKeyHandler(makeValidRequest({ code: studentSecretCode }));
    expect(missingRes.status).toBe(503);
    const missingJson = await missingRes.json();
    expect(missingJson).toMatchObject({ code: 'AI_NOT_CONFIGURED', fallbackRecommended: true });

    // 2. Upstream quota 429 -> must NOT leak key and must NOT silently retry/switch
    const quotaClient: GeminiClientLike = {
      interactions: {
        create: vi.fn(async () => {
          const err = new Error(`Quota exceeded for key ${secretSentinel}`) as Error & { status?: number };
          err.status = 429;
          throw err;
        }),
      },
    };
    const quotaHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: secretSentinel,
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: createAllowingUpstashFetch(),
      geminiClient: quotaClient,
    });
    const quotaRes = await quotaHandler(makeValidRequest({ code: studentSecretCode }));
    expect(quotaRes.status).toBe(429);
    const quotaText = await quotaRes.text();
    expect(quotaText).not.toContain(secretSentinel);
    expect(quotaText).not.toContain('GEMINI_API_KEY');

    // 3. Timeout 504
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let markCreateEntered!: () => void;
    const createEntered = new Promise<void>((resolve) => {
      markCreateEntered = resolve;
    });
    const hangingClient: GeminiClientLike = {
      interactions: {
        create: vi.fn(() => {
          markCreateEntered();
          return new Promise<{ output_text?: string }>(() => {
            // Never resolves
          });
        }),
      },
    };
    const timeoutHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: secretSentinel,
        GEMINI_TIMEOUT_MS: '2500',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: createAllowingUpstashFetch(),
      geminiClient: hangingClient,
    });
    const pendingTimeout = timeoutHandler(makeValidRequest({ code: studentSecretCode }));
    await createEntered;
    vi.advanceTimersByTime(2_600);
    const timeoutRes = await pendingTimeout;
    expect(timeoutRes.status).toBe(504);
    expect(await timeoutRes.json()).toMatchObject({ code: 'UPSTREAM_TIMEOUT', fallbackRecommended: true });

    // Verify metadata-only logs never contain student source code or API secrets
    const allLogs = [...infoSpy.mock.calls, ...errSpy.mock.calls].flat().join('\n');
    expect(allLogs).not.toContain(studentSecretCode);
    expect(allLogs).not.toContain(secretSentinel);
  });

  it('calls @google/genai interactions.create with store: false, schema, and returns verified JSON output', async () => {
    const createSpy = vi.fn(async () => ({
      output_text: JSON.stringify({
        lineSummary: 'Initializes counter x.',
        whyItMatters: 'Prevents garbage memory reads.',
        beginnerAnalogy: 'Putting a clear number on a sticky note.',
        executionTakeaway: 'x is assigned 10.',
        memoryOrFlowTip: 'Stack allocation is freed automatically.',
      }),
    }));

    const handler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-key',
        GEMINI_MODEL: 'gemini-3.5-flash-lite',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: createAllowingUpstashFetch(5, 24),
      geminiClient: { interactions: { create: createSpy } },
    });

    const res = await handler(makeValidRequest());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      ok: true,
      model: 'gemini-3.5-flash-lite',
      data: {
        mode: 'explain',
        lineSummary: 'Initializes counter x.',
      },
    });

    expect(createSpy).toHaveBeenCalledTimes(1);
    const [params, options] = createSpy.mock.calls[0] as unknown as [
      { store: boolean; model: string; response_format: { type: string; mime_type: string } },
      { maxRetries: number; timeout_ms: number }
    ];
    expect(params.store).toBe(false);
    expect(params.model).toBe('gemini-3.5-flash-lite');
    expect(params.response_format.type).toBe('text');
    expect(params.response_format.mime_type).toBe('application/json');
    expect(options.maxRetries).toBe(0);
  });

  it('contains zero @google/genai imports or secret references inside client src/ code', () => {
    const srcRoot = join(process.cwd(), 'src');
    const files = collectNonTestSourceFiles(srcRoot);
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toContain('@google/genai');
      expect(content).not.toContain('VITE_GEMINI_');
      expect(content).not.toContain('UPSTASH_REDIS_REST_TOKEN');
      expect(content).not.toMatch(/process\.env\.GEMINI_API_KEY/);
    }
  });
});

describe('Phase 2: Frontend Client Cache, Fallback, Privacy Consent & Explain Integration', () => {
  beforeEach(() => {
    clearGeminiClientCacheForTests();
  });

  it('requires explicit opt-in consent by default and blocks client requests until consented', async () => {
    expect(DEFAULT_SANDBOX_PREFERENCES.aiAssistEnabled).toBe(false);
    expect(DEFAULT_SANDBOX_PREFERENCES.aiConsentAccepted).toBe(false);

    const fetchMock = vi.fn();
    const res = await requestGeminiAnalysis<ExplainAiResult>(
      {
        mode: 'explain',
        language: 'python',
        explanationLang: 'en',
        consentAccepted: false,
        code: 'x = 5',
      },
      { fetchImpl: fetchMock as unknown as typeof fetch }
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('CONSENT_REQUIRED');
      expect(res.fallbackRecommended).toBe(true);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('caches successful Gemini responses in bounded LRU cache and falls back cleanly on 429/network errors', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          model: 'gemini-3.5-flash-lite',
          data: {
            mode: 'explain',
            lineSummary: 'Assigns 5 to x.',
            whyItMatters: 'Creates variable state.',
            beginnerAnalogy: 'A labeled box.',
            executionTakeaway: 'x = 5.',
            memoryOrFlowTip: 'Integers are immutable in Python.',
          },
          quota: { remainingDaily: 24 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const req = {
      mode: 'explain' as const,
      language: 'python' as const,
      explanationLang: 'en' as const,
      consentAccepted: true,
      code: 'x = 5',
      activeLine: 1,
    };

    const first = await requestGeminiAnalysis<ExplainAiResult>(req, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.cached).toBe(false);
      expect(first.model).toBe('gemini-3.5-flash-lite');
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await requestGeminiAnalysis<ExplainAiResult>(req, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.cached).toBe(true);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);

    clearGeminiClientCacheForTests();
    const rateLimitedFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: false,
          code: 'RATE_LIMITED_BURST',
          error: 'Too many requests',
          retryAfterSeconds: 30,
          fallbackRecommended: true,
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const limited = await requestGeminiAnalysis<ExplainAiResult>(req, {
      fetchImpl: rateLimitedFetch as unknown as typeof fetch,
    });
    expect(limited.ok).toBe(false);
    if (!limited.ok) {
      expect(limited.code).toBe('RATE_LIMITED_BURST');
      expect(limited.retryAfterSeconds).toBe(30);
      expect(limited.fallbackRecommended).toBe(true);
    }
  });

  it('renders free-tier consent disclosure and preserves offline Explain Code when unconsented, showing CTA once consented', () => {
    const cfg = getLanguageConfig('cpp');
    const code = 'int main() {\n  int x = 10;\n  return 0;\n}';
    const frames = cfg.trace(code).frames;

    const unconsentedHtml = renderToStaticMarkup(
      React.createElement(LineAndConceptView, {
        code,
        language: 'cpp',
        frames,
        stepIndex: 0,
        currentFrame: frames[0],
        explanationLang: 'en',
        aiAssistEnabled: false,
        aiConsentAccepted: false,
        onAcceptAiConsent: vi.fn(),
      })
    );
    expect(unconsentedHtml).toContain('Google Gemini Free Tier terms');
    expect(unconsentedHtml).toContain('I Understand &amp; Enable Gemini');
    expect(unconsentedHtml).toContain('Line-by-Line Explanation');

    const consentedHtml = renderToStaticMarkup(
      React.createElement(LineAndConceptView, {
        code,
        language: 'cpp',
        frames,
        stepIndex: 0,
        currentFrame: frames[0],
        explanationLang: 'en',
        aiAssistEnabled: true,
        aiConsentAccepted: true,
      })
    );
    expect(consentedHtml).toContain('Explain with Gemini');
    expect(consentedHtml).not.toContain('I Understand &amp; Enable Gemini');
  });
});

describe('Phase 3: Summary & Big-O Gemini Integration', () => {
  it('validates and returns structured summary-bigo output on backend without silent model fallback', async () => {
    const createSpy = vi.fn(async () => ({
      output_text: JSON.stringify({
        conciseSummary: 'Sums numbers 0..n-1 in a single loop.',
        timeComplexity: 'O(n)',
        spaceComplexity: 'O(1)',
        complexityReasoning: ['Single for-loop iterates n times.', 'Only scalar accumulator used.'],
        optimizationHint: 'Can use arithmetic formula n*(n-1)/2 in O(1).',
      }),
    }));

    const handler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-key',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: createAllowingUpstashFetch(),
      geminiClient: { interactions: { create: createSpy } },
    });

    const res = await handler(
      makeValidRequest({
        mode: 'summary-bigo',
        language: 'python',
        code: 'total = 0\nfor i in range(5):\n  total += i\nprint(total)',
        staticTimeComplexityHint: 'O(n)',
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      ok: true,
      model: 'gemini-3.5-flash-lite',
      data: {
        mode: 'summary-bigo',
        timeComplexity: 'O(n)',
        spaceComplexity: 'O(1)',
      },
    });
  });

  it('renders Summary & Big-O Gemini box with consent gate when unconsented and CTA once consented', () => {
    const cfg = getLanguageConfig('python');
    const code = 'total = 0\nfor i in range(5):\n  total += i';
    const frames = cfg.trace(code).frames;

    const unconsentedHtml = renderToStaticMarkup(
      React.createElement(InsightsAndErrorsView, {
        code,
        language: 'python',
        frames,
        currentFrame: frames[frames.length - 1],
        explanationLang: 'en',
        aiAssistEnabled: false,
        aiConsentAccepted: false,
        onAcceptAiConsent: vi.fn(),
      })
    );
    expect(unconsentedHtml).toContain('Code Summary');
    expect(unconsentedHtml).toContain('Complexity Analyzer (Big-O)');
    expect(unconsentedHtml).toContain('Gemini AI Summary &amp; Big-O');
    expect(unconsentedHtml).toContain('I Understand &amp; Enable Gemini');

    const consentedHtml = renderToStaticMarkup(
      React.createElement(InsightsAndErrorsView, {
        code,
        language: 'python',
        frames,
        currentFrame: frames[frames.length - 1],
        explanationLang: 'en',
        aiAssistEnabled: true,
        aiConsentAccepted: true,
      })
    );
    expect(consentedHtml).toContain('Analyze Summary &amp; Big-O');
  });
});

describe('Phase 4: Insights & Errors Integration and Local Execution Independence', () => {
  it('validates and returns structured insights-errors diagnostics output on backend', async () => {
    const createSpy = vi.fn(async () => ({
      output_text: JSON.stringify({
        overallAssessment: 'Memory allocated on line 2 is never freed before return.',
        prioritizedFixes: [
          {
            title: 'Memory Leak',
            line: 2,
            rootCause: 'Dynamic allocation via new int without matching delete.',
            howToFix: 'Call delete ptr; before returning from main().',
          },
        ],
        qualityImprovements: ['Prefer std::unique_ptr or stack allocation where possible.'],
      }),
    }));

    const handler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-key',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: createAllowingUpstashFetch(),
      geminiClient: { interactions: { create: createSpy } },
    });

    const res = await handler(
      makeValidRequest({
        mode: 'insights-errors',
        language: 'cpp',
        code: 'int main() {\n  int* ptr = new int(5);\n  return 0;\n}',
        diagnostics: [
          {
            code: 'MEMORY_LEAK',
            severity: 'warning',
            line: 3,
            message: 'Leaked 4 bytes on heap',
          },
        ],
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      ok: true,
      data: {
        mode: 'insights-errors',
        prioritizedFixes: [{ title: 'Memory Leak', line: 2 }],
      },
    });
  });

  it('renders Insights & Errors Gemini diagnosis card and keeps local execution independent of network/fetch', () => {
    const fetchSpy = vi.fn(() => {
      throw new Error('Network disabled during local trace execution');
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      for (const lang of ['cpp', 'python', 'java', 'javascript', 'htmlcss'] as const) {
        const cfg = getLanguageConfig(lang);
        const result = cfg.trace(cfg.presets[0].code);
        expect(result.frames.length).toBeGreaterThan(0);
      }
      expect(fetchSpy).not.toHaveBeenCalled();

      const cppCfg = getLanguageConfig('cpp');
      const code = cppCfg.presets[0].code;
      const frames = cppCfg.trace(code).frames;

      const html = renderToStaticMarkup(
        React.createElement(InsightsAndErrorsView, {
          code,
          language: 'cpp',
          frames,
          currentFrame: frames[frames.length - 1],
          explanationLang: 'en',
          aiAssistEnabled: true,
          aiConsentAccepted: true,
        })
      );
      expect(html).toContain('Gemini AI Insights &amp; Errors');
      expect(html).toContain('Diagnose Insights &amp; Errors');
      expect(html).toContain('Local Rule-Based Coaching Summary');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Phase 5: Rate-Limit Edge Cases & Deployment Readiness Audit', () => {
  it('enforces daily per-subject cap (429) and fails closed on Redis exceptions or Lua error payloads', async () => {
    const mockGemini: GeminiClientLike = { interactions: { create: vi.fn() } };

    const dailyDeniedFetch = vi.fn(async () =>
      new Response(JSON.stringify({ result: [0, 'subject_daily', 7200, 0, 0] }), { status: 200 })
    );
    const dailyHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-key',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: dailyDeniedFetch,
      geminiClient: mockGemini,
    });
    const dailyRes = await dailyHandler(makeValidRequest());
    expect(dailyRes.status).toBe(429);
    expect(dailyRes.headers.get('Retry-After')).toBe('7200');
    expect(await dailyRes.json()).toMatchObject({
      code: 'RATE_LIMITED_DAILY',
      fallbackRecommended: true,
    });
    expect(mockGemini.interactions.create).not.toHaveBeenCalled();

    const luaErrorFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'ERR script error' }), { status: 200 })
    );
    const luaErrorHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-key',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: luaErrorFetch,
      geminiClient: mockGemini,
    });
    const luaErrRes = await luaErrorHandler(makeValidRequest());
    expect(luaErrRes.status).toBe(503);
    expect(await luaErrRes.json()).toMatchObject({
      code: 'RATE_LIMIT_UNAVAILABLE',
      fallbackRecommended: true,
    });

    const throwFetch = vi.fn(async () => {
      throw new Error('Network unreachable');
    });
    const throwHandler = createAnalyzeHandler({
      env: {
        VERCEL_ENV: 'production',
        GEMINI_API_KEY: 'test-key',
        UPSTASH_REDIS_REST_URL: 'https://upstash.example.com',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      rateLimitFetch: throwFetch,
      geminiClient: mockGemini,
    });
    const throwRes = await throwHandler(makeValidRequest());
    expect(throwRes.status).toBe(503);
    expect(mockGemini.interactions.create).not.toHaveBeenCalled();
  });

  it('includes vercel.json, .env.example, and .gitignore rules excluding real .env files', () => {
    const root = process.cwd();
    const vercelCfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as {
      framework?: string;
      functions?: Record<string, { maxDuration?: number }>;
    };
    expect(vercelCfg.framework).toBe('vite');
    expect(vercelCfg.functions?.['api/ai/analyze.ts']?.maxDuration).toBeGreaterThanOrEqual(10);

    const gitignore = readFileSync(join(root, '.gitignore'), 'utf8');
    expect(gitignore).toContain('.env');
    expect(gitignore).toContain('.env.*');
    expect(gitignore).toContain('!.env.example');

    const envExample = readFileSync(join(root, '.env.example'), 'utf8');
    expect(envExample).toContain('GEMINI_API_KEY=');
    expect(envExample).toContain('UPSTASH_REDIS_REST_URL=');
    expect(envExample).not.toContain('VITE_GEMINI_');
  });
});
