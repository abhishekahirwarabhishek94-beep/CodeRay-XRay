import {
  Diagnostic,
  HeapObjectEntry,
  HeapObjectSnapshot,
  PointerArrow,
  StackFrameSnapshot,
  StackVariable,
  VisualizerFrame,
  VisualizerTraceResult,
} from '../types';
import { StdoutBuffer } from '../utils/stdoutBuffer';
import { NeedsInputSignal, StdinStream } from '../utils/stdinBuffer';

const MAX_STEPS = 2000;

type PyTokenType =
  | 'INDENT'
  | 'DEDENT'
  | 'NEWLINE'
  | 'KEYWORD'
  | 'IDENT'
  | 'NUMBER'
  | 'STRING'
  | 'FSTRING'
  | 'OP'
  | 'PUNCT'
  | 'EOF';

interface PyToken {
  type: PyTokenType;
  value: string;
  line: number;
}

const PY_KEYWORDS = new Set([
  'def',
  'return',
  'if',
  'elif',
  'else',
  'for',
  'in',
  'while',
  'and',
  'or',
  'not',
  'is',
  'True',
  'False',
  'None',
  'pass',
]);

class PySyntaxError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(message);
    this.line = line;
  }
}

class PyRuntimeError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(message);
    this.line = line;
  }
}

class PyReturnSignal {
  value: PyVal;
  line: number;
  constructor(value: PyVal, line: number) {
    this.value = value;
    this.line = line;
  }
}

function tokenizePython(source: string): PyToken[] {
  const tokens: PyToken[] = [];
  const lines = source.split(/\r?\n/);
  const indentStack: number[] = [0];
  let bracketDepth = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineNum = lineIdx + 1;
    const rawLine = lines[lineIdx];

    // Check if line is blank or comment-only
    let firstNonSpace = 0;
    while (firstNonSpace < rawLine.length && (rawLine[firstNonSpace] === ' ' || rawLine[firstNonSpace] === '\t')) {
      firstNonSpace++;
    }
    if (firstNonSpace >= rawLine.length || rawLine[firstNonSpace] === '#') {
      continue;
    }

    if (bracketDepth === 0) {
      let indent = 0;
      for (let k = 0; k < firstNonSpace; k++) {
        indent += rawLine[k] === '\t' ? 4 : 1;
      }
      const currentIndent = indentStack[indentStack.length - 1];
      if (indent > currentIndent) {
        indentStack.push(indent);
        tokens.push({ type: 'INDENT', value: '', line: lineNum });
      } else if (indent < currentIndent) {
        while (indentStack.length > 1 && indent < indentStack[indentStack.length - 1]) {
          indentStack.pop();
          tokens.push({ type: 'DEDENT', value: '', line: lineNum });
        }
        if (indent !== indentStack[indentStack.length - 1]) {
          throw new PySyntaxError('IndentationError: unindent does not match any outer indentation level', lineNum);
        }
      }
    }

    let i = firstNonSpace;
    while (i < rawLine.length) {
      const ch = rawLine[i];
      if (ch === ' ' || ch === '\t') {
        i++;
        continue;
      }
      if (ch === '#') {
        break;
      }

      // f-string or string literal
      const isFString = (ch === 'f' || ch === 'F') && (rawLine[i + 1] === '"' || rawLine[i + 1] === "'");
      if (isFString || ch === '"' || ch === "'") {
        const quote = isFString ? rawLine[i + 1] : ch;
        i += isFString ? 2 : 1;
        let val = '';
        let closed = false;
        while (i < rawLine.length) {
          if (rawLine[i] === '\\' && i + 1 < rawLine.length) {
            const nxt = rawLine[i + 1];
            if (nxt === 'n') val += '\n';
            else if (nxt === 't') val += '\t';
            else val += nxt;
            i += 2;
            continue;
          }
          if (rawLine[i] === quote) {
            i++;
            closed = true;
            break;
          }
          val += rawLine[i++];
        }
        if (!closed) {
          throw new PySyntaxError('Unterminated string literal', lineNum);
        }
        tokens.push({ type: isFString ? 'FSTRING' : 'STRING', value: val, line: lineNum });
        continue;
      }

      // Numbers
      if (/[0-9]/.test(ch)) {
        let num = '';
        let hasDot = false;
        while (i < rawLine.length && (/[0-9]/.test(rawLine[i]) || (!hasDot && rawLine[i] === '.'))) {
          if (rawLine[i] === '.') hasDot = true;
          num += rawLine[i++];
        }
        tokens.push({ type: 'NUMBER', value: num, line: lineNum });
        continue;
      }

      // Identifiers & Keywords
      if (/[a-zA-Z_]/.test(ch)) {
        let id = '';
        while (i < rawLine.length && /[a-zA-Z0-9_]/.test(rawLine[i])) {
          id += rawLine[i++];
        }
        tokens.push({
          type: PY_KEYWORDS.has(id) ? 'KEYWORD' : 'IDENT',
          value: id,
          line: lineNum,
        });
        continue;
      }

      // Two-char operators
      const two = rawLine.slice(i, i + 2);
      if (['//', '**', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%='].includes(two)) {
        tokens.push({ type: 'OP', value: two, line: lineNum });
        i += 2;
        continue;
      }

      if ('+-*/%<>=!'.includes(ch)) {
        tokens.push({ type: 'OP', value: ch, line: lineNum });
        i++;
        continue;
      }

      if ('()[]{},.:'.includes(ch)) {
        if (ch === '(' || ch === '[' || ch === '{') bracketDepth++;
        if (ch === ')' || ch === ']' || ch === '}') bracketDepth = Math.max(0, bracketDepth - 1);
        tokens.push({ type: 'PUNCT', value: ch, line: lineNum });
        i++;
        continue;
      }

      throw new PySyntaxError(`Unexpected character '${ch}'`, lineNum);
    }

    if (bracketDepth === 0) {
      tokens.push({ type: 'NEWLINE', value: '', line: lineNum });
    }
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ type: 'DEDENT', value: '', line: lines.length });
  }
  tokens.push({ type: 'EOF', value: '', line: lines.length });
  return tokens;
}

type PyExpr =
  | { kind: 'lit'; valType: 'int' | 'float' | 'str' | 'bool' | 'none'; value: number | string | boolean | null; line: number }
  | { kind: 'fstring'; template: string; line: number }
  | { kind: 'ident'; name: string; line: number }
  | { kind: 'list'; items: PyExpr[]; line: number }
  | { kind: 'tuple'; items: PyExpr[]; line: number }
  | { kind: 'dict'; entries: { key: PyExpr; value: PyExpr }[]; line: number }
  | { kind: 'unary'; op: string; operand: PyExpr; line: number }
  | { kind: 'binary'; op: string; left: PyExpr; right: PyExpr; line: number }
  | { kind: 'index'; target: PyExpr; index: PyExpr; line: number }
  | { kind: 'attr'; target: PyExpr; name: string; line: number }
  | { kind: 'call'; callee: PyExpr; args: PyExpr[]; line: number };

type PyStmt =
  | { kind: 'def'; name: string; params: string[]; body: PyStmt[]; line: number }
  | { kind: 'return'; value?: PyExpr; line: number }
  | { kind: 'if'; branches: { cond: PyExpr; body: PyStmt[] }[]; elseBody?: PyStmt[]; line: number }
  | { kind: 'while'; cond: PyExpr; body: PyStmt[]; line: number }
  | { kind: 'for'; varName: string; iter: PyExpr; body: PyStmt[]; line: number }
  | { kind: 'assign'; target: PyExpr; op: string; value: PyExpr; line: number }
  | { kind: 'expr'; expr: PyExpr; line: number }
  | { kind: 'pass'; line: number };

class PyParser {
  private tokens: PyToken[];
  private pos = 0;

  constructor(tokens: PyToken[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): PyToken {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): PyToken {
    const t = this.peek();
    if (t.type !== 'EOF') this.pos++;
    return t;
  }

  private check(val: string, type?: PyTokenType): boolean {
    const t = this.peek();
    if (type) return t.type === type && t.value === val;
    if (t.type === 'STRING' || t.type === 'FSTRING' || t.type === 'NUMBER') return false;
    return t.value === val;
  }

  private match(val: string, type?: PyTokenType): boolean {
    if (this.check(val, type)) {
      this.advance();
      return true;
    }
    return false;
  }

  private expect(val: string, msg?: string): PyToken {
    if (this.check(val)) return this.advance();
    const t = this.peek();
    throw new PySyntaxError(msg ?? `Expected '${val}', found '${t.value || t.type}'`, t.line);
  }

  private skipNewlines() {
    while (this.peek().type === 'NEWLINE') this.advance();
  }

  parseProgram(): PyStmt[] {
    const stmts: PyStmt[] = [];
    this.skipNewlines();
    while (this.peek().type !== 'EOF') {
      stmts.push(this.parseStmt());
      this.skipNewlines();
    }
    return stmts;
  }

  private parseSuite(): PyStmt[] {
    this.expect(':', "Expected ':' before block");
    if (this.peek().type !== 'NEWLINE') {
      return [this.parseSimpleStmt()];
    }
    this.skipNewlines();
    if (this.peek().type !== 'INDENT') {
      throw new PySyntaxError('Expected an indented block', this.peek().line);
    }
    this.advance(); // INDENT
    const body: PyStmt[] = [];
    while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
      this.skipNewlines();
      if (this.peek().type === 'DEDENT' || this.peek().type === 'EOF') break;
      body.push(this.parseStmt());
      this.skipNewlines();
    }
    if (this.peek().type === 'DEDENT') this.advance();
    return body;
  }

  private parseStmt(): PyStmt {
    const t = this.peek();
    if (t.value === 'def') {
      this.advance();
      const nameTok = this.advance();
      if (nameTok.type !== 'IDENT') throw new PySyntaxError('Expected function name', nameTok.line);
      this.expect('(');
      const params: string[] = [];
      if (!this.check(')')) {
        do {
          const p = this.advance();
          if (p.type !== 'IDENT') throw new PySyntaxError('Expected parameter name', p.line);
          params.push(p.value);
        } while (this.match(','));
      }
      this.expect(')');
      const body = this.parseSuite();
      return { kind: 'def', name: nameTok.value, params, body, line: t.line };
    }

    if (t.value === 'if') {
      this.advance();
      const branches: { cond: PyExpr; body: PyStmt[] }[] = [];
      const firstCond = this.parseExpr();
      const firstBody = this.parseSuite();
      branches.push({ cond: firstCond, body: firstBody });
      this.skipNewlines();
      while (this.check('elif')) {
        this.advance();
        const c = this.parseExpr();
        const b = this.parseSuite();
        branches.push({ cond: c, body: b });
        this.skipNewlines();
      }
      let elseBody: PyStmt[] | undefined;
      if (this.match('else')) {
        elseBody = this.parseSuite();
      }
      return { kind: 'if', branches, elseBody, line: t.line };
    }

    if (t.value === 'while') {
      this.advance();
      const cond = this.parseExpr();
      const body = this.parseSuite();
      return { kind: 'while', cond, body, line: t.line };
    }

    if (t.value === 'for') {
      this.advance();
      const v = this.advance();
      if (v.type !== 'IDENT') throw new PySyntaxError('Expected loop variable', v.line);
      this.expect('in');
      const iter = this.parseExpr();
      const body = this.parseSuite();
      return { kind: 'for', varName: v.value, iter, body, line: t.line };
    }

    return this.parseSimpleStmt();
  }

  private parseSimpleStmt(): PyStmt {
    const t = this.peek();
    if (this.match('pass')) {
      if (this.peek().type === 'NEWLINE') this.advance();
      return { kind: 'pass', line: t.line };
    }
    if (this.match('return')) {
      let value: PyExpr | undefined;
      if (this.peek().type !== 'NEWLINE' && this.peek().type !== 'EOF' && this.peek().type !== 'DEDENT') {
        value = this.parseExpr();
      }
      if (this.peek().type === 'NEWLINE') this.advance();
      return { kind: 'return', value, line: t.line };
    }

    let expr = this.parseExpr();
    if (this.match(',')) {
      const items: PyExpr[] = [expr];
      do {
        if (this.check('=') || this.peek().type === 'NEWLINE') break;
        items.push(this.parseExpr());
      } while (this.match(','));
      expr = { kind: 'tuple', items, line: t.line };
    }
    const opTok = this.peek();
    if (opTok.type === 'OP' && ['=', '+=', '-=', '*=', '/=', '%='].includes(opTok.value)) {
      this.advance();
      let val = this.parseExpr();
      if (opTok.value === '=' && this.match(',')) {
        const rhsItems: PyExpr[] = [val];
        do {
          if (this.peek().type === 'NEWLINE' || this.peek().type === 'EOF' || this.peek().type === 'DEDENT') break;
          rhsItems.push(this.parseExpr());
        } while (this.match(','));
        val = { kind: 'tuple', items: rhsItems, line: opTok.line };
      }
      if (this.peek().type === 'NEWLINE') this.advance();
      return { kind: 'assign', target: expr, op: opTok.value, value: val, line: t.line };
    }

    if (this.peek().type === 'NEWLINE') this.advance();
    return { kind: 'expr', expr, line: t.line };
  }

  private parseExpr(): PyExpr {
    return this.parseOr();
  }

  private parseOr(): PyExpr {
    let e = this.parseAnd();
    while (this.match('or')) {
      const r = this.parseAnd();
      e = { kind: 'binary', op: 'or', left: e, right: r, line: e.line };
    }
    return e;
  }

  private parseAnd(): PyExpr {
    let e = this.parseNot();
    while (this.match('and')) {
      const r = this.parseNot();
      e = { kind: 'binary', op: 'and', left: e, right: r, line: e.line };
    }
    return e;
  }

  private parseNot(): PyExpr {
    if (this.check('not')) {
      const t = this.advance();
      return { kind: 'unary', op: 'not', operand: this.parseNot(), line: t.line };
    }
    return this.parseComparison();
  }

  private parseComparison(): PyExpr {
    let e = this.parseAdd();
    while (true) {
      const t = this.peek();
      if (['==', '!=', '<', '>', '<=', '>='].includes(t.value)) {
        this.advance();
        e = { kind: 'binary', op: t.value, left: e, right: this.parseAdd(), line: t.line };
      } else if (t.value === 'in') {
        this.advance();
        e = { kind: 'binary', op: 'in', left: e, right: this.parseAdd(), line: t.line };
      } else if (t.value === 'is') {
        this.advance();
        const negated = this.match('not');
        e = { kind: 'binary', op: negated ? 'is not' : 'is', left: e, right: this.parseAdd(), line: t.line };
      } else {
        break;
      }
    }
    return e;
  }

  private parseAdd(): PyExpr {
    let e = this.parseMul();
    while (this.check('+') || this.check('-')) {
      const op = this.advance();
      e = { kind: 'binary', op: op.value, left: e, right: this.parseMul(), line: op.line };
    }
    return e;
  }

  private parseMul(): PyExpr {
    let e = this.parseUnary();
    while (this.check('*') || this.check('/') || this.check('//') || this.check('%')) {
      const op = this.advance();
      e = { kind: 'binary', op: op.value, left: e, right: this.parseUnary(), line: op.line };
    }
    return e;
  }

  private parseUnary(): PyExpr {
    if (this.check('-') || this.check('+')) {
      const op = this.advance();
      return { kind: 'unary', op: op.value, operand: this.parseUnary(), line: op.line };
    }
    return this.parsePower();
  }

  private parsePower(): PyExpr {
    const e = this.parsePostfix();
    if (this.match('**')) {
      return { kind: 'binary', op: '**', left: e, right: this.parseUnary(), line: e.line };
    }
    return e;
  }

  private parsePostfix(): PyExpr {
    let e = this.parsePrimary();
    while (true) {
      if (this.match('[')) {
        const line = e.line;
        const idx = this.parseExpr();
        this.expect(']');
        e = { kind: 'index', target: e, index: idx, line };
      } else if (this.match('.')) {
        const nameTok = this.advance();
        if (nameTok.type !== 'IDENT') throw new PySyntaxError('Expected attribute name', nameTok.line);
        e = { kind: 'attr', target: e, name: nameTok.value, line: nameTok.line };
      } else if (this.match('(')) {
        const args: PyExpr[] = [];
        if (!this.check(')')) {
          do {
            args.push(this.parseExpr());
          } while (this.match(','));
        }
        this.expect(')');
        e = { kind: 'call', callee: e, args, line: e.line };
      } else {
        break;
      }
    }
    return e;
  }

  private parsePrimary(): PyExpr {
    const t = this.peek();
    if (this.match('(')) {
      if (this.match(')')) {
        return { kind: 'tuple', items: [], line: t.line };
      }
      const first = this.parseExpr();
      if (this.match(',')) {
        const items: PyExpr[] = [first];
        if (!this.check(')')) {
          do {
            if (this.check(')')) break;
            items.push(this.parseExpr());
          } while (this.match(','));
        }
        this.expect(')');
        return { kind: 'tuple', items, line: t.line };
      }
      this.expect(')');
      return first;
    }
    if (this.match('[')) {
      const items: PyExpr[] = [];
      if (!this.check(']')) {
        do {
          if (this.check(']')) break;
          items.push(this.parseExpr());
        } while (this.match(','));
      }
      this.expect(']');
      return { kind: 'list', items, line: t.line };
    }
    if (this.match('{')) {
      const entries: { key: PyExpr; value: PyExpr }[] = [];
      if (!this.check('}')) {
        do {
          if (this.check('}')) break;
          const key = this.parseExpr();
          this.expect(':');
          const value = this.parseExpr();
          entries.push({ key, value });
        } while (this.match(','));
      }
      this.expect('}');
      return { kind: 'dict', entries, line: t.line };
    }
    if (t.type === 'NUMBER') {
      this.advance();
      const isFloat = t.value.includes('.');
      return {
        kind: 'lit',
        valType: isFloat ? 'float' : 'int',
        value: isFloat ? parseFloat(t.value) : parseInt(t.value, 10),
        line: t.line,
      };
    }
    if (t.type === 'STRING') {
      this.advance();
      return { kind: 'lit', valType: 'str', value: t.value, line: t.line };
    }
    if (t.type === 'FSTRING') {
      this.advance();
      return { kind: 'fstring', template: t.value, line: t.line };
    }
    if (t.value === 'True' || t.value === 'False') {
      this.advance();
      return { kind: 'lit', valType: 'bool', value: t.value === 'True', line: t.line };
    }
    if (t.value === 'None') {
      this.advance();
      return { kind: 'lit', valType: 'none', value: null, line: t.line };
    }
    if (t.type === 'IDENT') {
      this.advance();
      return { kind: 'ident', name: t.value, line: t.line };
    }
    throw new PySyntaxError(`Unexpected token '${t.value || t.type}'`, t.line);
  }
}

type PyVal =
  | { kind: 'int' | 'float'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'none' }
  | { kind: 'ref'; objectId: string };

interface PyHeapObj {
  id: string;
  label: string;
  kind: 'list' | 'tuple' | 'dict';
  listItems?: PyVal[];
  dictEntries?: { key: string; value: PyVal }[];
  justUpdated?: boolean;
  cachedEntries?: HeapObjectEntry[];
  cachedSnapshot?: HeapObjectSnapshot;
}

interface PyFrame {
  id: string;
  name: string;
  vars: Map<string, { id: string; value: PyVal; justUpdated?: boolean }>;
}

interface PyFunction {
  name: string;
  params: string[];
  body: PyStmt[];
  line: number;
}

class PythonTracer {
  private sourceLines: string[];
  private stdin: StdinStream;
  private functions = new Map<string, PyFunction>();
  private stackFrames: PyFrame[] = [];
  private heapObjects = new Map<string, PyHeapObj>();
  private frames: VisualizerFrame[] = [];
  private stdoutBuffer = new StdoutBuffer();
  private diagnostics: Diagnostic[] = [];

  private nextFrameSeq = 1;
  private nextVarSeq = 1;
  private nextObjSeq = 1;
  private stepCount = 0;
  private cachedDiagnosticsLen = -1;
  private cachedDiagnosticsSnapshot: Diagnostic[] = [];

  constructor(source: string, stdinInput = '') {
    this.sourceLines = source.split(/\r?\n/);
    this.stdin = new StdinStream(stdinInput);
  }

  run(stmts: PyStmt[]): VisualizerTraceResult {
    const globalFrame: PyFrame = {
      id: `pyframe_${this.nextFrameSeq++}`,
      name: 'Global frame',
      vars: new Map(),
    };
    this.stackFrames.push(globalFrame);

    this.recordSnapshot(
      stmts[0]?.line ?? 1,
      'Global frame initialized. Step forward to trace Python execution.',
      [],
      false,
      undefined,
      false
    );

    try {
      for (const s of stmts) {
        this.execStmt(s);
      }
      const lastLine = stmts[stmts.length - 1]?.line ?? 1;
      this.recordSnapshot(lastLine, 'Python program finished cleanly.', [], false, undefined, true);
    } catch (err) {
      if (err instanceof NeedsInputSignal) {
        this.recordSnapshot(
          err.line,
          `Paused at Line ${err.line}: waiting for stdin (${err.promptLabel}).`,
          [],
          false,
          undefined,
          false,
          {
            line: err.line,
            promptLabel: err.promptLabel,
            expectedType: err.expectedType,
          }
        );
        return { frames: this.frames };
      }
      if (err instanceof PyRuntimeError) {
        const diag: Diagnostic = {
          id: `pydiag_${this.diagnostics.length + 1}`,
          line: err.line,
          code: 'RUNTIME_ERROR',
          severity: 'fatal',
          title: 'Python Runtime Error',
          message: err.message,
        };
        this.diagnostics.push(diag);
        this.recordSnapshot(err.line, `RUNTIME ERROR: ${err.message}`, [diag], true, err.message, false);
      } else {
        throw err;
      }
    }

    return { frames: this.frames };
  }

  private currentFrame(): PyFrame {
    return this.stackFrames[this.stackFrames.length - 1];
  }

  private clearUpdateFlags() {
    for (const f of this.stackFrames) {
      for (const v of f.vars.values()) v.justUpdated = false;
    }
    for (const obj of this.heapObjects.values()) {
      obj.justUpdated = false;
    }
  }

  private lookupVar(name: string): { id: string; value: PyVal; justUpdated?: boolean } | undefined {
    const cur = this.currentFrame();
    if (cur.vars.has(name)) return cur.vars.get(name);
    const glob = this.stackFrames[0];
    if (glob !== cur && glob.vars.has(name)) return glob.vars.get(name);
    return undefined;
  }

  private setVar(name: string, val: PyVal) {
    const cur = this.currentFrame();
    const existing = cur.vars.get(name);
    if (existing) {
      existing.value = val;
      existing.justUpdated = true;
    } else {
      cur.vars.set(name, { id: `pyvar_${this.nextVarSeq++}`, value: val, justUpdated: true });
    }
  }

  private allocList(items: PyVal[], kind: 'list' | 'tuple' = 'list'): string {
    const seq = this.nextObjSeq++;
    const id = `pyobj_${seq}`;
    this.heapObjects.set(id, {
      id,
      label: `id: 0x${(0x1000 + seq * 16).toString(16)}`,
      kind,
      listItems: items,
      justUpdated: true,
    });
    return id;
  }

  private allocDict(entries: { key: string; value: PyVal }[]): string {
    const seq = this.nextObjSeq++;
    const id = `pyobj_${seq}`;
    this.heapObjects.set(id, {
      id,
      label: `id: 0x${(0x1000 + seq * 16).toString(16)}`,
      kind: 'dict',
      dictEntries: entries,
      justUpdated: true,
    });
    return id;
  }

  private markHeapUpdated(obj: PyHeapObj) {
    obj.justUpdated = true;
    obj.cachedEntries = undefined;
  }

  private formatPyVal(val: PyVal): string {
    switch (val.kind) {
      case 'int':
      case 'float':
        return String(val.value);
      case 'str':
        return `'${val.value}'`;
      case 'bool':
        return val.value ? 'True' : 'False';
      case 'none':
        return 'None';
      case 'ref': {
        const obj = this.heapObjects.get(val.objectId);
        return obj ? `<${obj.kind} ${obj.label}>` : '<object>';
      }
    }
  }

  private formatForPrint(val: PyVal): string {
    switch (val.kind) {
      case 'int':
      case 'float':
        return String(val.value);
      case 'str':
        return val.value;
      case 'bool':
        return val.value ? 'True' : 'False';
      case 'none':
        return 'None';
      case 'ref': {
        const obj = this.heapObjects.get(val.objectId);
        if (!obj) return '<object>';
        if (obj.kind === 'list') {
          return `[${(obj.listItems ?? []).map((x) => this.formatPyVal(x)).join(', ')}]`;
        }
        if (obj.kind === 'tuple') {
          return `(${(obj.listItems ?? []).map((x) => this.formatPyVal(x)).join(', ')}${(obj.listItems?.length ?? 0) === 1 ? ',' : ''})`;
        }
        return `{${(obj.dictEntries ?? []).map((e) => `'${e.key}': ${this.formatPyVal(e.value)}`).join(', ')}}`;
      }
    }
  }

  private isTruthy(val: PyVal): boolean {
    switch (val.kind) {
      case 'bool':
        return val.value;
      case 'int':
      case 'float':
        return val.value !== 0;
      case 'str':
        return val.value.length > 0;
      case 'none':
        return false;
      case 'ref': {
        const obj = this.heapObjects.get(val.objectId);
        if (!obj) return false;
        return obj.kind === 'list' || obj.kind === 'tuple'
          ? (obj.listItems?.length ?? 0) > 0
          : (obj.dictEntries?.length ?? 0) > 0;
      }
    }
  }

  private guardStep(line: number) {
    this.stepCount++;
    if (this.stepCount > MAX_STEPS) {
      throw new PyRuntimeError(`Execution stopped after ${MAX_STEPS} steps (possible infinite loop).`, line);
    }
  }

  private execStmt(stmt: PyStmt): void {
    this.guardStep(stmt.line);

    switch (stmt.kind) {
      case 'pass':
        return;

      case 'def': {
        this.clearUpdateFlags();
        this.functions.set(stmt.name, {
          name: stmt.name,
          params: stmt.params,
          body: stmt.body,
          line: stmt.line,
        });
        this.recordSnapshot(
          stmt.line,
          `Defined function '${stmt.name}(${stmt.params.join(', ')})'.`,
          [],
          false,
          undefined,
          false
        );
        return;
      }

      case 'return': {
        this.clearUpdateFlags();
        const val = stmt.value ? this.evalExpr(stmt.value) : ({ kind: 'none' } as PyVal);
        throw new PyReturnSignal(val, stmt.line);
      }

      case 'if': {
        this.clearUpdateFlags();
        for (const br of stmt.branches) {
          const cond = this.evalExpr(br.cond);
          if (this.isTruthy(cond)) {
            this.recordSnapshot(br.cond.line, 'Condition evaluated to True — entering branch.', [], false, undefined, false);
            for (const s of br.body) this.execStmt(s);
            return;
          }
        }
        if (stmt.elseBody) {
          this.recordSnapshot(stmt.line, 'Entering else branch.', [], false, undefined, false);
          for (const s of stmt.elseBody) this.execStmt(s);
        }
        return;
      }

      case 'while': {
        while (true) {
          this.guardStep(stmt.line);
          this.clearUpdateFlags();
          const cond = this.evalExpr(stmt.cond);
          const ok = this.isTruthy(cond);
          this.recordSnapshot(stmt.line, `While condition -> ${ok ? 'True' : 'False'}.`, [], false, undefined, false);
          if (!ok) break;
          for (const s of stmt.body) this.execStmt(s);
        }
        return;
      }

      case 'for': {
        const iterVal = this.evalExpr(stmt.iter);
        let items: PyVal[] = [];
        if (iterVal.kind === 'ref') {
          const obj = this.heapObjects.get(iterVal.objectId);
          if (obj?.kind === 'list' || obj?.kind === 'tuple') items = [...(obj.listItems ?? [])];
          else if (obj?.kind === 'dict') {
            items = (obj.dictEntries ?? []).map((e) => ({ kind: 'str', value: e.key }));
          }
        } else if (iterVal.kind === 'str') {
          items = iterVal.value.split('').map((c) => ({ kind: 'str', value: c }));
        }
        for (const item of items) {
          this.guardStep(stmt.line);
          this.clearUpdateFlags();
          this.setVar(stmt.varName, item);
          this.recordSnapshot(
            stmt.line,
            `Loop iteration: ${stmt.varName} = ${this.formatPyVal(item)}.`,
            [],
            false,
            undefined,
            false
          );
          for (const s of stmt.body) this.execStmt(s);
        }
        return;
      }

      case 'assign': {
        this.clearUpdateFlags();
        let rhs = this.evalExpr(stmt.value);
        if (stmt.target.kind === 'tuple' && stmt.op === '=') {
          let unpacked: PyVal[] = [];
          if (rhs.kind === 'str') {
            unpacked = rhs.value.split('').map((c) => ({ kind: 'str', value: c }));
          } else if (rhs.kind === 'ref') {
            const obj = this.heapObjects.get(rhs.objectId);
            if (obj && (obj.kind === 'list' || obj.kind === 'tuple')) {
              unpacked = obj.listItems ?? [];
            } else {
              throw new PyRuntimeError('TypeError: cannot unpack non-iterable object', stmt.line);
            }
          } else {
            throw new PyRuntimeError('TypeError: cannot unpack non-iterable value', stmt.line);
          }

          if (unpacked.length !== stmt.target.items.length) {
            throw new PyRuntimeError(
              `ValueError: expected ${stmt.target.items.length} values to unpack (got ${unpacked.length})`,
              stmt.line
            );
          }

          const boundMsgs: string[] = [];
          for (let k = 0; k < stmt.target.items.length; k++) {
            const targetItem = stmt.target.items[k];
            const itemVal = unpacked[k];
            if (targetItem.kind !== 'ident') {
              throw new PyRuntimeError('SyntaxError: invalid unpacking target', stmt.line);
            }
            this.setVar(targetItem.name, itemVal);
            boundMsgs.push(`${targetItem.name} = ${this.formatPyVal(itemVal)}`);
          }
          this.recordSnapshot(stmt.line, `Unpacked ${boundMsgs.join(', ')}.`, [], false, undefined, false);
          return;
        }
        if (stmt.target.kind === 'ident') {
          const prevBinding = this.lookupVar(stmt.target.name);
          if (stmt.op !== '=') {
            if (!prevBinding) throw new PyRuntimeError(`NameError: name '${stmt.target.name}' is not defined`, stmt.line);
            rhs = this.applyBinaryOp(stmt.op.slice(0, -1), prevBinding.value, rhs, stmt.line);
          }
          this.setVar(stmt.target.name, rhs);

          let assignMsg: string;
          if (rhs.kind === 'ref') {
            const obj = this.heapObjects.get(rhs.objectId);
            const isMutableContainer = obj?.kind === 'list' || obj?.kind === 'dict';
            let aliasCount = 0;
            for (const f of this.stackFrames) {
              for (const v of f.vars.values()) {
                if (v.value.kind === 'ref' && v.value.objectId === rhs.objectId) aliasCount++;
              }
            }
            if (aliasCount > 1) {
              assignMsg = `Aliased '${stmt.target.name}' to shared ${isMutableContainer ? 'mutable' : 'immutable'} ${obj?.kind} ${obj?.label} (${aliasCount} references).`;
            } else {
              assignMsg = `Bound '${stmt.target.name}' to ${isMutableContainer ? 'mutable' : 'immutable'} heap ${obj?.kind} (${obj?.label}).`;
            }
          } else {
            const action = prevBinding ? 'Rebound' : 'Bound';
            assignMsg = `${action} '${stmt.target.name}' = ${this.formatPyVal(rhs)} (immutable ${rhs.kind}).`;
          }

          this.recordSnapshot(stmt.line, assignMsg, [], false, undefined, false);
          return;
        }

        if (stmt.target.kind === 'index') {
          const targetObjVal = this.evalExpr(stmt.target.target);
          const idxVal = this.evalExpr(stmt.target.index);
          if (targetObjVal.kind !== 'ref') {
            throw new PyRuntimeError('TypeError: object does not support item assignment', stmt.line);
          }
          const obj = this.heapObjects.get(targetObjVal.objectId);
          if (!obj) throw new PyRuntimeError('Invalid object reference', stmt.line);
          if (obj.kind === 'tuple') {
            throw new PyRuntimeError("TypeError: 'tuple' object does not support item assignment (tuples are immutable)", stmt.line);
          }
          if (obj.kind === 'list') {
            let idx = idxVal.kind === 'int' ? idxVal.value : 0;
            if (idx < 0) idx += obj.listItems!.length;
            if (idx < 0 || idx >= obj.listItems!.length) {
              throw new PyRuntimeError('IndexError: list assignment index out of range', stmt.line);
            }
            if (stmt.op !== '=') {
              rhs = this.applyBinaryOp(stmt.op.slice(0, -1), obj.listItems![idx], rhs, stmt.line);
            }
            obj.listItems![idx] = rhs;
            this.markHeapUpdated(obj);
            this.recordSnapshot(stmt.line, `Updated ${obj.label}[${idx}] = ${this.formatPyVal(rhs)}.`, [], false, undefined, false);
            return;
          }
          if (obj.kind === 'dict') {
            const key = this.formatForPrint(idxVal);
            const existing = obj.dictEntries!.find((e) => e.key === key);
            if (stmt.op !== '=' && existing) {
              rhs = this.applyBinaryOp(stmt.op.slice(0, -1), existing.value, rhs, stmt.line);
            }
            if (existing) existing.value = rhs;
            else obj.dictEntries!.push({ key, value: rhs });
            this.markHeapUpdated(obj);
            this.recordSnapshot(stmt.line, `Set ${obj.label}['${key}'] = ${this.formatPyVal(rhs)}.`, [], false, undefined, false);
            return;
          }
        }

        throw new PyRuntimeError('SyntaxError: cannot assign to expression', stmt.line);
      }

      case 'expr': {
        this.clearUpdateFlags();
        const res = this.evalExpr(stmt.expr);
        const txt = (this.sourceLines[stmt.line - 1] ?? '').trim();
        let exp = `Executed ${txt} -> ${this.formatPyVal(res)}.`;
        if (txt.startsWith('print(')) {
          exp = 'Printed output to stdout.';
        } else if (stmt.expr.kind === 'call' && stmt.expr.callee.kind === 'attr') {
          const m = stmt.expr.callee.name;
          if (m === 'append' || m === 'pop' || m === 'clear') {
            exp = `Mutated object in-place via .${m}() (affects all aliases sharing this heap object).`;
          }
        }
        this.recordSnapshot(
          stmt.line,
          exp,
          [],
          false,
          undefined,
          false
        );
        return;
      }
    }
  }

  private evalExpr(expr: PyExpr): PyVal {
    switch (expr.kind) {
      case 'lit':
        if (expr.valType === 'int' || expr.valType === 'float') return { kind: expr.valType, value: Number(expr.value) };
        if (expr.valType === 'str') return { kind: 'str', value: String(expr.value) };
        if (expr.valType === 'bool') return { kind: 'bool', value: Boolean(expr.value) };
        return { kind: 'none' };

      case 'fstring': {
        const rendered = expr.template.replace(/\{([^}]+)\}/g, (_, inner: string) => {
          const v = this.lookupVar(inner.trim());
          return v ? this.formatForPrint(v.value) : `{${inner}}`;
        });
        return { kind: 'str', value: rendered };
      }

      case 'ident': {
        const v = this.lookupVar(expr.name);
        if (!v) throw new PyRuntimeError(`NameError: name '${expr.name}' is not defined`, expr.line);
        return v.value;
      }

      case 'list': {
        const items = expr.items.map((it) => this.evalExpr(it));
        return { kind: 'ref', objectId: this.allocList(items, 'list') };
      }

      case 'tuple': {
        const items = expr.items.map((it) => this.evalExpr(it));
        return { kind: 'ref', objectId: this.allocList(items, 'tuple') };
      }

      case 'dict': {
        const entries = expr.entries.map((en) => ({
          key: this.formatForPrint(this.evalExpr(en.key)),
          value: this.evalExpr(en.value),
        }));
        return { kind: 'ref', objectId: this.allocDict(entries) };
      }

      case 'unary': {
        const v = this.evalExpr(expr.operand);
        if (expr.op === 'not') return { kind: 'bool', value: !this.isTruthy(v) };
        if (expr.op === '-' && (v.kind === 'int' || v.kind === 'float')) return { kind: v.kind, value: -v.value };
        return v;
      }

      case 'binary': {
        if (expr.op === 'and') {
          const l = this.evalExpr(expr.left);
          return this.isTruthy(l) ? this.evalExpr(expr.right) : l;
        }
        if (expr.op === 'or') {
          const l = this.evalExpr(expr.left);
          return this.isTruthy(l) ? l : this.evalExpr(expr.right);
        }
        const l = this.evalExpr(expr.left);
        const r = this.evalExpr(expr.right);
        return this.applyBinaryOp(expr.op, l, r, expr.line);
      }

      case 'index': {
        const target = this.evalExpr(expr.target);
        const idxVal = this.evalExpr(expr.index);
        if (target.kind === 'str' && idxVal.kind === 'int') {
          let i = idxVal.value;
          if (i < 0) i += target.value.length;
          if (i < 0 || i >= target.value.length) throw new PyRuntimeError('IndexError: string index out of range', expr.line);
          return { kind: 'str', value: target.value[i] };
        }
        if (target.kind === 'ref') {
          const obj = this.heapObjects.get(target.objectId);
          if ((obj?.kind === 'list' || obj?.kind === 'tuple') && idxVal.kind === 'int') {
            let i = idxVal.value;
            if (i < 0) i += obj.listItems!.length;
            if (i < 0 || i >= obj.listItems!.length) throw new PyRuntimeError(`IndexError: ${obj.kind} index out of range`, expr.line);
            return obj.listItems![i];
          }
          if (obj?.kind === 'dict') {
            const key = this.formatForPrint(idxVal);
            const found = obj.dictEntries!.find((e) => e.key === key);
            if (!found) throw new PyRuntimeError(`KeyError: '${key}'`, expr.line);
            return found.value;
          }
        }
        throw new PyRuntimeError('TypeError: object is not subscriptable', expr.line);
      }

      case 'attr': {
        // Handled when called as method
        throw new PyRuntimeError(`Unsupported attribute access '.${expr.name}'`, expr.line);
      }

      case 'call': {
        // Method call: obj.method(args)
        if (expr.callee.kind === 'attr') {
          const targetVal = this.evalExpr(expr.callee.target);
          const method = expr.callee.name;
          const args = expr.args.map((a) => this.evalExpr(a));

          if (targetVal.kind === 'str') {
            if (method === 'split') {
              const sep = args[0]?.kind === 'str' ? args[0].value : null;
              let parts: string[];
              if (sep === null) {
                const trimmed = targetVal.value.trim();
                parts = trimmed ? trimmed.split(/\s+/) : [];
              } else {
                parts = sep === '' ? targetVal.value.split('') : targetVal.value.split(sep);
              }
              return {
                kind: 'ref',
                objectId: this.allocList(parts.map((p) => ({ kind: 'str', value: p }))),
              };
            }
            if (method === 'strip') {
              return { kind: 'str', value: targetVal.value.trim() };
            }
            if (method === 'lower') {
              return { kind: 'str', value: targetVal.value.toLowerCase() };
            }
            if (method === 'upper') {
              return { kind: 'str', value: targetVal.value.toUpperCase() };
            }
          }

          if (targetVal.kind === 'ref') {
            const obj = this.heapObjects.get(targetVal.objectId);
            if (obj?.kind === 'list') {
              if (method === 'append') {
                obj.listItems!.push(args[0] ?? { kind: 'none' });
                this.markHeapUpdated(obj);
                return { kind: 'none' };
              }
              if (method === 'pop') {
                if (obj.listItems!.length === 0) throw new PyRuntimeError('IndexError: pop from empty list', expr.line);
                this.markHeapUpdated(obj);
                return obj.listItems!.pop()!;
              }
              if (method === 'copy') {
                return { kind: 'ref', objectId: this.allocList([...obj.listItems!]) };
              }
              if (method === 'clear') {
                obj.listItems!.length = 0;
                this.markHeapUpdated(obj);
                return { kind: 'none' };
              }
            }
            if (obj?.kind === 'dict') {
              if (method === 'get') {
                const key = this.formatForPrint(args[0]);
                const found = obj.dictEntries!.find((e) => e.key === key);
                return found ? found.value : args[1] ?? { kind: 'none' };
              }
              if (method === 'copy') {
                return { kind: 'ref', objectId: this.allocDict(obj.dictEntries!.map((e) => ({ ...e }))) };
              }
              if (method === 'clear') {
                obj.dictEntries!.length = 0;
                this.markHeapUpdated(obj);
                return { kind: 'none' };
              }
              if (method === 'keys') {
                return {
                  kind: 'ref',
                  objectId: this.allocList(obj.dictEntries!.map((e) => ({ kind: 'str', value: e.key }))),
                };
              }
            }
          }
          throw new PyRuntimeError(`AttributeError: object has no method '${method}'`, expr.line);
        }

        if (expr.callee.kind !== 'ident') {
          throw new PyRuntimeError('Object is not callable', expr.line);
        }
        const fnName = expr.callee.name;

        if (fnName === 'map') {
          if (expr.args.length < 2 || expr.args[0].kind !== 'ident') {
            throw new PyRuntimeError('map() requires (fn, iterable)', expr.line);
          }
          const mapperName = expr.args[0].name;
          const iterVal = this.evalExpr(expr.args[1]);
          let srcItems: PyVal[] = [];
          if (iterVal.kind === 'str') {
            srcItems = iterVal.value.split('').map((c) => ({ kind: 'str', value: c }));
          } else if (iterVal.kind === 'ref') {
            const obj = this.heapObjects.get(iterVal.objectId);
            if (obj && (obj.kind === 'list' || obj.kind === 'tuple')) {
              srcItems = obj.listItems ?? [];
            } else {
              throw new PyRuntimeError('TypeError: map() target is not iterable', expr.line);
            }
          } else {
            throw new PyRuntimeError('TypeError: map() target is not iterable', expr.line);
          }

          const mapped = srcItems.map((item) => this.convertSingleArg(mapperName, item, expr.line));
          return { kind: 'ref', objectId: this.allocList(mapped) };
        }

        const args = expr.args.map((a) => this.evalExpr(a));

        if (fnName === 'input') {
          const promptArg = args[0] ? this.formatForPrint(args[0]) : '';
          if (promptArg) {
            this.stdoutBuffer.append(promptArg);
          }
          const line = this.stdin.readLine();
          if (line === null) {
            throw new NeedsInputSignal(expr.line, promptArg || 'input()', 'line');
          }
          return { kind: 'str', value: line };
        }

        if (fnName === 'print') {
          const lineOut = args.map((a) => this.formatForPrint(a)).join(' ') + '\n';
          this.stdoutBuffer.append(lineOut);
          return { kind: 'none' };
        }
        if (fnName === 'len') {
          const a = args[0];
          if (a?.kind === 'str') return { kind: 'int', value: a.value.length };
          if (a?.kind === 'ref') {
            const obj = this.heapObjects.get(a.objectId);
            if (obj?.kind === 'list' || obj?.kind === 'tuple') return { kind: 'int', value: obj.listItems!.length };
            if (obj?.kind === 'dict') return { kind: 'int', value: obj.dictEntries!.length };
          }
          throw new PyRuntimeError('TypeError: object has no len()', expr.line);
        }
        if (fnName === 'range') {
          let start = 0;
          let stop = 0;
          let step = 1;
          if (args.length === 1) stop = args[0].kind === 'int' ? args[0].value : 0;
          else if (args.length >= 2) {
            start = args[0].kind === 'int' ? args[0].value : 0;
            stop = args[1].kind === 'int' ? args[1].value : 0;
            if (args[2]?.kind === 'int') step = args[2].value || 1;
          }
          const items: PyVal[] = [];
          for (let k = start; step > 0 ? k < stop : k > stop; k += step) {
            items.push({ kind: 'int', value: k });
            if (items.length > 100) break;
          }
          return { kind: 'ref', objectId: this.allocList(items) };
        }
        if (fnName === 'list') {
          const a = args[0];
          if (!a) return { kind: 'ref', objectId: this.allocList([]) };
          if (a.kind === 'str') {
            return {
              kind: 'ref',
              objectId: this.allocList(a.value.split('').map((c) => ({ kind: 'str', value: c }))),
            };
          }
          if (a.kind === 'ref') {
            const obj = this.heapObjects.get(a.objectId);
            if (obj?.kind === 'list' || obj?.kind === 'tuple') {
              return { kind: 'ref', objectId: this.allocList([...obj.listItems!]) };
            }
          }
          return { kind: 'ref', objectId: this.allocList([]) };
        }
        if (fnName === 'str') return { kind: 'str', value: args[0] ? this.formatForPrint(args[0]) : '' };
        if (fnName === 'int' || fnName === 'float' || fnName === 'bool' || fnName === 'abs') {
          return this.convertSingleArg(fnName, args[0] ?? { kind: 'none' }, expr.line);
        }

        const fn = this.functions.get(fnName);
        if (!fn) throw new PyRuntimeError(`NameError: name '${fnName}' is not defined`, expr.line);

        const newFrame: PyFrame = {
          id: `pyframe_${this.nextFrameSeq++}`,
          name: `${fn.name}(${args.map((a) => this.formatPyVal(a)).join(', ')})`,
          vars: new Map(),
        };
        for (let i = 0; i < fn.params.length; i++) {
          const pName = fn.params[i];
          newFrame.vars.set(pName, {
            id: `pyvar_${this.nextVarSeq++}`,
            value: args[i] ?? { kind: 'none' },
            justUpdated: true,
          });
        }
        this.stackFrames.push(newFrame);
        this.recordSnapshot(fn.line, `Called ${fn.name}() — pushed new stack frame.`, [], false, undefined, false);

        let retVal: PyVal = { kind: 'none' };
        try {
          for (const s of fn.body) this.execStmt(s);
        } catch (sig) {
          if (sig instanceof PyReturnSignal) {
            retVal = sig.value;
          } else {
            throw sig;
          }
        }
        this.stackFrames.pop();
        this.recordSnapshot(
          expr.line,
          `Returned ${this.formatPyVal(retVal)} from ${fn.name}() — popped frame.`,
          [],
          false,
          undefined,
          false
        );
        return retVal;
      }
    }
  }

  private applyBinaryOp(op: string, l: PyVal, r: PyVal, line: number): PyVal {
    if (op === 'is') {
      if (l.kind === 'ref' && r.kind === 'ref') return { kind: 'bool', value: l.objectId === r.objectId };
      return { kind: 'bool', value: l.kind === r.kind && (l as { value?: unknown }).value === (r as { value?: unknown }).value };
    }
    if (op === 'is not') {
      const same = this.applyBinaryOp('is', l, r, line) as { value: boolean };
      return { kind: 'bool', value: !same.value };
    }
    if (op === '==' || op === '!=') {
      let eq = false;
      if (l.kind === 'ref' && r.kind === 'ref') eq = l.objectId === r.objectId;
      else if (l.kind === 'none' && r.kind === 'none') eq = true;
      else if ((l.kind === 'int' || l.kind === 'float') && (r.kind === 'int' || r.kind === 'float')) eq = l.value === r.value;
      else if (l.kind === r.kind) eq = (l as { value?: unknown }).value === (r as { value?: unknown }).value;
      return { kind: 'bool', value: op === '==' ? eq : !eq };
    }
    if (op === 'in') {
      if (r.kind === 'ref') {
        const obj = this.heapObjects.get(r.objectId);
        if (obj?.kind === 'dict') {
          const key = this.formatForPrint(l);
          return { kind: 'bool', value: obj.dictEntries!.some((e) => e.key === key) };
        }
        if (obj?.kind === 'list' || obj?.kind === 'tuple') {
          return {
            kind: 'bool',
            value: obj.listItems!.some((it) => (this.applyBinaryOp('==', l, it, line) as { value: boolean }).value),
          };
        }
      }
      return { kind: 'bool', value: false };
    }
    if (op === '+' && l.kind === 'str' && r.kind === 'str') {
      return { kind: 'str', value: l.value + r.value };
    }
    if ((l.kind === 'int' || l.kind === 'float') && (r.kind === 'int' || r.kind === 'float')) {
      const a = l.value;
      const b = r.value;
      const isFloat = l.kind === 'float' || r.kind === 'float';
      switch (op) {
        case '+': return { kind: isFloat ? 'float' : 'int', value: a + b };
        case '-': return { kind: isFloat ? 'float' : 'int', value: a - b };
        case '*': return { kind: isFloat ? 'float' : 'int', value: a * b };
        case '/':
          if (b === 0) throw new PyRuntimeError('ZeroDivisionError: division by zero', line);
          return { kind: 'float', value: a / b };
        case '//':
          if (b === 0) throw new PyRuntimeError('ZeroDivisionError: integer division by zero', line);
          return { kind: isFloat ? 'float' : 'int', value: Math.floor(a / b) };
        case '%':
          return { kind: 'int', value: a % b };
        case '**':
          return { kind: isFloat ? 'float' : 'int', value: Math.pow(a, b) };
        case '<': return { kind: 'bool', value: a < b };
        case '>': return { kind: 'bool', value: a > b };
        case '<=': return { kind: 'bool', value: a <= b };
        case '>=': return { kind: 'bool', value: a >= b };
      }
    }
    throw new PyRuntimeError(`Unsupported operand types for '${op}'`, line);
  }

  private recordSnapshot(
    line: number,
    explanation: string,
    newDiagnostics: Diagnostic[],
    halted: boolean,
    haltReason: string | undefined,
    programFinished: boolean,
    waitingForInput?: { line: number; promptLabel: string; expectedType: string }
  ) {
    const arrows: PointerArrow[] = [];
    const refCounts = new Map<string, number>();

    for (const f of this.stackFrames) {
      for (const v of f.vars.values()) {
        if (v.value.kind === 'ref') {
          refCounts.set(v.value.objectId, (refCounts.get(v.value.objectId) ?? 0) + 1);
        }
      }
    }
    // Propagate nested container references transitively until fixed point
    const visitedParents = new Set<string>();
    let propagated = true;
    while (propagated) {
      propagated = false;
      for (const obj of this.heapObjects.values()) {
        if (visitedParents.has(obj.id) || (refCounts.get(obj.id) ?? 0) === 0) continue;
        visitedParents.add(obj.id);
        propagated = true;
        const refs =
          obj.kind === 'list' || obj.kind === 'tuple'
            ? obj.listItems ?? []
            : (obj.dictEntries ?? []).map((e) => e.value);
        for (const item of refs) {
          if (item.kind === 'ref') {
            refCounts.set(item.objectId, (refCounts.get(item.objectId) ?? 0) + 1);
          }
        }
      }
    }

    const globalFrame = this.stackFrames[0];
    const stackFrames: StackFrameSnapshot[] = this.stackFrames.map((f) => {
      const variables: StackVariable[] = [];
      for (const [name, v] of f.vars.entries()) {
        const isRef = v.value.kind === 'ref';
        const targetId = v.value.kind === 'ref' ? v.value.objectId : null;
        if (isRef && targetId) {
          arrows.push({
            id: `pyarr_${v.id}`,
            fromVarId: v.id,
            fromVarName: name,
            fromAddress: name,
            toAddress: this.heapObjects.get(targetId)?.label ?? targetId,
            toTargetId: targetId,
            kind: 'object',
          });
        }
        variables.push({
          id: v.id,
          name,
          type: isRef ? this.heapObjects.get(targetId!)?.kind ?? 'object' : v.value.kind,
          address: isRef
            ? this.heapObjects.get(targetId!)?.label ?? 'ref'
            : f === globalFrame
              ? 'global frame'
              : 'local frame',
          value: isRef ? 'ref →' : this.formatPyVal(v.value),
          rawValue: v.value.kind === 'none' ? null : v.value.kind === 'ref' ? v.value.objectId : v.value.value,
          initialized: true,
          isPointer: isRef,
          isReference: false,
          pointerTargetStatus: isRef ? 'heap' : 'none',
          targetObjectId: targetId ?? undefined,
          frameId: f.id,
          scopeDepth: 0,
          justUpdated: v.justUpdated,
        });
      }
      return { id: f.id, name: f.name, variables };
    });

    const heapObjects: HeapObjectSnapshot[] = [];
    for (const obj of this.heapObjects.values()) {
      const rc = refCounts.get(obj.id) ?? 0;
      if (rc === 0) continue; // Garbage-collected / unreferenced objects hidden
      if (obj.kind === 'list' || obj.kind === 'tuple') {
        let entries = obj.cachedEntries;
        if (!entries) {
          entries = obj.listItems!.map((item, idx) => ({
            key: `[${idx}]`,
            value: this.formatPyVal(item),
            isRef: item.kind === 'ref',
            targetObjectId: item.kind === 'ref' ? item.objectId : undefined,
          }));
          Object.freeze(entries);
          obj.cachedEntries = entries;
        }
        const typeName = `${obj.kind} (${obj.listItems!.length})`;
        const cached = obj.cachedSnapshot;
        if (
          cached &&
          cached.entries === entries &&
          cached.refCount === rc &&
          cached.justUpdated === obj.justUpdated &&
          cached.typeName === typeName
        ) {
          heapObjects.push(cached);
        } else {
          const snap: HeapObjectSnapshot = {
            id: obj.id,
            label: obj.label,
            typeName,
            kind: obj.kind,
            isMutable: obj.kind === 'list',
            refCount: rc,
            justUpdated: obj.justUpdated,
            entries,
          };
          Object.freeze(snap);
          obj.cachedSnapshot = snap;
          heapObjects.push(snap);
        }
      } else {
        let entries = obj.cachedEntries;
        if (!entries) {
          entries = obj.dictEntries!.map((e) => ({
            key: `'${e.key}'`,
            value: this.formatPyVal(e.value),
            isRef: e.value.kind === 'ref',
            targetObjectId: e.value.kind === 'ref' ? e.value.objectId : undefined,
          }));
          Object.freeze(entries);
          obj.cachedEntries = entries;
        }
        const typeName = `dict (${obj.dictEntries!.length})`;
        const cached = obj.cachedSnapshot;
        if (
          cached &&
          cached.entries === entries &&
          cached.refCount === rc &&
          cached.justUpdated === obj.justUpdated &&
          cached.typeName === typeName
        ) {
          heapObjects.push(cached);
        } else {
          const snap: HeapObjectSnapshot = {
            id: obj.id,
            label: obj.label,
            typeName,
            kind: 'dict',
            isMutable: true,
            refCount: rc,
            justUpdated: obj.justUpdated,
            entries,
          };
          Object.freeze(snap);
          obj.cachedSnapshot = snap;
          heapObjects.push(snap);
        }
      }
    }

    const stdoutSnap = this.stdoutBuffer.getSnapshot();
    if (this.diagnostics.length !== this.cachedDiagnosticsLen) {
      this.cachedDiagnosticsSnapshot = Object.freeze([...this.diagnostics]) as Diagnostic[];
      this.cachedDiagnosticsLen = this.diagnostics.length;
    }
    this.frames.push({
      language: 'python',
      mode: 'object-graph',
      stepIndex: this.frames.length,
      line,
      statementText: (this.sourceLines[line - 1] ?? '').trim(),
      explanation,
      stackFrames,
      heapBlocks: [],
      heapObjects,
      arrows,
      stdout: stdoutSnap.stdout,
      stdoutText: stdoutSnap.stdoutText,
      diagnostics: this.cachedDiagnosticsSnapshot,
      newDiagnostics,
      halted,
      haltReason,
      programFinished,
      ...(waitingForInput ? { waitingForInput } : {}),
    });
  }

  private convertSingleArg(fnName: string, val: PyVal, line: number): PyVal {
    if (fnName === 'str') {
      return { kind: 'str', value: this.formatForPrint(val) };
    }
    if (fnName === 'bool') {
      return { kind: 'bool', value: this.isTruthy(val) };
    }
    if (fnName === 'int') {
      if (val.kind === 'str') {
        const parsed = Number.parseInt(val.value.trim(), 10);
        if (!Number.isFinite(parsed)) {
          throw new PyRuntimeError(`ValueError: invalid literal for int(): '${val.value}'`, line);
        }
        return { kind: 'int', value: parsed };
      }
      if (val.kind === 'bool') return { kind: 'int', value: val.value ? 1 : 0 };
      if (val.kind === 'int' || val.kind === 'float') return { kind: 'int', value: Math.trunc(val.value) };
      throw new PyRuntimeError('TypeError: int() argument cannot be converted', line);
    }
    if (fnName === 'float') {
      if (val.kind === 'str') {
        const parsed = Number.parseFloat(val.value.trim());
        if (!Number.isFinite(parsed)) {
          throw new PyRuntimeError(`ValueError: could not convert string to float: '${val.value}'`, line);
        }
        return { kind: 'float', value: parsed };
      }
      if (val.kind === 'bool') return { kind: 'float', value: val.value ? 1 : 0 };
      if (val.kind === 'int' || val.kind === 'float') return { kind: 'float', value: val.value };
      throw new PyRuntimeError('TypeError: float() argument cannot be converted', line);
    }
    if (fnName === 'abs') {
      const n = val.kind === 'int' || val.kind === 'float' ? val.value : Number((val as { value?: number }).value ?? 0);
      return { kind: val.kind === 'float' ? 'float' : 'int', value: Math.abs(n) };
    }
    const fn = this.functions.get(fnName);
    if (!fn) throw new PyRuntimeError(`NameError: name '${fnName}' is not defined`, line);
    return this.invokeUserFunction(fn, [val], line);
  }

  private invokeUserFunction(fn: PyFunction, args: PyVal[], callLine: number): PyVal {
    const newFrame: PyFrame = {
      id: `pyframe_${this.nextFrameSeq++}`,
      name: `${fn.name}(${args.map((a) => this.formatPyVal(a)).join(', ')})`,
      vars: new Map(),
    };
    for (let i = 0; i < fn.params.length; i++) {
      newFrame.vars.set(fn.params[i], {
        id: `pyvar_${this.nextVarSeq++}`,
        value: args[i] ?? { kind: 'none' },
        justUpdated: true,
      });
    }
    this.stackFrames.push(newFrame);
    this.recordSnapshot(fn.line, `Called ${fn.name}() — pushed new stack frame.`, [], false, undefined, false);
    let retVal: PyVal = { kind: 'none' };
    try {
      for (const s of fn.body) this.execStmt(s);
    } catch (sig) {
      if (sig instanceof PyReturnSignal) {
        retVal = sig.value;
      } else {
        throw sig;
      }
    }
    this.stackFrames.pop();
    this.recordSnapshot(
      callLine,
      `Returned ${this.formatPyVal(retVal)} from ${fn.name}() — popped frame.`,
      [],
      false,
      undefined,
      false
    );
    return retVal;
  }
}

export function tracePythonVisualizer(source: string, stdin = ''): VisualizerTraceResult {
  try {
    const tokens = tokenizePython(source);
    const ast = new PyParser(tokens).parseProgram();
    const tracer = new PythonTracer(source, stdin);
    return tracer.run(ast);
  } catch (err) {
    const line = err instanceof PySyntaxError || err instanceof PyRuntimeError ? err.line : 1;
    const message = err instanceof Error ? err.message : String(err);
    const diag: Diagnostic = {
      id: 'py_parse_err',
      line,
      code: 'SYNTAX_ERROR',
      severity: 'fatal',
      title: 'Python Syntax Error',
      message: `Line ${line} — ${message}`,
    };
    return {
      parseError: diag,
      frames: [
        {
          language: 'python',
          mode: 'object-graph',
          stepIndex: 0,
          line,
          statementText: '',
          explanation: diag.message,
          stackFrames: [],
          heapBlocks: [],
          heapObjects: [],
          arrows: [],
          stdout: [],
          stdoutText: '',
          diagnostics: [diag],
          newDiagnostics: [diag],
          halted: true,
          haltReason: diag.message,
          programFinished: false,
        },
      ],
    };
  }
}
