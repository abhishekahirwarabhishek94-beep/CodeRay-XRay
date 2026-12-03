import { LanguageId, VisualizerMode, VisualizerTraceResult } from '../engine/types';

export const TRACE_DEBOUNCE_MS = 180;

export interface CommittedTraceSnapshot {
  language: LanguageId;
  code: string;
  stdin: string;
  result: VisualizerTraceResult;
}

export interface DebouncedTraceController {
  runImmediate: (language: LanguageId, code: string, stdin?: string) => CommittedTraceSnapshot;
  schedule: (language: LanguageId, code: string, stdinOrDelay?: string | number, delayMs?: number) => void;
  flush: () => CommittedTraceSnapshot | null;
  hasPending: () => boolean;
  getLatestCommitted: () => CommittedTraceSnapshot | null;
  dispose: () => void;
}

export function getModeForLanguage(language: LanguageId): VisualizerMode {
  if (language === 'cpp') return 'raw-memory';
  if (language === 'htmlcss') return 'dom-xray';
  return 'object-graph';
}

export function createDebouncedTraceController(
  traceRunner: (language: LanguageId, code: string, stdin?: string) => VisualizerTraceResult,
  onCommit: (snapshot: CommittedTraceSnapshot) => void
): DebouncedTraceController {
  let seq = 0;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let pending: { seq: number; language: LanguageId; code: string; stdin?: string } | null = null;
  let latestCommitted: CommittedTraceSnapshot | null = null;

  const clearTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const invokeRunner = (language: LanguageId, code: string, stdin?: string): VisualizerTraceResult =>
    stdin !== undefined ? traceRunner(language, code, stdin) : traceRunner(language, code);

  const executeCommit = (
    language: LanguageId,
    code: string,
    stdin: string | undefined,
    targetSeq: number
  ): CommittedTraceSnapshot | null => {
    const result = invokeRunner(language, code, stdin);
    // Reject result if a newer immediate/scheduled request superseded this run
    if (targetSeq !== seq) {
      return null;
    }
    const snapshot: CommittedTraceSnapshot = { language, code, stdin: stdin ?? '', result };
    latestCommitted = snapshot;
    onCommit(snapshot);
    return snapshot;
  };

  return {
    runImmediate(language: LanguageId, code: string, stdin?: string): CommittedTraceSnapshot {
      clearTimer();
      pending = null;
      const currentSeq = ++seq;
      const result = invokeRunner(language, code, stdin);
      const snapshot: CommittedTraceSnapshot = { language, code, stdin: stdin ?? '', result };
      if (currentSeq === seq) {
        latestCommitted = snapshot;
        onCommit(snapshot);
      }
      return snapshot;
    },

    schedule(
      language: LanguageId,
      code: string,
      stdinOrDelay?: string | number,
      delayMs = TRACE_DEBOUNCE_MS
    ): void {
      const stdin = typeof stdinOrDelay === 'string' ? stdinOrDelay : undefined;
      const resolvedDelay = typeof stdinOrDelay === 'number' ? stdinOrDelay : delayMs;
      clearTimer();
      const mySeq = ++seq;
      pending = { seq: mySeq, language, code, stdin };
      timerId = setTimeout(() => {
        timerId = null;
        if (!pending || pending.seq !== seq) {
          return;
        }
        const target = pending;
        pending = null;
        executeCommit(target.language, target.code, target.stdin, target.seq);
      }, resolvedDelay);
    },

    flush(): CommittedTraceSnapshot | null {
      if (!pending) return null;
      const target = pending;
      clearTimer();
      pending = null;
      const mySeq = ++seq;
      return executeCommit(target.language, target.code, target.stdin, mySeq);
    },

    hasPending(): boolean {
      return pending !== null;
    },

    getLatestCommitted(): CommittedTraceSnapshot | null {
      return latestCommitted;
    },

    dispose(): void {
      clearTimer();
      pending = null;
      seq++;
    },
  };
}
