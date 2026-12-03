import { LanguageId, VisualizerMode, VisualizerTraceResult } from '../engine/types';

export const TRACE_DEBOUNCE_MS = 180;

export interface CommittedTraceSnapshot {
  language: LanguageId;
  code: string;
  result: VisualizerTraceResult;
}

export interface DebouncedTraceController {
  runImmediate: (language: LanguageId, code: string) => CommittedTraceSnapshot;
  schedule: (language: LanguageId, code: string, delayMs?: number) => void;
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
  traceRunner: (language: LanguageId, code: string) => VisualizerTraceResult,
  onCommit: (snapshot: CommittedTraceSnapshot) => void
): DebouncedTraceController {
  let seq = 0;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let pending: { seq: number; language: LanguageId; code: string } | null = null;
  let latestCommitted: CommittedTraceSnapshot | null = null;

  const clearTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const executeCommit = (
    language: LanguageId,
    code: string,
    targetSeq: number
  ): CommittedTraceSnapshot | null => {
    const result = traceRunner(language, code);
    // Reject result if a newer immediate/scheduled request superseded this run
    if (targetSeq !== seq) {
      return null;
    }
    const snapshot: CommittedTraceSnapshot = { language, code, result };
    latestCommitted = snapshot;
    onCommit(snapshot);
    return snapshot;
  };

  return {
    runImmediate(language: LanguageId, code: string): CommittedTraceSnapshot {
      clearTimer();
      pending = null;
      const currentSeq = ++seq;
      const result = traceRunner(language, code);
      const snapshot: CommittedTraceSnapshot = { language, code, result };
      if (currentSeq === seq) {
        latestCommitted = snapshot;
        onCommit(snapshot);
      }
      return snapshot;
    },

    schedule(language: LanguageId, code: string, delayMs = TRACE_DEBOUNCE_MS): void {
      clearTimer();
      const mySeq = ++seq;
      pending = { seq: mySeq, language, code };
      timerId = setTimeout(() => {
        timerId = null;
        if (!pending || pending.seq !== seq) {
          return;
        }
        const target = pending;
        pending = null;
        executeCommit(target.language, target.code, target.seq);
      }, delayMs);
    },

    flush(): CommittedTraceSnapshot | null {
      if (!pending) return null;
      const target = pending;
      clearTimer();
      pending = null;
      const mySeq = ++seq;
      return executeCommit(target.language, target.code, mySeq);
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
