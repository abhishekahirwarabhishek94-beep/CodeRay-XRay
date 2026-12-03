export class InvalidStdinError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidStdinError';
  }
}

export class NeedsInputSignal {
  line: number;
  promptLabel: string;
  expectedType: string;

  constructor(line: number, promptLabel: string, expectedType: string) {
    this.line = line;
    this.promptLabel = promptLabel;
    this.expectedType = expectedType;
  }
}

/**
 * Shared sequential stdin stream for all CodeRay XRay simulated runtimes.
 * Tracks character offset cleanly across token, line, and single-char reads.
 */
export class StdinStream {
  private readonly text: string;
  private pos = 0;

  constructor(rawInput = '') {
    this.text = rawInput.replace(/\r\n/g, '\n');
  }

  private skipWhitespace(): void {
    while (this.pos < this.text.length && /\s/.test(this.text[this.pos])) {
      this.pos++;
    }
  }

  hasRemainingChars(): boolean {
    return this.pos < this.text.length;
  }

  readToken(): string | null {
    this.skipWhitespace();
    if (this.pos >= this.text.length) {
      return null;
    }
    const start = this.pos;
    while (this.pos < this.text.length && !/\s/.test(this.text[this.pos])) {
      this.pos++;
    }
    return this.text.slice(start, this.pos);
  }

  readInt(): number | null {
    const tok = this.readToken();
    if (tok === null) return null;
    if (!/^[+-]?(0[xX][0-9a-fA-F]+|\d+)$/.test(tok)) {
      const asFloat = Number(tok);
      if (Number.isFinite(asFloat)) {
        return Math.trunc(asFloat);
      }
      throw new InvalidStdinError(`Expected an integer token from stdin, got "${tok}".`);
    }
    return tok.startsWith('0x') || tok.startsWith('0X')
      ? Number.parseInt(tok, 16)
      : Number.parseInt(tok, 10);
  }

  readFloat(): number | null {
    const tok = this.readToken();
    if (tok === null) return null;
    const val = Number(tok);
    if (!Number.isFinite(val)) {
      throw new InvalidStdinError(`Expected a numeric token from stdin, got "${tok}".`);
    }
    return val;
  }

  readTokenChar(): string | null {
    this.skipWhitespace();
    if (this.pos >= this.text.length) return null;
    return this.text[this.pos++];
  }

  readRawChar(): string | null {
    if (this.pos >= this.text.length) return null;
    return this.text[this.pos++];
  }

  readLine(): string | null {
    if (this.pos >= this.text.length) return null;
    const nlIdx = this.text.indexOf('\n', this.pos);
    if (nlIdx === -1) {
      const line = this.text.slice(this.pos);
      this.pos = this.text.length;
      return line;
    }
    const line = this.text.slice(this.pos, nlIdx);
    this.pos = nlIdx + 1;
    return line;
  }

  ignore(count = 1, delim?: string): void {
    const limit = Math.max(0, count);
    for (let k = 0; k < limit && this.pos < this.text.length; k++) {
      const ch = this.text[this.pos++];
      if (delim !== undefined && ch === delim) {
        break;
      }
    }
  }
}
