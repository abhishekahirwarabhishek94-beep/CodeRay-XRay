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

interface JsToken {
  type: 'KEYWORD' | 'IDENT' | 'NUMBER' | 'STRING' | 'TEMPLATE' | 'OP' | 'PUNCT' | 'EOF';
  value: string;
  line: number;
}

const JS_KEYWORDS = new Set([
  'let',
  'const',
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'true',
  'false',
  'null',
  'undefined',
]);

class JsError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(message);
    this.line = line;
  }
}

class JsReturn {
  value: JsVal;
  line: number;
  constructor(value: JsVal, line: number) {
    this.value = value;
    this.line = line;
  }
}

function tokenizeJs(source: string): JsToken[] {
  const tokens: JsToken[] = [];
  let i = 0;
  let line = 1;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < len && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      const startLine = line;
      i++;
      let s = '';
      while (i < len && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < len) {
          const n = source[i + 1];
          s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
          i += 2;
        } else {
          if (source[i] === '\n') {
            if (quote !== '`') throw new JsError('Unterminated string literal', startLine);
            line++;
          }
          s += source[i++];
        }
      }
      if (source[i] !== quote) throw new JsError('Unterminated string literal', startLine);
      i++;
      tokens.push({ type: quote === '`' ? 'TEMPLATE' : 'STRING', value: s, line: startLine });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let num = '';
      let dot = false;
      while (i < len && (/[0-9]/.test(source[i]) || (!dot && source[i] === '.'))) {
        if (source[i] === '.') dot = true;
        num += source[i++];
      }
      tokens.push({ type: 'NUMBER', value: num, line });
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      let id = '';
      while (i < len && /[a-zA-Z0-9_$]/.test(source[i])) id += source[i++];
      tokens.push({ type: JS_KEYWORDS.has(id) ? 'KEYWORD' : 'IDENT', value: id, line });
      continue;
    }
    const three = source.slice(i, i + 3);
    if (three === '===' || three === '!==' || three === '...') {
      tokens.push({ type: 'OP', value: three, line });
      i += 3;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (['=>', '++', '--', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%='].includes(two)) {
      tokens.push({ type: 'OP', value: two, line });
      i += 2;
      continue;
    }
    if ('+-*/%<>=!'.includes(ch)) {
      tokens.push({ type: 'OP', value: ch, line });
      i++;
      continue;
    }
    if ('(){}[];,:'.includes(ch) || ch === '.') {
      tokens.push({ type: 'PUNCT', value: ch, line });
      i++;
      continue;
    }
    throw new JsError(`Unexpected character '${ch}'`, line);
  }
  tokens.push({ type: 'EOF', value: '', line });
  return tokens;
}

type JsExpr =
  | { kind: 'lit'; valType: 'number' | 'string' | 'boolean' | 'null' | 'undefined'; value: number | string | boolean | null | undefined; line: number }
  | { kind: 'template'; raw: string; line: number }
  | { kind: 'ident'; name: string; line: number }
  | { kind: 'array'; items: ({ spread: boolean; expr: JsExpr })[]; line: number }
  | { kind: 'object'; props: ({ spread: true; expr: JsExpr } | { spread: false; key: string; value: JsExpr })[]; line: number }
  | { kind: 'fnExpr'; name?: string; params: string[]; body: JsStmt[]; line: number }
  | { kind: 'unary'; op: string; operand: JsExpr; line: number }
  | { kind: 'postfix'; op: '++' | '--'; operand: JsExpr; line: number }
  | { kind: 'binary'; op: string; left: JsExpr; right: JsExpr; line: number }
  | { kind: 'assign'; op: string; target: JsExpr; value: JsExpr; line: number }
  | { kind: 'index'; target: JsExpr; index: JsExpr; line: number }
  | { kind: 'member'; target: JsExpr; name: string; line: number }
  | { kind: 'call'; callee: JsExpr; args: JsExpr[]; line: number };

type JsStmt =
  | { kind: 'block'; body: JsStmt[]; line: number }
  | { kind: 'varDecl'; declKind: 'let' | 'const' | 'var'; name: string; init?: JsExpr; line: number }
  | { kind: 'fnDecl'; name: string; params: string[]; body: JsStmt[]; line: number }
  | { kind: 'if'; cond: JsExpr; thenBranch: JsStmt; elseBranch?: JsStmt; line: number }
  | { kind: 'while'; cond: JsExpr; body: JsStmt; line: number }
  | { kind: 'for'; init?: JsStmt; cond?: JsExpr; update?: JsExpr; body: JsStmt; line: number }
  | { kind: 'return'; value?: JsExpr; line: number }
  | { kind: 'expr'; expr: JsExpr; line: number }
  | { kind: 'empty'; line: number };

class JsParser {
  private tokens: JsToken[];
  private pos = 0;
  constructor(tokens: JsToken[]) {
    this.tokens = tokens;
  }
  private peek(off = 0): JsToken {
    return this.tokens[Math.min(this.pos + off, this.tokens.length - 1)];
  }
  private advance(): JsToken {
    const t = this.peek();
    if (t.type !== 'EOF') this.pos++;
    return t;
  }
  private check(val: string, type?: JsToken['type']): boolean {
    const t = this.peek();
    if (type) return t.type === type && t.value === val;
    if (t.type === 'STRING' || t.type === 'TEMPLATE' || t.type === 'NUMBER') return false;
    return t.value === val;
  }
  private match(val: string): boolean {
    if (this.check(val)) {
      this.advance();
      return true;
    }
    return false;
  }
  private expect(val: string, msg?: string): JsToken {
    if (this.check(val)) return this.advance();
    const t = this.peek();
    throw new JsError(msg ?? `Expected '${val}', found '${t.value || 'EOF'}'`, t.line);
  }
  private consumeSemi() {
    this.match(';');
  }

  parseProgram(): JsStmt[] {
    const body: JsStmt[] = [];
    while (this.peek().type !== 'EOF') {
      body.push(this.parseStmt());
    }
    return body;
  }

  private parseBlock(): Extract<JsStmt, { kind: 'block' }> {
    const t = this.expect('{');
    const body: JsStmt[] = [];
    while (!this.check('}') && this.peek().type !== 'EOF') {
      body.push(this.parseStmt());
    }
    this.expect('}');
    return { kind: 'block', body, line: t.line };
  }

  private parseParams(): string[] {
    this.expect('(');
    const params: string[] = [];
    if (!this.check(')')) {
      do {
        params.push(this.advance().value);
      } while (this.match(','));
    }
    this.expect(')');
    return params;
  }

  private parseStmt(): JsStmt {
    const t = this.peek();
    if (this.match(';')) return { kind: 'empty', line: t.line };
    if (this.check('{')) return this.parseBlock();
    if (this.match('function')) {
      const name = this.advance().value;
      const params = this.parseParams();
      const body = this.parseBlock().body;
      return { kind: 'fnDecl', name, params, body, line: t.line };
    }
    if (t.value === 'let' || t.value === 'const' || t.value === 'var') {
      const declKind = this.advance().value as 'let' | 'const' | 'var';
      const name = this.advance().value;
      const init = this.match('=') ? this.parseExpr() : undefined;
      this.consumeSemi();
      return { kind: 'varDecl', declKind, name, init, line: t.line };
    }
    if (this.match('if')) {
      this.expect('(');
      const cond = this.parseExpr();
      this.expect(')');
      const thenBranch = this.parseStmt();
      const elseBranch = this.match('else') ? this.parseStmt() : undefined;
      return { kind: 'if', cond, thenBranch, elseBranch, line: t.line };
    }
    if (this.match('while')) {
      this.expect('(');
      const cond = this.parseExpr();
      this.expect(')');
      return { kind: 'while', cond, body: this.parseStmt(), line: t.line };
    }
    if (this.match('for')) {
      this.expect('(');
      let init: JsStmt | undefined;
      if (!this.check(';')) {
        if (this.peek().value === 'let' || this.peek().value === 'var') {
          const dk = this.advance().value as 'let' | 'var';
          const name = this.advance().value;
          const iv = this.match('=') ? this.parseExpr() : undefined;
          init = { kind: 'varDecl', declKind: dk, name, init: iv, line: t.line };
        } else {
          init = { kind: 'expr', expr: this.parseExpr(), line: t.line };
        }
      }
      this.expect(';');
      const cond = !this.check(';') ? this.parseExpr() : undefined;
      this.expect(';');
      const update = !this.check(')') ? this.parseExpr() : undefined;
      this.expect(')');
      return { kind: 'for', init, cond, update, body: this.parseStmt(), line: t.line };
    }
    if (this.match('return')) {
      let value: JsExpr | undefined;
      if (!this.check(';') && !this.check('}') && this.peek().type !== 'EOF') {
        value = this.parseExpr();
      }
      this.consumeSemi();
      return { kind: 'return', value, line: t.line };
    }

    const expr = this.parseExpr();
    this.consumeSemi();
    return { kind: 'expr', expr, line: t.line };
  }

  private parseExpr(): JsExpr {
    return this.parseAssign();
  }

  private parseAssign(): JsExpr {
    const left = this.parseOr();
    const opTok = this.peek();
    if (opTok.type === 'OP' && ['=', '+=', '-=', '*=', '/=', '%='].includes(opTok.value)) {
      this.advance();
      return { kind: 'assign', op: opTok.value, target: left, value: this.parseAssign(), line: opTok.line };
    }
    return left;
  }

  private parseOr(): JsExpr {
    let e = this.parseAnd();
    while (this.match('||')) e = { kind: 'binary', op: '||', left: e, right: this.parseAnd(), line: e.line };
    return e;
  }
  private parseAnd(): JsExpr {
    let e = this.parseEq();
    while (this.match('&&')) e = { kind: 'binary', op: '&&', left: e, right: this.parseEq(), line: e.line };
    return e;
  }
  private parseEq(): JsExpr {
    let e = this.parseRel();
    while (this.check('===') || this.check('!==') || this.check('==') || this.check('!=')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseRel(), line: e.line };
    }
    return e;
  }
  private parseRel(): JsExpr {
    let e = this.parseAdd();
    while (this.check('<') || this.check('>') || this.check('<=') || this.check('>=')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseAdd(), line: e.line };
    }
    return e;
  }
  private parseAdd(): JsExpr {
    let e = this.parseMul();
    while (this.check('+') || this.check('-')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseMul(), line: e.line };
    }
    return e;
  }
  private parseMul(): JsExpr {
    let e = this.parseUnary();
    while (this.check('*') || this.check('/') || this.check('%')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseUnary(), line: e.line };
    }
    return e;
  }
  private parseUnary(): JsExpr {
    const t = this.peek();
    if (this.match('-') || this.match('+') || this.match('!') || this.match('++') || this.match('--')) {
      const op = t.value === '++' ? '++pre' : t.value === '--' ? '--pre' : t.value;
      return { kind: 'unary', op, operand: this.parseUnary(), line: t.line };
    }
    return this.parsePostfix();
  }
  private parsePostfix(): JsExpr {
    let e = this.parsePrimary();
    while (true) {
      if (this.match('[')) {
        const idx = this.parseExpr();
        this.expect(']');
        e = { kind: 'index', target: e, index: idx, line: e.line };
      } else if (this.match('.')) {
        const name = this.advance().value;
        e = { kind: 'member', target: e, name, line: e.line };
      } else if (this.match('(')) {
        const args: JsExpr[] = [];
        if (!this.check(')')) {
          do {
            args.push(this.parseExpr());
          } while (this.match(','));
        }
        this.expect(')');
        e = { kind: 'call', callee: e, args, line: e.line };
      } else if (this.match('++')) {
        e = { kind: 'postfix', op: '++', operand: e, line: e.line };
      } else if (this.match('--')) {
        e = { kind: 'postfix', op: '--', operand: e, line: e.line };
      } else {
        break;
      }
    }
    return e;
  }

  private looksLikeArrow(): boolean {
    if (!this.check('(')) return false;
    let idx = 1;
    while (this.peek(idx).type !== 'EOF' && this.peek(idx).value !== ')') idx++;
    return this.peek(idx).value === ')' && this.peek(idx + 1).value === '=>';
  }

  private parsePrimary(): JsExpr {
    const t = this.peek();

    if (this.match('function')) {
      let name: string | undefined;
      if (this.peek().type === 'IDENT') name = this.advance().value;
      const params = this.parseParams();
      const body = this.parseBlock().body;
      return { kind: 'fnExpr', name, params, body, line: t.line };
    }

    if (this.looksLikeArrow()) {
      const params = this.parseParams();
      this.expect('=>');
      if (this.check('{')) {
        return { kind: 'fnExpr', params, body: this.parseBlock().body, line: t.line };
      }
      const expr = this.parseAssign();
      return { kind: 'fnExpr', params, body: [{ kind: 'return', value: expr, line: t.line }], line: t.line };
    }

    if (this.match('(')) {
      const inner = this.parseExpr();
      this.expect(')');
      return inner;
    }

    if (this.match('[')) {
      const items: { spread: boolean; expr: JsExpr }[] = [];
      if (!this.check(']')) {
        do {
          if (this.check(']')) break;
          const spread = this.match('...');
          items.push({ spread, expr: this.parseExpr() });
        } while (this.match(','));
      }
      this.expect(']');
      return { kind: 'array', items, line: t.line };
    }

    if (this.match('{')) {
      const props: ({ spread: true; expr: JsExpr } | { spread: false; key: string; value: JsExpr })[] = [];
      if (!this.check('}')) {
        do {
          if (this.check('}')) break;
          if (this.match('...')) {
            props.push({ spread: true, expr: this.parseExpr() });
          } else {
            const keyTok = this.advance();
            const key = keyTok.value;
            if (this.match(':')) {
              props.push({ spread: false, key, value: this.parseExpr() });
            } else {
              // shorthand { x }
              props.push({ spread: false, key, value: { kind: 'ident', name: key, line: keyTok.line } });
            }
          }
        } while (this.match(','));
      }
      this.expect('}');
      return { kind: 'object', props, line: t.line };
    }

    if (t.type === 'NUMBER') {
      this.advance();
      return { kind: 'lit', valType: 'number', value: parseFloat(t.value), line: t.line };
    }
    if (t.type === 'STRING') {
      this.advance();
      return { kind: 'lit', valType: 'string', value: t.value, line: t.line };
    }
    if (t.type === 'TEMPLATE') {
      this.advance();
      return { kind: 'template', raw: t.value, line: t.line };
    }
    if (t.value === 'true' || t.value === 'false') {
      this.advance();
      return { kind: 'lit', valType: 'boolean', value: t.value === 'true', line: t.line };
    }
    if (t.value === 'null') {
      this.advance();
      return { kind: 'lit', valType: 'null', value: null, line: t.line };
    }
    if (t.value === 'undefined') {
      this.advance();
      return { kind: 'lit', valType: 'undefined', value: undefined, line: t.line };
    }
    if (t.type === 'IDENT') {
      this.advance();
      return { kind: 'ident', name: t.value, line: t.line };
    }
    throw new JsError(`Unexpected token '${t.value || 'EOF'}'`, t.line);
  }
}

type JsVal =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'null' }
  | { kind: 'undefined' }
  | { kind: 'ref'; objectId: string };

interface JsVarSlot {
  id: string;
  value: JsVal;
  declKind?: 'let' | 'const' | 'var' | 'param' | 'fn';
  justUpdated?: boolean;
}

interface JsEnv {
  id: string;
  name: string;
  parent: JsEnv | null;
  vars: Map<string, JsVarSlot>;
  capturedByClosure: boolean;
  cachedEntries?: HeapObjectEntry[];
  cachedHasRef?: boolean;
  cachedTypeVersion?: number;
  cachedSnapshot?: HeapObjectSnapshot;
}

interface JsHeapObj {
  id: string;
  label: string;
  kind: 'array' | 'object' | 'closure';
  typeName: string;
  arrItems?: JsVal[];
  objProps?: Map<string, JsVal>;
  fnName?: string;
  fnParams?: string[];
  fnBody?: JsStmt[];
  closureEnv?: JsEnv;
  justUpdated?: boolean;
  cachedEntries?: HeapObjectEntry[];
  cachedHasRef?: boolean;
  cachedTypeVersion?: number;
  cachedSnapshot?: HeapObjectSnapshot;
}

class JsTracer {
  private sourceLines: string[];
  private callStack: JsEnv[] = [];
  private heapObjects = new Map<string, JsHeapObj>();
  private frames: VisualizerFrame[] = [];
  private stdoutBuffer = new StdoutBuffer();
  private diagnostics: Diagnostic[] = [];

  private nextFrameSeq = 1;
  private nextVarSeq = 1;
  private nextObjSeq = 1;
  private stepCount = 0;
  private typeNameVersion = 0;
  private cachedDiagnosticsLen = -1;
  private cachedDiagnosticsSnapshot: Diagnostic[] = [];

  private markHeapUpdated(obj: JsHeapObj, typeNameChanged = false) {
    obj.justUpdated = true;
    obj.cachedEntries = undefined;
    if (typeNameChanged) this.typeNameVersion++;
  }

  private stdin: StdinStream;

  constructor(source: string, stdinInput = '') {
    this.sourceLines = source.split(/\r?\n/);
    this.stdin = new StdinStream(stdinInput);
  }

  run(stmts: JsStmt[]): VisualizerTraceResult {
    const globalEnv: JsEnv = {
      id: `jsframe_${this.nextFrameSeq++}`,
      name: 'Global Scope',
      parent: null,
      vars: new Map(),
      capturedByClosure: false,
    };
    this.callStack.push(globalEnv);

    // Hoist function declarations
    for (const s of stmts) {
      if (s.kind === 'fnDecl') {
        const fnObjId = this.allocClosure(s.name, s.params, s.body, globalEnv);
        globalEnv.vars.set(s.name, {
          id: `jsvar_${this.nextVarSeq++}`,
          value: { kind: 'ref', objectId: fnObjId },
          declKind: 'fn',
        });
      }
    }

    this.recordSnapshot(
      stmts[0]?.line ?? 1,
      'Global Execution Context created. Step forward to trace Call Stack & Heap.',
      [],
      false,
      undefined,
      false
    );

    try {
      for (const s of stmts) {
        if (s.kind === 'fnDecl') continue;
        this.execStmt(s);
      }
      const lastLine = stmts[stmts.length - 1]?.line ?? 1;
      this.recordSnapshot(lastLine, 'JavaScript execution finished cleanly.', [], false, undefined, true);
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
      if (err instanceof JsError) {
        const diag: Diagnostic = {
          id: `jsdiag_${this.diagnostics.length + 1}`,
          line: err.line,
          code: 'RUNTIME_ERROR',
          severity: 'fatal',
          title: 'JavaScript Error',
          message: err.message,
        };
        this.diagnostics.push(diag);
        this.recordSnapshot(err.line, `ERROR: ${err.message}`, [diag], true, err.message, false);
      } else {
        throw err;
      }
    }

    return { frames: this.frames };
  }

  private curEnv(): JsEnv {
    return this.callStack[this.callStack.length - 1];
  }

  private clearUpdates() {
    for (const env of this.callStack) {
      for (const v of env.vars.values()) v.justUpdated = false;
    }
    for (const obj of this.heapObjects.values()) obj.justUpdated = false;
  }

  private resolveBinding(name: string): { env: JsEnv; slot: JsVarSlot } | undefined {
    let e: JsEnv | null = this.curEnv();
    while (e) {
      const slot = e.vars.get(name);
      if (slot) return { env: e, slot };
      e = e.parent;
    }
    return undefined;
  }

  private allocArray(items: JsVal[]): string {
    const seq = this.nextObjSeq++;
    const id = `jsobj_${seq}`;
    this.heapObjects.set(id, {
      id,
      label: `Heap#${seq}`,
      kind: 'array',
      typeName: `Array(${items.length})`,
      arrItems: items,
      justUpdated: true,
    });
    return id;
  }

  private allocObject(props: Map<string, JsVal>): string {
    const seq = this.nextObjSeq++;
    const id = `jsobj_${seq}`;
    this.heapObjects.set(id, {
      id,
      label: `Heap#${seq}`,
      kind: 'object',
      typeName: 'Object',
      objProps: props,
      justUpdated: true,
    });
    return id;
  }

  private allocClosure(fnName: string, params: string[], body: JsStmt[], parentEnv: JsEnv): string {
    const seq = this.nextObjSeq++;
    const id = `jsobj_${seq}`;
    if (parentEnv.parent !== null) {
      parentEnv.capturedByClosure = true;
    }
    this.heapObjects.set(id, {
      id,
      label: `fn ${fnName}()`,
      kind: 'closure',
      typeName: parentEnv.parent !== null ? `Closure (${fnName})` : `Function (${fnName})`,
      fnName,
      fnParams: params,
      fnBody: body,
      closureEnv: parentEnv,
      justUpdated: true,
    });
    return id;
  }

  private formatVal(v: JsVal): string {
    switch (v.kind) {
      case 'number':
      case 'boolean':
        return String(v.value);
      case 'string':
        return `"${v.value}"`;
      case 'null':
        return 'null';
      case 'undefined':
        return 'undefined';
      case 'ref': {
        const o = this.heapObjects.get(v.objectId);
        return o ? `<${o.typeName}>` : '<ref>';
      }
    }
  }

  private formatLog(v: JsVal): string {
    switch (v.kind) {
      case 'number':
      case 'boolean':
        return String(v.value);
      case 'string':
        return v.value;
      case 'null':
        return 'null';
      case 'undefined':
        return 'undefined';
      case 'ref': {
        const o = this.heapObjects.get(v.objectId);
        if (!o) return '[object]';
        if (o.kind === 'array') return `[${o.arrItems!.map((x) => this.formatVal(x)).join(', ')}]`;
        if (o.kind === 'object') {
          return `{ ${Array.from(o.objProps!.entries()).map(([k, val]) => `${k}: ${this.formatVal(val)}`).join(', ')} }`;
        }
        return `[Function: ${o.fnName}]`;
      }
    }
  }

  private isTruthy(v: JsVal): boolean {
    if (v.kind === 'boolean') return v.value;
    if (v.kind === 'number') return v.value !== 0 && !Number.isNaN(v.value);
    if (v.kind === 'string') return v.value.length > 0;
    if (v.kind === 'null' || v.kind === 'undefined') return false;
    return true;
  }

  private guard(line: number) {
    this.stepCount++;
    if (this.stepCount > MAX_STEPS) throw new JsError(`Execution stopped after ${MAX_STEPS} steps.`, line);
  }

  private execStmt(stmt: JsStmt): void {
    this.guard(stmt.line);
    switch (stmt.kind) {
      case 'empty':
        return;
      case 'block':
        for (const s of stmt.body) this.execStmt(s);
        return;
      case 'fnDecl': {
        const env = this.curEnv();
        const fnObjId = this.allocClosure(stmt.name, stmt.params, stmt.body, env);
        env.vars.set(stmt.name, {
          id: `jsvar_${this.nextVarSeq++}`,
          value: { kind: 'ref', objectId: fnObjId },
          declKind: 'fn',
          justUpdated: true,
        });
        env.cachedEntries = undefined;
        return;
      }
      case 'varDecl': {
        this.clearUpdates();
        const val: JsVal = stmt.init ? this.evalExpr(stmt.init) : { kind: 'undefined' };
        const env = this.curEnv();
        env.vars.set(stmt.name, {
          id: `jsvar_${this.nextVarSeq++}`,
          value: val,
          declKind: stmt.declKind,
          justUpdated: true,
        });
        env.cachedEntries = undefined;
        let detail = `${stmt.declKind} ${stmt.name} = ${this.formatVal(val)}`;
        if (val.kind === 'ref') {
          const obj = this.heapObjects.get(val.objectId);
          if (obj?.kind === 'closure' && obj.closureEnv?.parent !== null && obj.closureEnv?.capturedByClosure) {
            detail = `${stmt.declKind} ${stmt.name} holds closure ${obj.fnName}() keeping outer lexical scope alive on Heap`;
          }
        }
        this.recordSnapshot(
          stmt.line,
          detail,
          [],
          false,
          undefined,
          false
        );
        return;
      }
      case 'if': {
        this.clearUpdates();
        const ok = this.isTruthy(this.evalExpr(stmt.cond));
        this.recordSnapshot(stmt.line, `if condition -> ${ok}`, [], false, undefined, false);
        if (ok) this.execStmt(stmt.thenBranch);
        else if (stmt.elseBranch) this.execStmt(stmt.elseBranch);
        return;
      }
      case 'while': {
        while (true) {
          this.guard(stmt.line);
          this.clearUpdates();
          const ok = this.isTruthy(this.evalExpr(stmt.cond));
          this.recordSnapshot(stmt.line, `while condition -> ${ok}`, [], false, undefined, false);
          if (!ok) break;
          this.execStmt(stmt.body);
        }
        return;
      }
      case 'for': {
        if (stmt.init) this.execStmt(stmt.init);
        while (true) {
          this.guard(stmt.line);
          this.clearUpdates();
          const ok = stmt.cond ? this.isTruthy(this.evalExpr(stmt.cond)) : true;
          this.recordSnapshot(stmt.line, `for check -> ${ok}`, [], false, undefined, false);
          if (!ok) break;
          this.execStmt(stmt.body);
          if (stmt.update) this.evalExpr(stmt.update);
        }
        return;
      }
      case 'return': {
        this.clearUpdates();
        const val: JsVal = stmt.value ? this.evalExpr(stmt.value) : { kind: 'undefined' };
        throw new JsReturn(val, stmt.line);
      }
      case 'expr': {
        this.clearUpdates();
        const res = this.evalExpr(stmt.expr);
        const txt = (this.sourceLines[stmt.line - 1] ?? '').trim();
        this.recordSnapshot(
          stmt.line,
          txt.startsWith('console.log') ? 'Logged output to stdout.' : `Executed ${txt} -> ${this.formatVal(res)}`,
          [],
          false,
          undefined,
          false
        );
        return;
      }
    }
  }

  private evalExpr(expr: JsExpr): JsVal {
    switch (expr.kind) {
      case 'lit':
        if (expr.valType === 'null') return { kind: 'null' };
        if (expr.valType === 'undefined') return { kind: 'undefined' };
        if (expr.valType === 'number') return { kind: 'number', value: Number(expr.value) };
        if (expr.valType === 'boolean') return { kind: 'boolean', value: Boolean(expr.value) };
        return { kind: 'string', value: String(expr.value) };

      case 'template': {
        const rendered = expr.raw.replace(/\$\{([^}]+)\}/g, (_, inner: string) => {
          const b = this.resolveBinding(inner.trim());
          return b ? this.formatLog(b.slot.value) : `\${${inner}}`;
        });
        return { kind: 'string', value: rendered };
      }

      case 'ident': {
        const b = this.resolveBinding(expr.name);
        if (!b) throw new JsError(`ReferenceError: ${expr.name} is not defined`, expr.line);
        return b.slot.value;
      }

      case 'array': {
        const out: JsVal[] = [];
        for (const it of expr.items) {
          const val = this.evalExpr(it.expr);
          if (it.spread && val.kind === 'ref') {
            const obj = this.heapObjects.get(val.objectId);
            if (obj?.kind === 'array') out.push(...obj.arrItems!);
          } else {
            out.push(val);
          }
        }
        return { kind: 'ref', objectId: this.allocArray(out) };
      }

      case 'object': {
        const props = new Map<string, JsVal>();
        for (const p of expr.props) {
          if (p.spread) {
            const val = this.evalExpr(p.expr);
            if (val.kind === 'ref') {
              const obj = this.heapObjects.get(val.objectId);
              if (obj?.kind === 'object') {
                for (const [k, v] of obj.objProps!.entries()) props.set(k, v);
              }
            }
          } else {
            props.set(p.key, this.evalExpr(p.value));
          }
        }
        return { kind: 'ref', objectId: this.allocObject(props) };
      }

      case 'fnExpr': {
        const id = this.allocClosure(expr.name ?? 'anonymous', expr.params, expr.body, this.curEnv());
        return { kind: 'ref', objectId: id };
      }

      case 'unary': {
        if (expr.op === '++pre' || expr.op === '--pre') {
          return this.evalExpr({
            kind: 'assign',
            op: expr.op === '++pre' ? '+=' : '-=',
            target: expr.operand,
            value: { kind: 'lit', valType: 'number', value: 1, line: expr.line },
            line: expr.line,
          });
        }
        const v = this.evalExpr(expr.operand);
        if (expr.op === '!') return { kind: 'boolean', value: !this.isTruthy(v) };
        if (expr.op === '-') return { kind: 'number', value: -Number((v as { value?: number }).value ?? 0) };
        return v;
      }

      case 'postfix': {
        const cur = this.evalExpr(expr.operand);
        this.evalExpr({
          kind: 'assign',
          op: expr.op === '++' ? '+=' : '-=',
          target: expr.operand,
          value: { kind: 'lit', valType: 'number', value: 1, line: expr.line },
          line: expr.line,
        });
        return cur;
      }

      case 'member': {
        const t = this.evalExpr(expr.target);
        if (t.kind === 'null' || t.kind === 'undefined') throw new JsError(`TypeError: Cannot read properties of ${t.kind}`, expr.line);
        if (t.kind === 'string' && expr.name === 'length') return { kind: 'number', value: t.value.length };
        if (t.kind === 'ref') {
          const obj = this.heapObjects.get(t.objectId);
          if (obj?.kind === 'array' && expr.name === 'length') return { kind: 'number', value: obj.arrItems!.length };
          if (obj?.kind === 'object') return obj.objProps!.get(expr.name) ?? { kind: 'undefined' };
        }
        return { kind: 'undefined' };
      }

      case 'index': {
        const t = this.evalExpr(expr.target);
        const idx = this.evalExpr(expr.index);
        if (t.kind !== 'ref') return { kind: 'undefined' };
        const obj = this.heapObjects.get(t.objectId);
        if (obj?.kind === 'array') {
          const i = Number((idx as { value?: number }).value ?? 0);
          return obj.arrItems![i] ?? { kind: 'undefined' };
        }
        if (obj?.kind === 'object') {
          return obj.objProps!.get(this.formatLog(idx)) ?? { kind: 'undefined' };
        }
        return { kind: 'undefined' };
      }

      case 'assign': {
        const rhs = this.evalExpr(expr.value);
        if (expr.target.kind === 'ident') {
          const b = this.resolveBinding(expr.target.name);
          if (!b) throw new JsError(`ReferenceError: ${expr.target.name} is not defined`, expr.line);
          if (b.slot.declKind === 'const') {
            throw new JsError(`TypeError: Assignment to constant variable '${expr.target.name}'`, expr.line);
          }
          const next = expr.op === '=' ? rhs : this.applyBin(expr.op.slice(0, -1), b.slot.value, rhs);
          b.slot.value = next;
          b.slot.justUpdated = true;
          b.env.cachedEntries = undefined;
          return next;
        }
        if (expr.target.kind === 'member') {
          const t = this.evalExpr(expr.target.target);
          if (t.kind !== 'ref') throw new JsError('TypeError: Cannot set property of non-object', expr.line);
          const obj = this.heapObjects.get(t.objectId);
          if (obj?.kind !== 'object') throw new JsError('TypeError: Target is not an object', expr.line);
          const cur = obj.objProps!.get(expr.target.name) ?? { kind: 'undefined' as const };
          const next = expr.op === '=' ? rhs : this.applyBin(expr.op.slice(0, -1), cur, rhs);
          obj.objProps!.set(expr.target.name, next);
          this.markHeapUpdated(obj);
          return next;
        }
        if (expr.target.kind === 'index') {
          const t = this.evalExpr(expr.target.target);
          const idx = this.evalExpr(expr.target.index);
          if (t.kind !== 'ref') throw new JsError('TypeError: Cannot set index of non-object', expr.line);
          const obj = this.heapObjects.get(t.objectId);
          if (obj?.kind === 'array') {
            const i = Number((idx as { value?: number }).value ?? 0);
            const cur = obj.arrItems![i] ?? { kind: 'undefined' as const };
            const next = expr.op === '=' ? rhs : this.applyBin(expr.op.slice(0, -1), cur, rhs);
            obj.arrItems![i] = next;
            this.markHeapUpdated(obj);
            return next;
          }
          if (obj?.kind === 'object') {
            const k = this.formatLog(idx);
            const cur = obj.objProps!.get(k) ?? { kind: 'undefined' as const };
            const next = expr.op === '=' ? rhs : this.applyBin(expr.op.slice(0, -1), cur, rhs);
            obj.objProps!.set(k, next);
            this.markHeapUpdated(obj);
            return next;
          }
        }
        throw new JsError('Invalid assignment target', expr.line);
      }

      case 'binary': {
        if (expr.op === '&&') {
          const l = this.evalExpr(expr.left);
          return this.isTruthy(l) ? this.evalExpr(expr.right) : l;
        }
        if (expr.op === '||') {
          const l = this.evalExpr(expr.left);
          return this.isTruthy(l) ? l : this.evalExpr(expr.right);
        }
        return this.applyBin(expr.op, this.evalExpr(expr.left), this.evalExpr(expr.right));
      }

      case 'call': {
        if (
          expr.callee.kind === 'member' &&
          expr.callee.target.kind === 'ident' &&
          expr.callee.target.name === 'console' &&
          expr.callee.name === 'log'
        ) {
          const args = expr.args.map((a) => this.evalExpr(a));
          this.stdoutBuffer.append(args.map((a) => this.formatLog(a)).join(' ') + '\n');
          return { kind: 'undefined' };
        }

        if (expr.callee.kind === 'member') {
          const t = this.evalExpr(expr.callee.target);
          const method = expr.callee.name;
          const args = expr.args.map((a) => this.evalExpr(a));
          if (t.kind === 'ref') {
            const obj = this.heapObjects.get(t.objectId);
            if (obj?.kind === 'array') {
              if (method === 'push') {
                obj.arrItems!.push(...args);
                obj.typeName = `Array(${obj.arrItems!.length})`;
                this.markHeapUpdated(obj, true);
                return { kind: 'number', value: obj.arrItems!.length };
              }
              if (method === 'pop') {
                const popped = obj.arrItems!.pop() ?? { kind: 'undefined' as const };
                obj.typeName = `Array(${obj.arrItems!.length})`;
                this.markHeapUpdated(obj, true);
                return popped;
              }
            }
          }
          throw new JsError(`TypeError: .${method} is not a function`, expr.line);
        }

        if (expr.callee.kind === 'ident') {
          const bName = expr.callee.name;
          if (bName === 'prompt') {
            const promptArgs = expr.args.map((a) => this.evalExpr(a));
            const label = promptArgs[0] ? this.formatLog(promptArgs[0]) : 'prompt()';
            const lineVal = this.stdin.readLine();
            if (lineVal === null) {
              throw new NeedsInputSignal(expr.line, label || 'prompt()', 'string');
            }
            return { kind: 'string', value: lineVal };
          }
          if (bName === 'Number') {
            const a = expr.args[0] ? this.evalExpr(expr.args[0]) : { kind: 'undefined' as const };
            if (a.kind === 'number') return a;
            if (a.kind === 'boolean') return { kind: 'number', value: a.value ? 1 : 0 };
            if (a.kind === 'string') return { kind: 'number', value: Number(a.value) };
            return { kind: 'number', value: NaN };
          }
          if (bName === 'parseInt') {
            const a = expr.args[0] ? this.evalExpr(expr.args[0]) : { kind: 'undefined' as const };
            const s = a.kind === 'string' || a.kind === 'number' ? String(a.value) : '';
            return { kind: 'number', value: Number.parseInt(s, 10) };
          }
          if (bName === 'parseFloat') {
            const a = expr.args[0] ? this.evalExpr(expr.args[0]) : { kind: 'undefined' as const };
            const s = a.kind === 'string' || a.kind === 'number' ? String(a.value) : '';
            return { kind: 'number', value: Number.parseFloat(s) };
          }
          if (bName === 'String') {
            const a = expr.args[0] ? this.evalExpr(expr.args[0]) : { kind: 'undefined' as const };
            return { kind: 'string', value: this.formatLog(a) };
          }
        }

        const fnVal = this.evalExpr(expr.callee);
        if (fnVal.kind !== 'ref') throw new JsError('TypeError: target is not a function', expr.line);
        const fnObj = this.heapObjects.get(fnVal.objectId);
        if (!fnObj || fnObj.kind !== 'closure') throw new JsError('TypeError: target is not a function', expr.line);

        const args = expr.args.map((a) => this.evalExpr(a));
        const newEnv: JsEnv = {
          id: `jsframe_${this.nextFrameSeq++}`,
          name: `${fnObj.fnName}(${args.map((a) => this.formatVal(a)).join(', ')})`,
          parent: fnObj.closureEnv ?? this.callStack[0],
          vars: new Map(),
          capturedByClosure: false,
        };
        const params = fnObj.fnParams ?? [];
        for (let i = 0; i < params.length; i++) {
          newEnv.vars.set(params[i], {
            id: `jsvar_${this.nextVarSeq++}`,
            value: args[i] ?? { kind: 'undefined' },
            declKind: 'param',
            justUpdated: true,
          });
        }
        this.callStack.push(newEnv);
        this.recordSnapshot(expr.line, `Called ${fnObj.fnName}() — pushed Call Stack frame.`, [], false, undefined, false);

        let ret: JsVal = { kind: 'undefined' };
        try {
          for (const s of fnObj.fnBody ?? []) this.execStmt(s);
        } catch (sig) {
          if (sig instanceof JsReturn) ret = sig.value;
          else throw sig;
        }
        this.callStack.pop();
        this.recordSnapshot(
          expr.line,
          `Returned ${this.formatVal(ret)} from ${fnObj.fnName}()${
            newEnv.capturedByClosure ? ' — closure scope retained on Heap!' : ' — popped frame.'
          }`,
          [],
          false,
          undefined,
          false
        );
        return ret;
      }
    }
  }

  private applyBin(op: string, l: JsVal, r: JsVal): JsVal {
    if (op === '+' && (l.kind === 'string' || r.kind === 'string')) {
      return { kind: 'string', value: this.formatLog(l) + this.formatLog(r) };
    }
    if (op === '===' || op === '!==' || op === '==' || op === '!=') {
      let eq = false;
      if (l.kind === 'ref' && r.kind === 'ref') eq = l.objectId === r.objectId;
      else if (l.kind === r.kind) {
        if (l.kind === 'null' || l.kind === 'undefined') eq = true;
        else eq = (l as { value?: unknown }).value === (r as { value?: unknown }).value;
      }
      return { kind: 'boolean', value: op === '===' || op === '==' ? eq : !eq };
    }
    const a = Number((l as { value?: number }).value ?? 0);
    const b = Number((r as { value?: number }).value ?? 0);
    switch (op) {
      case '+': return { kind: 'number', value: a + b };
      case '-': return { kind: 'number', value: a - b };
      case '*': return { kind: 'number', value: a * b };
      case '/': return { kind: 'number', value: a / b };
      case '%': return { kind: 'number', value: a % b };
      case '<': return { kind: 'boolean', value: a < b };
      case '>': return { kind: 'boolean', value: a > b };
      case '<=': return { kind: 'boolean', value: a <= b };
      case '>=': return { kind: 'boolean', value: a >= b };
      default: return { kind: 'undefined' };
    }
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

    for (const f of this.callStack) {
      for (const v of f.vars.values()) {
        if (v.value.kind === 'ref') {
          refCounts.set(v.value.objectId, (refCounts.get(v.value.objectId) ?? 0) + 1);
        }
      }
    }

    const activeEnvs = new Set(this.callStack);

    const isRetainedClosureEnv = (env: JsEnv | undefined): env is JsEnv =>
      Boolean(env && env.parent !== null && !activeEnvs.has(env) && env.capturedByClosure);

    // Propagate references through active closures, retained closure scopes, arrays, and objects
    const visitedHeapContainers = new Set<string>();
    const visitedClosureEnvs = new Set<string>();
    let propagated = true;
    while (propagated) {
      propagated = false;
      for (const obj of this.heapObjects.values()) {
        if ((refCounts.get(obj.id) ?? 0) === 0 || visitedHeapContainers.has(obj.id)) continue;
        visitedHeapContainers.add(obj.id);
        propagated = true;
        if (obj.kind === 'array') {
          for (const it of obj.arrItems ?? []) {
            if (it.kind === 'ref') refCounts.set(it.objectId, (refCounts.get(it.objectId) ?? 0) + 1);
          }
        } else if (obj.kind === 'object') {
          for (const v of obj.objProps?.values() ?? []) {
            if (v.kind === 'ref') refCounts.set(v.objectId, (refCounts.get(v.objectId) ?? 0) + 1);
          }
        } else if (obj.kind === 'closure' && obj.closureEnv) {
          let envCursor: JsEnv | null = obj.closureEnv;
          while (envCursor && envCursor.parent !== null) {
            if (isRetainedClosureEnv(envCursor) && !visitedClosureEnvs.has(envCursor.id)) {
              visitedClosureEnvs.add(envCursor.id);
              for (const slot of envCursor.vars.values()) {
                if (slot.value.kind === 'ref') {
                  refCounts.set(slot.value.objectId, (refCounts.get(slot.value.objectId) ?? 0) + 1);
                }
              }
            }
            envCursor = envCursor.parent;
          }
        }
      }
    }

    const stackFrames: StackFrameSnapshot[] = this.callStack.map((f) => {
      const variables: StackVariable[] = [];
      for (const [name, v] of f.vars.entries()) {
        const isRef = v.value.kind === 'ref';
        const targetObj = isRef ? this.heapObjects.get((v.value as { objectId: string }).objectId) : undefined;
        const isClosureObj = targetObj?.kind === 'closure';
        const closureRetained = isClosureObj && isRetainedClosureEnv(targetObj.closureEnv);

        // Emit an arrow ONLY if a matching Heap card actually exists on the canvas
        let emitArrow = false;
        let arrowTargetId: string | null = null;
        let displayType: string = isRef ? targetObj?.kind ?? 'object' : v.value.kind;
        let displayValue: string = this.formatVal(v.value);

        if (targetObj) {
          if (!isClosureObj) {
            emitArrow = true;
            arrowTargetId = targetObj.id;
            displayValue = 'ref →';
          } else if (closureRetained && targetObj.closureEnv) {
            emitArrow = true;
            arrowTargetId = `jsclosure_${targetObj.closureEnv.id}`;
            displayType = 'closure fn';
            displayValue = 'ref →';
          } else {
            // Top-level hoisted function, non-capturing function expression, or active-frame function:
            // rendered inline on the stack without a broken/unresolved heap arrow.
            emitArrow = false;
            displayType = 'function';
            displayValue = targetObj.label;
          }
        }

        if (emitArrow && arrowTargetId) {
          arrows.push({
            id: `jsarr_${v.id}`,
            fromVarId: v.id,
            fromVarName: name,
            fromAddress: name,
            toAddress: targetObj?.label ?? arrowTargetId,
            toTargetId: arrowTargetId,
            kind: 'object',
          });
        }

        const scopeLabel = f.capturedByClosure
          ? 'Lexical Scope (Captured by Closure)'
          : f.parent === null
            ? 'Global Scope'
            : 'Call Stack';

        variables.push({
          id: v.id,
          name,
          type: v.declKind ? `${v.declKind} · ${displayType}` : displayType,
          address: emitArrow ? targetObj?.label ?? scopeLabel : scopeLabel,
          value: displayValue,
          rawValue: v.value.kind === 'null' || v.value.kind === 'undefined' ? null : v.value.kind === 'ref' ? v.value.objectId : v.value.value,
          initialized: true,
          isPointer: emitArrow,
          isReference: false,
          pointerTargetStatus: emitArrow ? 'heap' : 'none',
          targetObjectId: arrowTargetId ?? undefined,
          frameId: f.id,
          scopeDepth: 0,
          justUpdated: v.justUpdated,
        });
      }
      return { id: f.id, name: f.name, variables };
    });

    const heapObjects: HeapObjectSnapshot[] = [];
    const seenClosureEnvs = new Set<string>();

    for (const obj of this.heapObjects.values()) {
      const rc = refCounts.get(obj.id) ?? 0;
      if (rc === 0) continue;

      if (obj.kind === 'closure') {
        // Render popped lexical closure scopes (including nested ancestor scopes captured by outer closures)
        let envCursor: JsEnv | null = obj.closureEnv ?? null;
        while (envCursor && envCursor.parent !== null) {
          if (isRetainedClosureEnv(envCursor)) {
            const cid = `jsclosure_${envCursor.id}`;
            if (!seenClosureEnvs.has(cid)) {
              seenClosureEnvs.add(cid);
              const envOwnerLabel =
                envCursor === obj.closureEnv
                  ? `${obj.fnName}() [[Scopes]]`
                  : `${envCursor.name} [[Scopes]]`;
              const envRc = envCursor === obj.closureEnv ? rc : 1;
              let envUpdated = false;
              for (const s of envCursor.vars.values()) {
                if (s.justUpdated) {
                  envUpdated = true;
                  break;
                }
              }
              let entries = envCursor.cachedEntries;
              if (!entries || (envCursor.cachedHasRef && envCursor.cachedTypeVersion !== this.typeNameVersion)) {
                let hasRef = false;
                entries = Array.from(envCursor.vars.entries()).map(([k, slot]) => {
                  if (slot.value.kind === 'ref') {
                    hasRef = true;
                    return {
                      key: k,
                      value: this.formatVal(slot.value),
                      isRef: true,
                      targetObjectId: slot.value.objectId,
                    };
                  }
                  return {
                    key: k,
                    value: this.formatVal(slot.value),
                    isRef: false,
                    targetObjectId: undefined,
                  };
                });
                Object.freeze(entries);
                envCursor.cachedEntries = entries;
                envCursor.cachedHasRef = hasRef;
                envCursor.cachedTypeVersion = this.typeNameVersion;
              }
              const cachedEnvSnap = envCursor.cachedSnapshot;
              if (
                cachedEnvSnap &&
                cachedEnvSnap.entries === entries &&
                cachedEnvSnap.refCount === envRc &&
                cachedEnvSnap.justUpdated === envUpdated &&
                cachedEnvSnap.typeName === envOwnerLabel
              ) {
                heapObjects.push(cachedEnvSnap);
              } else {
                const snap: HeapObjectSnapshot = {
                  id: cid,
                  label: `Closure Scope (Retained)`,
                  typeName: envOwnerLabel,
                  kind: 'closure',
                  isMutable: true,
                  refCount: envRc,
                  justUpdated: envUpdated,
                  entries,
                };
                Object.freeze(snap);
                envCursor.cachedSnapshot = snap;
                heapObjects.push(snap);
              }
            }
          }
          envCursor = envCursor.parent;
        }
        continue;
      }

      if (obj.kind === 'array') {
        let entries = obj.cachedEntries;
        if (!entries || (obj.cachedHasRef && obj.cachedTypeVersion !== this.typeNameVersion)) {
          let hasRef = false;
          entries = obj.arrItems!.map((it, idx) => {
            const isRef = it.kind === 'ref';
            if (isRef) hasRef = true;
            return {
              key: `[${idx}]`,
              value: this.formatVal(it),
              isRef,
              targetObjectId: isRef ? it.objectId : undefined,
            };
          });
          Object.freeze(entries);
          obj.cachedEntries = entries;
          obj.cachedHasRef = hasRef;
          obj.cachedTypeVersion = this.typeNameVersion;
        }
        const cached = obj.cachedSnapshot;
        if (
          cached &&
          cached.entries === entries &&
          cached.refCount === rc &&
          cached.justUpdated === obj.justUpdated &&
          cached.typeName === obj.typeName
        ) {
          heapObjects.push(cached);
        } else {
          const snap: HeapObjectSnapshot = {
            id: obj.id,
            label: obj.label,
            typeName: obj.typeName,
            kind: 'array',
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
        if (!entries || (obj.cachedHasRef && obj.cachedTypeVersion !== this.typeNameVersion)) {
          let hasRef = false;
          entries = Array.from(obj.objProps!.entries()).map(([k, v]) => {
            const isRef = v.kind === 'ref';
            if (isRef) hasRef = true;
            return {
              key: k,
              value: this.formatVal(v),
              isRef,
              targetObjectId: isRef ? v.objectId : undefined,
            };
          });
          Object.freeze(entries);
          obj.cachedEntries = entries;
          obj.cachedHasRef = hasRef;
          obj.cachedTypeVersion = this.typeNameVersion;
        }
        const cached = obj.cachedSnapshot;
        if (
          cached &&
          cached.entries === entries &&
          cached.refCount === rc &&
          cached.justUpdated === obj.justUpdated &&
          cached.typeName === obj.typeName
        ) {
          heapObjects.push(cached);
        } else {
          const snap: HeapObjectSnapshot = {
            id: obj.id,
            label: obj.label,
            typeName: obj.typeName,
            kind: 'object',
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
      language: 'javascript',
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
}

export function traceJsVisualizer(source: string, stdin = ''): VisualizerTraceResult {
  try {
    const tokens = tokenizeJs(source);
    const stmts = new JsParser(tokens).parseProgram();
    const tracer = new JsTracer(source, stdin);
    return tracer.run(stmts);
  } catch (err) {
    const line = err instanceof JsError ? err.line : 1;
    const message = err instanceof Error ? err.message : String(err);
    const diag: Diagnostic = {
      id: 'js_err',
      line,
      code: 'SYNTAX_ERROR',
      severity: 'fatal',
      title: 'JavaScript Syntax Error',
      message: `Line ${line} — ${message}`,
    };
    return {
      parseError: diag,
      frames: [
        {
          language: 'javascript',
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
