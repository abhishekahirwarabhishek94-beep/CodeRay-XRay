export const DEFAULT_MAX_STDOUT_LINES = 200;
export const DEFAULT_MAX_STDOUT_CHARS = 8192;

export interface StdoutSnapshot {
  stdout: string[];
  stdoutText: string;
  truncated: boolean;
}

const EMPTY_STDOUT_LINES: string[] = Object.freeze([] as string[]) as string[];

const INITIAL_SNAPSHOT: StdoutSnapshot = Object.freeze({
  stdout: EMPTY_STDOUT_LINES,
  stdoutText: '',
  truncated: false,
});

/**
 * Bounded incremental stdout line/text buffer.
 * - Avoids O(N^2) cumulative join/split across thousands of execution steps.
 * - Preserves exact normal/small stdout output byte-for-byte.
 * - Caps large traces while preserving newest output and emitting a clear truncation notice.
 */
export class StdoutBuffer {
  private readonly maxLines: number;
  private readonly maxChars: number;

  private rawLines: string[] = [''];
  private startIdx = 0;
  private hasOutput = false;
  private currentCharCount = 0;
  private truncatedLinesCount = 0;
  private truncatedCharsCount = 0;

  private dirty = false;
  private cached: StdoutSnapshot = INITIAL_SNAPSHOT;

  constructor(
    maxLines = DEFAULT_MAX_STDOUT_LINES,
    maxChars = DEFAULT_MAX_STDOUT_CHARS
  ) {
    this.maxLines = Math.max(1, maxLines);
    this.maxChars = Math.max(64, maxChars);
  }

  append(chunk: string): void {
    if (!chunk) return;
    this.hasOutput = true;
    this.dirty = true;

    const parts = chunk.split('\n');
    const lastIdx = this.rawLines.length - 1;
    this.rawLines[lastIdx] += parts[0];
    this.currentCharCount += parts[0].length;

    for (let i = 1; i < parts.length; i++) {
      this.rawLines.push(parts[i]);
      this.currentCharCount += 1 + parts[i].length;
    }

    this.enforceBounds();
  }

  private enforceBounds(): void {
    const trailingEmpty = this.rawLines[this.rawLines.length - 1] === '' ? 1 : 0;
    const effectiveMaxRawLines = this.maxLines + trailingEmpty;

    while (this.rawLines.length - this.startIdx > effectiveMaxRawLines) {
      const removed = this.rawLines[this.startIdx++];
      this.currentCharCount -= removed.length + 1;
      this.truncatedLinesCount++;
    }

    while (
      this.rawLines.length - this.startIdx > 1 &&
      this.currentCharCount > this.maxChars
    ) {
      const removed = this.rawLines[this.startIdx++];
      this.currentCharCount -= removed.length + 1;
      this.truncatedLinesCount++;
    }

    if (
      this.rawLines.length - this.startIdx === 1 &&
      this.currentCharCount > this.maxChars
    ) {
      const sole = this.rawLines[this.startIdx];
      const excess = sole.length - this.maxChars;
      if (excess > 0) {
        this.rawLines[this.startIdx] = sole.slice(excess);
        this.currentCharCount = this.rawLines[this.startIdx].length;
        this.truncatedCharsCount += excess;
      }
    }

    // Periodically compact discarded prefix entries to keep backing array bounded
    if (this.startIdx >= 64) {
      this.rawLines = this.rawLines.slice(this.startIdx);
      this.startIdx = 0;
    }
  }

  getSnapshot(): StdoutSnapshot {
    if (!this.dirty) {
      return this.cached;
    }
    this.dirty = false;

    if (!this.hasOutput) {
      this.cached = INITIAL_SNAPSHOT;
      return this.cached;
    }

    const visible = this.rawLines.slice(this.startIdx);
    const isTruncated =
      this.truncatedLinesCount > 0 || this.truncatedCharsCount > 0;

    if (!isTruncated) {
      const stdout = Object.freeze(visible) as string[];
      const stdoutText = visible.join('\n');
      this.cached = Object.freeze({ stdout, stdoutText, truncated: false });
      return this.cached;
    }

    const notice = this.formatTruncationNotice();
    const linesWithNotice = Object.freeze([notice, ...visible]) as string[];
    const stdoutText = linesWithNotice.join('\n');
    this.cached = Object.freeze({
      stdout: linesWithNotice,
      stdoutText,
      truncated: true,
    });
    return this.cached;
  }

  private formatTruncationNotice(): string {
    const parts: string[] = [];
    if (this.truncatedLinesCount > 0) {
      parts.push(
        `${this.truncatedLinesCount} earlier line${this.truncatedLinesCount === 1 ? '' : 's'}`
      );
    }
    if (this.truncatedCharsCount > 0) {
      parts.push(`${this.truncatedCharsCount} earlier chars`);
    }
    return `[... stdout truncated: omitted ${parts.join(' and ')}; showing newest output ...]`;
  }
}
