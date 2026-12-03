export interface ApiTelemetryEvent {
  requestId: string;
  status: number;
  code: string;
  mode?: string;
  language?: string;
  subjectKind?: 'user' | 'ip';
  durationMs: number;
  remainingDaily?: number;
}

/**
 * Emits metadata-only operational logs.
 * Strictly prohibits logging student source code, prompts, diagnostics, raw IPs, or secrets.
 */
export function logApiEvent(event: ApiTelemetryEvent): void {
  const payload = {
    ts: new Date().toISOString(),
    service: 'coderay-ai-analyze',
    requestId: event.requestId,
    status: event.status,
    code: event.code,
    mode: event.mode ?? 'unknown',
    language: event.language ?? 'unknown',
    subjectKind: event.subjectKind ?? 'unknown',
    durationMs: Math.max(0, Math.round(event.durationMs)),
    ...(typeof event.remainingDaily === 'number' ? { remainingDaily: event.remainingDaily } : {}),
  };

  if (event.status >= 500) {
    console.error(JSON.stringify(payload));
  } else {
    console.info(JSON.stringify(payload));
  }
}
