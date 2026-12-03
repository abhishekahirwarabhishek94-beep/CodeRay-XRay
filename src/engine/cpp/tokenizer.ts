export type TokenType =
  | 'KEYWORD'
  | 'IDENT'
  | 'NUMBER'
  | 'STRING'
  | 'CHAR'
  | 'OP'
  | 'PUNCT'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  col: number;
}

const KEYWORDS = new Set([
  'int',
  'float',
  'double',
  'char',
  'bool',
  'string',
  'void',
  'long',
  'short',
  'unsigned',
  'signed',
  'auto',
  'nullptr',
  'NULL',
  'true',
  'false',
  'new',
  'delete',
  'return',
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'default',
  'break',
  'continue',
  'const',
  'using',
  'namespace',
  'std',
  'cout',
  'cin',
  'getline',
  'scanf',
  'getchar',
  'endl',
  'boolalpha',
  'sizeof',
]);

const MULTI_CHAR_OPS = [
  '<<',
  '>>',
  '++',
  '--',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '::',
  '->',
];

const SINGLE_CHAR_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|', '^', '~']);
const PUNCTS = new Set(['(', ')', '{', '}', '[', ']', ';', ',', ':', '?', '.']);

export class LexerError extends Error {
  line: number;
  col: number;
  constructor(message: string, line: number, col: number) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const len = source.length;

  const advance = (count = 1) => {
    for (let k = 0; k < count; k++) {
      if (source[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance(1);
      continue;
    }

    // Preprocessor directives like #include <iostream>
    if (ch === '#') {
      while (i < len && source[i] !== '\n') {
        advance(1);
      }
      continue;
    }

    // Single-line comment
    if (ch === '/' && source[i + 1] === '/') {
      while (i < len && source[i] !== '\n') {
        advance(1);
      }
      continue;
    }

    // Multi-line comment
    if (ch === '/' && source[i + 1] === '*') {
      const startLine = line;
      const startCol = col;
      advance(2);
      let closed = false;
      while (i < len) {
        if (source[i] === '*' && source[i + 1] === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance(1);
      }
      if (!closed) {
        throw new LexerError('Unterminated block comment /* ... */', startLine, startCol);
      }
      continue;
    }

    // String literal
    if (ch === '"') {
      const startLine = line;
      const startCol = col;
      advance(1);
      let str = '';
      let closed = false;
      while (i < len) {
        if (source[i] === '\\' && i + 1 < len) {
          const next = source[i + 1];
          if (next === 'n') str += '\n';
          else if (next === 't') str += '\t';
          else if (next === 'r') str += '\r';
          else if (next === '\\') str += '\\';
          else if (next === '"') str += '"';
          else if (next === '0') str += '\0';
          else str += next;
          advance(2);
          continue;
        }
        if (source[i] === '"') {
          advance(1);
          closed = true;
          break;
        }
        if (source[i] === '\n') {
          throw new LexerError('Unterminated string literal', startLine, startCol);
        }
        str += source[i];
        advance(1);
      }
      if (!closed) {
        throw new LexerError('Unterminated string literal', startLine, startCol);
      }
      tokens.push({ type: 'STRING', value: str, line: startLine, col: startCol });
      continue;
    }

    // Char literal
    if (ch === "'") {
      const startLine = line;
      const startCol = col;
      advance(1);
      let charVal = '';
      if (i < len && source[i] === '\\' && i + 1 < len) {
        const next = source[i + 1];
        if (next === 'n') charVal = '\n';
        else if (next === 't') charVal = '\t';
        else if (next === '0') charVal = '\0';
        else if (next === "'") charVal = "'";
        else if (next === '\\') charVal = '\\';
        else charVal = next;
        advance(2);
      } else if (i < len && source[i] !== "'" && source[i] !== '\n') {
        charVal = source[i];
        advance(1);
      } else {
        throw new LexerError('Empty or invalid char literal', startLine, startCol);
      }
      if (source[i] !== "'") {
        throw new LexerError('Unterminated char literal', startLine, startCol);
      }
      advance(1);
      tokens.push({ type: 'CHAR', value: charVal, line: startLine, col: startCol });
      continue;
    }

    // Number literal (hex, int, float/double)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(source[i + 1]))) {
      const startLine = line;
      const startCol = col;
      let numStr = '';
      if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        numStr += source.slice(i, i + 2);
        advance(2);
        while (i < len && /[0-9a-fA-F]/.test(source[i])) {
          numStr += source[i];
          advance(1);
        }
      } else {
        let hasDot = false;
        while (i < len && (/[0-9]/.test(source[i]) || (!hasDot && source[i] === '.'))) {
          if (source[i] === '.') hasDot = true;
          numStr += source[i];
          advance(1);
        }
        if (i < len && /[fFlLuU]/.test(source[i])) {
          numStr += source[i];
          advance(1);
        }
      }
      tokens.push({ type: 'NUMBER', value: numStr, line: startLine, col: startCol });
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_]/.test(ch)) {
      const startLine = line;
      const startCol = col;
      let ident = '';
      while (i < len && /[a-zA-Z0-9_]/.test(source[i])) {
        ident += source[i];
        advance(1);
      }
      tokens.push({
        type: KEYWORDS.has(ident) ? 'KEYWORD' : 'IDENT',
        value: ident,
        line: startLine,
        col: startCol,
      });
      continue;
    }

    // Multi-char operators
    const two = source.slice(i, i + 2);
    if (MULTI_CHAR_OPS.includes(two)) {
      tokens.push({ type: 'OP', value: two, line, col });
      advance(2);
      continue;
    }

    // Single-char operators
    if (SINGLE_CHAR_OPS.has(ch)) {
      tokens.push({ type: 'OP', value: ch, line, col });
      advance(1);
      continue;
    }

    // Punctuation
    if (PUNCTS.has(ch)) {
      tokens.push({ type: 'PUNCT', value: ch, line, col });
      advance(1);
      continue;
    }

    throw new LexerError(`Unexpected character '${ch}'`, line, col);
  }

  tokens.push({ type: 'EOF', value: '', line, col });
  return tokens;
}
