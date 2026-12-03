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
import { InvalidStdinError, NeedsInputSignal, StdinStream } from '../utils/stdinBuffer';

const MAX_STEPS = 2000;

interface JToken {
  type: 'KEYWORD' | 'IDENT' | 'NUMBER' | 'STRING' | 'CHAR' | 'OP' | 'PUNCT' | 'EOF';
  value: string;
  line: number;
}

const JAVA_KEYWORDS = new Set([
  'public',
  'private',
  'static',
  'class',
  'void',
  'int',
  'double',
  'float',
  'boolean',
  'char',
  'String',
  'new',
  'return',
  'if',
  'else',
  'for',
  'while',
  'true',
  'false',
  'null',
  'this',
]);

class JError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(message);
    this.line = line;
  }
}

class JReturn {
  value: JVal;
  line: number;
  constructor(value: JVal, line: number) {
    this.value = value;
    this.line = line;
  }
}

function tokenizeJava(source: string): JToken[] {
  const tokens: JToken[] = [];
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
    if (ch === '"') {
      const startLine = line;
      i++;
      let s = '';
      while (i < len && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < len) {
          const n = source[i + 1];
          s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
          i += 2;
        } else {
          if (source[i] === '\n') throw new JError('Unterminated string literal', startLine);
          s += source[i++];
        }
      }
      if (source[i] !== '"') throw new JError('Unterminated string literal', startLine);
      i++;
      tokens.push({ type: 'STRING', value: s, line: startLine });
      continue;
    }
    if (ch === "'") {
      const startLine = line;
      i++;
      let c = source[i] ?? '';
      if (c === '\\' && i + 1 < len) {
        c = source[i + 1] === 'n' ? '\n' : source[i + 1];
        i += 2;
      } else {
        i++;
      }
      if (source[i] !== "'") throw new JError('Invalid char literal', startLine);
      i++;
      tokens.push({ type: 'CHAR', value: c, line: startLine });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let num = '';
      let dot = false;
      while (i < len && (/[0-9]/.test(source[i]) || (!dot && source[i] === '.'))) {
        if (source[i] === '.') dot = true;
        num += source[i++];
      }
      if (i < len && /[fFdDlL]/.test(source[i])) i++;
      tokens.push({ type: 'NUMBER', value: num, line });
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      let id = '';
      while (i < len && /[a-zA-Z0-9_$]/.test(source[i])) id += source[i++];
      tokens.push({ type: JAVA_KEYWORDS.has(id) ? 'KEYWORD' : 'IDENT', value: id, line });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (['++', '--', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%='].includes(two)) {
      tokens.push({ type: 'OP', value: two, line });
      i += 2;
      continue;
    }
    if ('+-*/%<>=!'.includes(ch)) {
      tokens.push({ type: 'OP', value: ch, line });
      i++;
      continue;
    }
    if ('(){}[];,.'.includes(ch)) {
      tokens.push({ type: 'PUNCT', value: ch, line });
      i++;
      continue;
    }
    throw new JError(`Unexpected character '${ch}'`, line);
  }
  tokens.push({ type: 'EOF', value: '', line });
  return tokens;
}

type JExpr =
  | { kind: 'lit'; valType: 'int' | 'double' | 'boolean' | 'char' | 'String' | 'null'; value: number | boolean | string | null; line: number }
  | { kind: 'ident'; name: string; line: number }
  | { kind: 'this'; line: number }
  | { kind: 'unary'; op: string; operand: JExpr; line: number }
  | { kind: 'postfix'; op: '++' | '--'; operand: JExpr; line: number }
  | { kind: 'binary'; op: string; left: JExpr; right: JExpr; line: number }
  | { kind: 'assign'; op: string; target: JExpr; value: JExpr; line: number }
  | { kind: 'index'; target: JExpr; index: JExpr; line: number }
  | { kind: 'member'; target: JExpr; name: string; line: number }
  | { kind: 'call'; callee: JExpr; args: JExpr[]; line: number }
  | { kind: 'newObj'; className: string; args: JExpr[]; line: number }
  | { kind: 'newArr'; elemType: string; sizeExpr?: JExpr; initList?: JExpr[]; line: number }
  | { kind: 'arrInit'; items: JExpr[]; line: number };

type JStmt =
  | { kind: 'block'; body: JStmt[]; line: number; endLine: number }
  | { kind: 'varDecl'; varType: string; name: string; init?: JExpr; line: number }
  | { kind: 'if'; cond: JExpr; thenBranch: JStmt; elseBranch?: JStmt; line: number }
  | { kind: 'while'; cond: JExpr; body: JStmt; line: number }
  | { kind: 'for'; init?: JStmt; cond?: JExpr; update?: JExpr; body: JStmt; line: number }
  | { kind: 'return'; value?: JExpr; line: number }
  | { kind: 'expr'; expr: JExpr; line: number }
  | { kind: 'empty'; line: number };

interface JField {
  type: string;
  name: string;
  init?: JExpr;
}

interface JMethod {
  name: string;
  isStatic: boolean;
  returnType: string;
  params: { type: string; name: string }[];
  body: Extract<JStmt, { kind: 'block' }>;
  line: number;
}

interface JClassDef {
  name: string;
  fields: JField[];
  constructors: { params: { type: string; name: string }[]; body: Extract<JStmt, { kind: 'block' }>; line: number }[];
  methods: Map<string, JMethod>;
}

const PRIMITIVE_TYPES = new Set(['int', 'double', 'float', 'boolean', 'char', 'void']);

class JParser {
  private tokens: JToken[];
  private pos = 0;

  constructor(tokens: JToken[]) {
    this.tokens = tokens;
  }

  private peek(off = 0): JToken {
    return this.tokens[Math.min(this.pos + off, this.tokens.length - 1)];
  }
  private advance(): JToken {
    const t = this.peek();
    if (t.type !== 'EOF') this.pos++;
    return t;
  }
  private check(val: string, type?: JToken['type']): boolean {
    const t = this.peek();
    if (type) return t.type === type && t.value === val;
    if (t.type === 'STRING' || t.type === 'CHAR' || t.type === 'NUMBER') return false;
    return t.value === val;
  }
  private match(val: string): boolean {
    if (this.check(val)) {
      this.advance();
      return true;
    }
    return false;
  }
  private expect(val: string, msg?: string): JToken {
    if (this.check(val)) return this.advance();
    const t = this.peek();
    throw new JError(msg ?? `Expected '${val}', found '${t.value || 'EOF'}'`, t.line);
  }

  private isTypeStart(off = 0): boolean {
    const v = this.peek(off).value;
    if (PRIMITIVE_TYPES.has(v) || v === 'String') return true;
    // Heuristic for class types: Capitalized identifier followed by [] or ident
    if (this.peek(off).type === 'IDENT' && /^[A-Z]/.test(v)) {
      const next = this.peek(off + 1).value;
      const next2 = this.peek(off + 2).value;
      return next === '[' || this.peek(off + 1).type === 'IDENT' || (next === '[' && next2 === ']');
    }
    return false;
  }

  private parseType(): string {
    let base = this.advance().value;
    while (this.check('[') && this.peek(1).value === ']') {
      this.advance();
      this.advance();
      base += '[]';
    }
    return base;
  }

  parseProgram(): { classes: Map<string, JClassDef>; topStmts: JStmt[] } {
    const classes = new Map<string, JClassDef>();
    const topStmts: JStmt[] = [];

    while (this.peek().type !== 'EOF') {
      if (this.check('import') || this.check('package')) {
        while (this.peek().type !== 'EOF' && !this.check(';')) {
          this.advance();
        }
        this.expect(';');
        continue;
      }
      if (this.check('public') || this.check('private') || this.check('class')) {
        let isClass = this.check('class');
        if (!isClass && (this.peek(1).value === 'class')) isClass = true;
        if (isClass) {
          if (this.check('public') || this.check('private')) this.advance();
          const cls = this.parseClass();
          classes.set(cls.name, cls);
          continue;
        }
      }
      topStmts.push(this.parseStmt());
    }

    return { classes, topStmts };
  }

  private parseClass(): JClassDef {
    this.expect('class');
    const name = this.advance().value;
    this.expect('{');
    const cls: JClassDef = {
      name,
      fields: [],
      constructors: [],
      methods: new Map(),
    };

    while (!this.check('}') && this.peek().type !== 'EOF') {
      let isStatic = false;
      while (this.match('public') || this.match('private') || this.match('static')) {
        if (this.tokens[this.pos - 1].value === 'static') isStatic = true;
      }

      // Constructor: ClassName(...) { ... }
      if (this.check(name) && this.peek(1).value === '(') {
        const line = this.peek().line;
        this.advance();
        const params = this.parseParams();
        const body = this.parseBlock();
        cls.constructors.push({ params, body, line });
        continue;
      }

      const line = this.peek().line;
      const memberType = this.parseType();
      const memberName = this.advance().value;

      if (this.check('(')) {
        const params = this.parseParams();
        const body = this.parseBlock();
        cls.methods.set(memberName, {
          name: memberName,
          isStatic,
          returnType: memberType,
          params,
          body,
          line,
        });
      } else {
        let init: JExpr | undefined;
        if (this.match('=')) {
          init = this.check('{') ? this.parseArrInit() : this.parseExpr();
        }
        this.expect(';');
        cls.fields.push({ type: memberType, name: memberName, init });
      }
    }
    this.expect('}');
    return cls;
  }

  private parseParams(): { type: string; name: string }[] {
    this.expect('(');
    const params: { type: string; name: string }[] = [];
    if (!this.check(')')) {
      do {
        const type = this.parseType();
        const name = this.advance().value;
        params.push({ type, name });
      } while (this.match(','));
    }
    this.expect(')');
    return params;
  }

  private parseBlock(): Extract<JStmt, { kind: 'block' }> {
    const t = this.expect('{');
    const body: JStmt[] = [];
    while (!this.check('}') && this.peek().type !== 'EOF') {
      body.push(this.parseStmt());
    }
    const endTok = this.expect('}');
    return { kind: 'block', body, line: t.line, endLine: endTok.line };
  }

  private parseStmt(): JStmt {
    const t = this.peek();
    if (this.match(';')) return { kind: 'empty', line: t.line };
    if (this.check('{')) return this.parseBlock();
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
      let init: JStmt | undefined;
      if (!this.check(';')) {
        init = this.isTypeStart() ? this.parseVarDeclNoSemi() : { kind: 'expr', expr: this.parseExpr(), line: this.peek().line };
      }
      this.expect(';');
      const cond = !this.check(';') ? this.parseExpr() : undefined;
      this.expect(';');
      const update = !this.check(')') ? this.parseExpr() : undefined;
      this.expect(')');
      return { kind: 'for', init, cond, update, body: this.parseStmt(), line: t.line };
    }
    if (this.match('return')) {
      const value = !this.check(';') ? this.parseExpr() : undefined;
      this.expect(';');
      return { kind: 'return', value, line: t.line };
    }
    if (this.isTypeStart()) {
      const decl = this.parseVarDeclNoSemi();
      this.expect(';');
      return decl;
    }
    const expr = this.parseExpr();
    this.expect(';');
    return { kind: 'expr', expr, line: t.line };
  }

  private parseVarDeclNoSemi(): Extract<JStmt, { kind: 'varDecl' }> {
    const line = this.peek().line;
    const varType = this.parseType();
    const name = this.advance().value;
    let init: JExpr | undefined;
    if (this.match('=')) {
      init = this.check('{') ? this.parseArrInit() : this.parseExpr();
    }
    return { kind: 'varDecl', varType, name, init, line };
  }

  private parseArrInit(): JExpr {
    const t = this.expect('{');
    const items: JExpr[] = [];
    if (!this.check('}')) {
      do {
        if (this.check('}')) break;
        items.push(this.parseExpr());
      } while (this.match(','));
    }
    this.expect('}');
    return { kind: 'arrInit', items, line: t.line };
  }

  private parseExpr(): JExpr {
    return this.parseAssign();
  }

  private parseAssign(): JExpr {
    const left = this.parseOr();
    const opTok = this.peek();
    if (opTok.type === 'OP' && ['=', '+=', '-=', '*=', '/=', '%='].includes(opTok.value)) {
      this.advance();
      return { kind: 'assign', op: opTok.value, target: left, value: this.parseAssign(), line: opTok.line };
    }
    return left;
  }

  private parseOr(): JExpr {
    let e = this.parseAnd();
    while (this.match('||')) e = { kind: 'binary', op: '||', left: e, right: this.parseAnd(), line: e.line };
    return e;
  }
  private parseAnd(): JExpr {
    let e = this.parseEq();
    while (this.match('&&')) e = { kind: 'binary', op: '&&', left: e, right: this.parseEq(), line: e.line };
    return e;
  }
  private parseEq(): JExpr {
    let e = this.parseRel();
    while (this.check('==') || this.check('!=')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseRel(), line: e.line };
    }
    return e;
  }
  private parseRel(): JExpr {
    let e = this.parseAdd();
    while (this.check('<') || this.check('>') || this.check('<=') || this.check('>=')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseAdd(), line: e.line };
    }
    return e;
  }
  private parseAdd(): JExpr {
    let e = this.parseMul();
    while (this.check('+') || this.check('-')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseMul(), line: e.line };
    }
    return e;
  }
  private parseMul(): JExpr {
    let e = this.parseUnary();
    while (this.check('*') || this.check('/') || this.check('%')) {
      const op = this.advance().value;
      e = { kind: 'binary', op, left: e, right: this.parseUnary(), line: e.line };
    }
    return e;
  }
  private parseUnary(): JExpr {
    const t = this.peek();
    if (this.match('-') || this.match('+') || this.match('!') || this.match('++') || this.match('--')) {
      const op = t.value === '++' ? '++pre' : t.value === '--' ? '--pre' : t.value;
      return { kind: 'unary', op, operand: this.parseUnary(), line: t.line };
    }
    if (this.match('new')) {
      const clsName = this.advance().value;
      if (this.match('[')) {
        let sizeExpr: JExpr | undefined;
        if (!this.check(']')) sizeExpr = this.parseExpr();
        this.expect(']');
        let initList: JExpr[] | undefined;
        if (this.check('{')) {
          const arr = this.parseArrInit() as Extract<JExpr, { kind: 'arrInit' }>;
          initList = arr.items;
        }
        return { kind: 'newArr', elemType: clsName, sizeExpr, initList, line: t.line };
      }
      this.expect('(');
      const args: JExpr[] = [];
      if (!this.check(')')) {
        do {
          args.push(this.parseExpr());
        } while (this.match(','));
      }
      this.expect(')');
      return { kind: 'newObj', className: clsName, args, line: t.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): JExpr {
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
        const args: JExpr[] = [];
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

  private parsePrimary(): JExpr {
    const t = this.peek();
    if (this.match('(')) {
      const inner = this.parseExpr();
      this.expect(')');
      return inner;
    }
    if (t.type === 'NUMBER') {
      this.advance();
      const isDouble = t.value.includes('.');
      return { kind: 'lit', valType: isDouble ? 'double' : 'int', value: isDouble ? parseFloat(t.value) : parseInt(t.value, 10), line: t.line };
    }
    if (t.type === 'STRING') {
      this.advance();
      return { kind: 'lit', valType: 'String', value: t.value, line: t.line };
    }
    if (t.type === 'CHAR') {
      this.advance();
      return { kind: 'lit', valType: 'char', value: t.value, line: t.line };
    }
    if (t.value === 'true' || t.value === 'false') {
      this.advance();
      return { kind: 'lit', valType: 'boolean', value: t.value === 'true', line: t.line };
    }
    if (t.value === 'null') {
      this.advance();
      return { kind: 'lit', valType: 'null', value: null, line: t.line };
    }
    if (t.value === 'this') {
      this.advance();
      return { kind: 'this', line: t.line };
    }
    if (t.type === 'IDENT') {
      this.advance();
      return { kind: 'ident', name: t.value, line: t.line };
    }
    throw new JError(`Unexpected token '${t.value || 'EOF'}'`, t.line);
  }
}

type JVal =
  | { kind: 'prim'; type: 'int' | 'double' | 'boolean' | 'char' | 'void'; value: number | boolean | string }
  | { kind: 'null' }
  | { kind: 'ref'; objectId: string };

interface JHeapObj {
  id: string;
  label: string;
  kind: 'string' | 'array' | 'instance';
  typeName: string;
  pooled?: boolean;
  strValue?: string;
  elemType?: string;
  arrItems?: JVal[];
  fields?: Map<string, JVal>;
  justUpdated?: boolean;
  cachedEntries?: HeapObjectEntry[];
  cachedSnapshot?: HeapObjectSnapshot;
}

interface JFrame {
  id: string;
  name: string;
  thisObjectId?: string;
  vars: Map<string, { id: string; type: string; value: JVal; justUpdated?: boolean }>;
}

class JavaTracer {
  private sourceLines: string[];
  private stdin: StdinStream;
  private classes: Map<string, JClassDef>;
  private mainClass?: JClassDef;
  private stackFrames: JFrame[] = [];
  private heapObjects = new Map<string, JHeapObj>();
  private stringPool = new Map<string, string>();
  private frames: VisualizerFrame[] = [];
  private stdoutBuffer = new StdoutBuffer();
  private diagnostics: Diagnostic[] = [];

  private nextFrameSeq = 1;
  private nextVarSeq = 1;
  private nextObjSeq = 1;
  private stepCount = 0;
  private cachedDiagnosticsLen = -1;
  private cachedDiagnosticsSnapshot: Diagnostic[] = [];

  constructor(source: string, classes: Map<string, JClassDef>, stdinInput = '') {
    this.sourceLines = source.split(/\r?\n/);
    this.stdin = new StdinStream(stdinInput);
    this.classes = classes;
    for (const c of classes.values()) {
      if (c.methods.has('main')) {
        this.mainClass = c;
        break;
      }
    }
  }

  run(topStmts: JStmt[]): VisualizerTraceResult {
    const mainMethod = this.mainClass?.methods.get('main');
    const entryLine = mainMethod ? mainMethod.line : topStmts[0]?.line ?? 1;

    this.stackFrames.push({
      id: `jframe_${this.nextFrameSeq++}`,
      name: mainMethod ? 'main(String[] args)' : 'main()',
      vars: new Map(),
    });

    this.recordSnapshot(
      entryLine,
      'JVM Stack initialized for main(). Step forward to trace primitives & heap objects.',
      [],
      false,
      undefined,
      false
    );

    try {
      if (mainMethod) {
        try {
          this.execBlock(mainMethod.body);
        } catch (sig) {
          if (!(sig instanceof JReturn)) throw sig;
        }
      } else {
        for (const s of topStmts) this.execStmt(s);
      }
      const endLine = mainMethod ? mainMethod.body.endLine : topStmts[topStmts.length - 1]?.line ?? 1;
      this.recordSnapshot(endLine, 'JVM execution finished cleanly.', [], false, undefined, true);
    } catch (err) {
      if (err instanceof NeedsInputSignal) {
        this.recordSnapshot(
          err.line,
          `Paused at Line ${err.line}: waiting for stdin (${err.promptLabel} · ${err.expectedType}).`,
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
      if (err instanceof InvalidStdinError) {
        const curLine = this.frames[this.frames.length - 1]?.line ?? 1;
        const diag: Diagnostic = {
          id: `jdiag_${this.diagnostics.length + 1}`,
          line: curLine,
          code: 'RUNTIME_ERROR',
          severity: 'fatal',
          title: 'Invalid Stdin Input',
          message: err.message,
        };
        this.diagnostics.push(diag);
        this.recordSnapshot(curLine, `EXCEPTION: ${err.message}`, [diag], true, err.message, false);
        return { frames: this.frames };
      }
      if (err instanceof JError) {
        const diag: Diagnostic = {
          id: `jdiag_${this.diagnostics.length + 1}`,
          line: err.line,
          code: 'RUNTIME_ERROR',
          severity: 'fatal',
          title: 'Java Runtime Exception',
          message: err.message,
        };
        this.diagnostics.push(diag);
        this.recordSnapshot(err.line, `EXCEPTION: ${err.message}`, [diag], true, err.message, false);
      } else {
        throw err;
      }
    }

    return { frames: this.frames };
  }

  private clearUpdates() {
    for (const f of this.stackFrames) {
      for (const v of f.vars.values()) v.justUpdated = false;
    }
    for (const o of this.heapObjects.values()) o.justUpdated = false;
  }

  private internString(str: string): string {
    const existing = this.stringPool.get(str);
    if (existing) return existing;
    const id = this.allocString(str, true);
    this.stringPool.set(str, id);
    return id;
  }

  private allocString(str: string, pooled: boolean): string {
    const seq = this.nextObjSeq++;
    const id = `jobj_${seq}`;
    this.heapObjects.set(id, {
      id,
      label: `@0x${(0x400 + seq * 16).toString(16)}`,
      kind: 'string',
      typeName: pooled ? 'String (Pool)' : 'String',
      pooled,
      strValue: str,
      justUpdated: true,
    });
    return id;
  }

  private allocArray(elemType: string, items: JVal[]): string {
    const seq = this.nextObjSeq++;
    const id = `jobj_${seq}`;
    this.heapObjects.set(id, {
      id,
      label: `@0x${(0x400 + seq * 16).toString(16)}`,
      kind: 'array',
      typeName: `${elemType}[${items.length}]`,
      elemType,
      arrItems: items,
      justUpdated: true,
    });
    return id;
  }

  private allocInstance(clsName: string): string {
    const seq = this.nextObjSeq++;
    const id = `jobj_${seq}`;
    const fields = new Map<string, JVal>();
    const cls = this.classes.get(clsName);
    if (cls) {
      for (const f of cls.fields) {
        fields.set(f.name, f.init ? this.evalExpr(f.init) : this.defaultVal(f.type));
      }
    }
    this.heapObjects.set(id, {
      id,
      label: `@0x${(0x400 + seq * 16).toString(16)}`,
      kind: 'instance',
      typeName: clsName,
      fields,
      justUpdated: true,
    });
    return id;
  }

  private markHeapUpdated(obj: JHeapObj) {
    obj.justUpdated = true;
    obj.cachedEntries = undefined;
  }

  private defaultVal(t: string): JVal {
    if (t === 'int') return { kind: 'prim', type: 'int', value: 0 };
    if (t === 'double' || t === 'float') return { kind: 'prim', type: 'double', value: 0 };
    if (t === 'boolean') return { kind: 'prim', type: 'boolean', value: false };
    if (t === 'char') return { kind: 'prim', type: 'char', value: '\0' };
    return { kind: 'null' };
  }

  private formatVal(v: JVal): string {
    if (v.kind === 'null') return 'null';
    if (v.kind === 'prim') {
      if (v.type === 'char') return `'${v.value}'`;
      return String(v.value);
    }
    const obj = this.heapObjects.get(v.objectId);
    if (!obj) return 'ref';
    if (obj.kind === 'string') return `"${obj.strValue}" (${obj.label})`;
    return `${obj.typeName} ${obj.label}`;
  }

  private formatPrint(v: JVal): string {
    if (v.kind === 'null') return 'null';
    if (v.kind === 'prim') return String(v.value);
    const obj = this.heapObjects.get(v.objectId);
    if (!obj) return 'null';
    if (obj.kind === 'string') return obj.strValue ?? '';
    if (obj.kind === 'array') return `[${(obj.arrItems ?? []).map((x) => this.formatPrint(x)).join(', ')}]`;
    return `${obj.typeName}${obj.label}`;
  }

  private curFrame(): JFrame {
    return this.stackFrames[this.stackFrames.length - 1];
  }

  private guard(line: number) {
    this.stepCount++;
    if (this.stepCount > MAX_STEPS) throw new JError(`Stopped after ${MAX_STEPS} steps.`, line);
  }

  private execBlock(block: Extract<JStmt, { kind: 'block' }>) {
    for (const s of block.body) this.execStmt(s);
  }

  private execStmt(stmt: JStmt) {
    this.guard(stmt.line);
    switch (stmt.kind) {
      case 'empty':
        return;
      case 'block':
        this.execBlock(stmt);
        return;
      case 'varDecl': {
        this.clearUpdates();
        let val = this.defaultVal(stmt.varType);
        if (stmt.init) {
          if (stmt.init.kind === 'arrInit') {
            const elem = stmt.varType.replace(/\[\]$/, '');
            const items = stmt.init.items.map((it) => this.evalExpr(it));
            val = { kind: 'ref', objectId: this.allocArray(elem, items) };
          } else {
            val = this.evalExpr(stmt.init);
          }
        }
        this.curFrame().vars.set(stmt.name, {
          id: `jvar_${this.nextVarSeq++}`,
          type: stmt.varType,
          value: val,
          justUpdated: true,
        });
        let explain = `Declared ${stmt.varType} '${stmt.name}' = ${this.formatVal(val)}.`;
        if (val.kind === 'ref') {
          const obj = this.heapObjects.get(val.objectId);
          if (obj?.kind === 'string') {
            explain = obj.pooled
              ? `${stmt.varType} '${stmt.name}' points to String Pool literal ${obj.label} (interned & shared).`
              : `${stmt.varType} '${stmt.name}' allocates distinct Heap String ${obj.label} (bypasses String Pool).`;
          } else if (obj) {
            explain = `${stmt.varType} '${stmt.name}' holds reference to Heap ${obj.typeName} (${obj.label}).`;
          }
        }
        this.recordSnapshot(
          stmt.line,
          explain,
          [],
          false,
          undefined,
          false
        );
        return;
      }
      case 'if': {
        this.clearUpdates();
        const c = this.evalExpr(stmt.cond);
        const ok = c.kind === 'prim' ? Boolean(c.value) : c.kind !== 'null';
        this.recordSnapshot(stmt.line, `if condition -> ${ok}.`, [], false, undefined, false);
        if (ok) this.execStmt(stmt.thenBranch);
        else if (stmt.elseBranch) this.execStmt(stmt.elseBranch);
        return;
      }
      case 'while': {
        while (true) {
          this.guard(stmt.line);
          this.clearUpdates();
          const c = this.evalExpr(stmt.cond);
          const ok = c.kind === 'prim' ? Boolean(c.value) : c.kind !== 'null';
          this.recordSnapshot(stmt.line, `while condition -> ${ok}.`, [], false, undefined, false);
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
          const ok = stmt.cond ? Boolean((this.evalExpr(stmt.cond) as { value?: unknown }).value) : true;
          this.recordSnapshot(stmt.line, `for condition -> ${ok}.`, [], false, undefined, false);
          if (!ok) break;
          this.execStmt(stmt.body);
          if (stmt.update) this.evalExpr(stmt.update);
        }
        return;
      }
      case 'return': {
        this.clearUpdates();
        const v: JVal = stmt.value ? this.evalExpr(stmt.value) : { kind: 'prim', type: 'void', value: 0 };
        throw new JReturn(v, stmt.line);
      }
      case 'expr': {
        this.clearUpdates();
        const res = this.evalExpr(stmt.expr);
        const txt = (this.sourceLines[stmt.line - 1] ?? '').trim();
        this.recordSnapshot(
          stmt.line,
          txt.includes('System.out.') ? 'Printed output to stdout.' : `Executed ${txt} (${this.formatVal(res)}).`,
          [],
          false,
          undefined,
          false
        );
        return;
      }
    }
  }

  private evalExpr(expr: JExpr): JVal {
    switch (expr.kind) {
      case 'lit':
        if (expr.valType === 'null') return { kind: 'null' };
        if (expr.valType === 'String') return { kind: 'ref', objectId: this.internString(String(expr.value)) };
        return { kind: 'prim', type: expr.valType, value: expr.value as number | boolean | string };

      case 'this': {
        const tid = this.curFrame().thisObjectId;
        if (!tid) throw new JError("'this' cannot be referenced in static context", expr.line);
        return { kind: 'ref', objectId: tid };
      }

      case 'ident': {
        const v = this.curFrame().vars.get(expr.name);
        if (!v) throw new JError(`Cannot find symbol '${expr.name}'`, expr.line);
        return v.value;
      }

      case 'arrInit':
        return { kind: 'ref', objectId: this.allocArray('Object', expr.items.map((it) => this.evalExpr(it))) };

      case 'newArr': {
        if (expr.initList) {
          return { kind: 'ref', objectId: this.allocArray(expr.elemType, expr.initList.map((it) => this.evalExpr(it))) };
        }
        const sz = expr.sizeExpr ? Math.max(0, Math.min(64, Number((this.evalExpr(expr.sizeExpr) as { value?: number }).value ?? 0))) : 0;
        const items = Array.from({ length: sz }, () => this.defaultVal(expr.elemType));
        return { kind: 'ref', objectId: this.allocArray(expr.elemType, items) };
      }

      case 'newObj': {
        if (expr.className === 'String') {
          const arg = expr.args[0] ? this.formatPrint(this.evalExpr(expr.args[0])) : '';
          return { kind: 'ref', objectId: this.allocString(arg, false) };
        }
        if (expr.className === 'Scanner') {
          for (const a of expr.args) this.evalExpr(a);
          return { kind: 'ref', objectId: this.allocInstance('Scanner') };
        }
        const objId = this.allocInstance(expr.className);
        const cls = this.classes.get(expr.className);
        if (cls && cls.constructors.length > 0) {
          const ctor = cls.constructors.find((c) => c.params.length === expr.args.length) ?? cls.constructors[0];
          const args = expr.args.map((a) => this.evalExpr(a));
          const frame: JFrame = {
            id: `jframe_${this.nextFrameSeq++}`,
            name: `new ${expr.className}()`,
            thisObjectId: objId,
            vars: new Map(),
          };
          for (let i = 0; i < ctor.params.length; i++) {
            frame.vars.set(ctor.params[i].name, {
              id: `jvar_${this.nextVarSeq++}`,
              type: ctor.params[i].type,
              value: args[i] ?? { kind: 'null' },
              justUpdated: true,
            });
          }
          this.stackFrames.push(frame);
          this.recordSnapshot(ctor.line, `Invoked constructor ${expr.className}().`, [], false, undefined, false);
          try {
            this.execBlock(ctor.body);
          } catch (sig) {
            if (!(sig instanceof JReturn)) throw sig;
          }
          this.stackFrames.pop();
        }
        return { kind: 'ref', objectId: objId };
      }

      case 'member': {
        if (expr.target.kind === 'ident' && expr.target.name === 'System' && expr.name === 'in') {
          return { kind: 'prim', type: 'void', value: 0 };
        }
        const target = this.evalExpr(expr.target);
        if (target.kind === 'null') throw new JError('NullPointerException', expr.line);
        if (target.kind === 'ref') {
          const obj = this.heapObjects.get(target.objectId);
          if (obj?.kind === 'array' && expr.name === 'length') {
            return { kind: 'prim', type: 'int', value: obj.arrItems!.length };
          }
          if (obj?.kind === 'instance') {
            const val = obj.fields!.get(expr.name);
            if (val !== undefined) return val;
          }
        }
        throw new JError(`Cannot access member '.${expr.name}'`, expr.line);
      }

      case 'index': {
        const target = this.evalExpr(expr.target);
        const idxVal = this.evalExpr(expr.index);
        if (target.kind !== 'ref') throw new JError('NullPointerException', expr.line);
        const obj = this.heapObjects.get(target.objectId);
        const idx = Number((idxVal as { value?: number }).value ?? 0);
        if (!obj || obj.kind !== 'array' || idx < 0 || idx >= obj.arrItems!.length) {
          throw new JError(`ArrayIndexOutOfBoundsException: ${idx}`, expr.line);
        }
        return obj.arrItems![idx];
      }

      case 'assign': {
        const rhs = this.evalExpr(expr.value);
        if (expr.target.kind === 'ident') {
          const entry = this.curFrame().vars.get(expr.target.name);
          if (!entry) throw new JError(`Cannot find symbol '${expr.target.name}'`, expr.line);
          const next = expr.op === '=' ? rhs : this.applyBin(expr.op.slice(0, -1), entry.value, rhs, expr.line);
          entry.value = next;
          entry.justUpdated = true;
          return next;
        }
        if (expr.target.kind === 'member') {
          const targetObj = this.evalExpr(expr.target.target);
          if (targetObj.kind !== 'ref') throw new JError('NullPointerException', expr.line);
          const obj = this.heapObjects.get(targetObj.objectId);
          if (!obj || obj.kind !== 'instance') throw new JError('Not an object instance', expr.line);
          const cur = obj.fields!.get(expr.target.name) ?? { kind: 'null' as const };
          const next = expr.op === '=' ? rhs : this.applyBin(expr.op.slice(0, -1), cur, rhs, expr.line);
          obj.fields!.set(expr.target.name, next);
          this.markHeapUpdated(obj);
          return next;
        }
        if (expr.target.kind === 'index') {
          const targetObj = this.evalExpr(expr.target.target);
          const idx = Number((this.evalExpr(expr.target.index) as { value?: number }).value ?? 0);
          if (targetObj.kind !== 'ref') throw new JError('NullPointerException', expr.line);
          const obj = this.heapObjects.get(targetObj.objectId);
          if (!obj || obj.kind !== 'array' || idx < 0 || idx >= obj.arrItems!.length) {
            throw new JError(`ArrayIndexOutOfBoundsException: ${idx}`, expr.line);
          }
          const next = expr.op === '=' ? rhs : this.applyBin(expr.op.slice(0, -1), obj.arrItems![idx], rhs, expr.line);
          obj.arrItems![idx] = next;
          this.markHeapUpdated(obj);
          return next;
        }
        throw new JError('Invalid assignment target', expr.line);
      }

      case 'unary': {
        if (expr.op === '++pre' || expr.op === '--pre') {
          const delta = expr.op === '++pre' ? 1 : -1;
          return this.evalExpr({
            kind: 'assign',
            op: delta > 0 ? '+=' : '-=',
            target: expr.operand,
            value: { kind: 'lit', valType: 'int', value: 1, line: expr.line },
            line: expr.line,
          });
        }
        const v = this.evalExpr(expr.operand);
        if (expr.op === '!') return { kind: 'prim', type: 'boolean', value: !(v as { value?: unknown }).value };
        if (expr.op === '-') return { kind: 'prim', type: 'int', value: -Number((v as { value?: number }).value ?? 0) };
        return v;
      }

      case 'postfix': {
        const cur = this.evalExpr(expr.operand);
        this.evalExpr({
          kind: 'assign',
          op: expr.op === '++' ? '+=' : '-=',
          target: expr.operand,
          value: { kind: 'lit', valType: 'int', value: 1, line: expr.line },
          line: expr.line,
        });
        return cur;
      }

      case 'binary': {
        if (expr.op === '&&') {
          const l = this.evalExpr(expr.left);
          if (!(l as { value?: unknown }).value) return { kind: 'prim', type: 'boolean', value: false };
          return { kind: 'prim', type: 'boolean', value: Boolean((this.evalExpr(expr.right) as { value?: unknown }).value) };
        }
        if (expr.op === '||') {
          const l = this.evalExpr(expr.left);
          if ((l as { value?: unknown }).value) return { kind: 'prim', type: 'boolean', value: true };
          return { kind: 'prim', type: 'boolean', value: Boolean((this.evalExpr(expr.right) as { value?: unknown }).value) };
        }
        return this.applyBin(expr.op, this.evalExpr(expr.left), this.evalExpr(expr.right), expr.line);
      }

      case 'call': {
        // System.out.println / System.out.print
        if (
          expr.callee.kind === 'member' &&
          expr.callee.target.kind === 'member' &&
          expr.callee.target.target.kind === 'ident' &&
          expr.callee.target.target.name === 'System' &&
          expr.callee.target.name === 'out'
        ) {
          const text = expr.args.map((a) => this.formatPrint(this.evalExpr(a))).join('');
          this.stdoutBuffer.append(expr.callee.name === 'println' ? text + '\n' : text);
          return { kind: 'prim', type: 'void', value: 0 };
        }

        // Method call on object (e.g. s1.equals(s3) or instance method)
        if (expr.callee.kind === 'member') {
          const targetVal = this.evalExpr(expr.callee.target);
          const methodName = expr.callee.name;
          const args = expr.args.map((a) => this.evalExpr(a));
          if (targetVal.kind === 'null') throw new JError('NullPointerException', expr.line);
          if (targetVal.kind === 'ref') {
            const obj = this.heapObjects.get(targetVal.objectId);
            if (obj?.kind === 'string' && methodName === 'equals') {
              const other = args[0]?.kind === 'ref' ? this.heapObjects.get(args[0].objectId) : undefined;
              return { kind: 'prim', type: 'boolean', value: other?.kind === 'string' && obj.strValue === other.strValue };
            }
            if (obj?.kind === 'string' && methodName === 'length') {
              return { kind: 'prim', type: 'int', value: obj.strValue?.length ?? 0 };
            }
            if (obj?.kind === 'instance' && obj.typeName === 'Scanner') {
              if (methodName === 'nextInt') {
                const v = this.stdin.readInt();
                if (v === null) throw new NeedsInputSignal(expr.line, 'Scanner.nextInt()', 'int');
                return { kind: 'prim', type: 'int', value: v };
              }
              if (methodName === 'nextDouble' || methodName === 'nextFloat') {
                const v = this.stdin.readFloat();
                if (v === null) {
                  throw new NeedsInputSignal(expr.line, `Scanner.${methodName}()`, methodName === 'nextFloat' ? 'float' : 'double');
                }
                return { kind: 'prim', type: 'double', value: v };
              }
              if (methodName === 'next') {
                const tok = this.stdin.readToken();
                if (tok === null) throw new NeedsInputSignal(expr.line, 'Scanner.next()', 'String');
                return { kind: 'ref', objectId: this.allocString(tok, false) };
              }
              if (methodName === 'nextLine') {
                const lineVal = this.stdin.readLine();
                if (lineVal === null) throw new NeedsInputSignal(expr.line, 'Scanner.nextLine()', 'String');
                return { kind: 'ref', objectId: this.allocString(lineVal, false) };
              }
              if (methodName === 'close') {
                return { kind: 'prim', type: 'void', value: 0 };
              }
            }
            if (obj?.kind === 'instance') {
              const cls = this.classes.get(obj.typeName);
              const m = cls?.methods.get(methodName);
              if (m) {
                return this.invokeMethod(m, args, obj.id, expr.line);
              }
            }
          }
          throw new JError(`Cannot resolve method '${methodName}'`, expr.line);
        }

        if (expr.callee.kind === 'ident') {
          const mName = expr.callee.name;
          const m = this.mainClass?.methods.get(mName);
          if (!m) throw new JError(`Cannot resolve method '${mName}'`, expr.line);
          const args = expr.args.map((a) => this.evalExpr(a));
          return this.invokeMethod(m, args, this.curFrame().thisObjectId, expr.line);
        }

        throw new JError('Invalid call expression', expr.line);
      }
    }
  }

  private invokeMethod(m: JMethod, args: JVal[], thisObjId: string | undefined, callLine: number): JVal {
    const newFrame: JFrame = {
      id: `jframe_${this.nextFrameSeq++}`,
      name: `${m.name}(${args.map((a) => this.formatPrint(a)).join(', ')})`,
      thisObjectId: thisObjId,
      vars: new Map(),
    };
    for (let i = 0; i < m.params.length; i++) {
      newFrame.vars.set(m.params[i].name, {
        id: `jvar_${this.nextVarSeq++}`,
        type: m.params[i].type,
        value: args[i] ?? this.defaultVal(m.params[i].type),
        justUpdated: true,
      });
    }
    this.stackFrames.push(newFrame);
    this.recordSnapshot(m.line, `Called ${m.name}() — pushed JVM stack frame.`, [], false, undefined, false);

    let retVal: JVal = { kind: 'prim', type: 'void', value: 0 };
    try {
      this.execBlock(m.body);
    } catch (sig) {
      if (sig instanceof JReturn) {
        retVal = sig.value;
      } else {
        throw sig;
      }
    }
    this.stackFrames.pop();
    this.recordSnapshot(callLine, `Returned from ${m.name}() — popped JVM stack frame.`, [], false, undefined, false);
    return retVal;
  }

  private applyBin(op: string, l: JVal, r: JVal, line: number): JVal {
    if (op === '+' && ((l.kind === 'ref' && this.heapObjects.get(l.objectId)?.kind === 'string') || (r.kind === 'ref' && this.heapObjects.get(r.objectId)?.kind === 'string'))) {
      const combined = this.formatPrint(l) + this.formatPrint(r);
      return { kind: 'ref', objectId: this.internString(combined) };
    }
    if (op === '==' || op === '!=') {
      let eq = false;
      if (l.kind === 'null' && r.kind === 'null') eq = true;
      else if (l.kind === 'ref' && r.kind === 'ref') eq = l.objectId === r.objectId;
      else if (l.kind === 'prim' && r.kind === 'prim') eq = l.value === r.value;
      return { kind: 'prim', type: 'boolean', value: op === '==' ? eq : !eq };
    }
    if (l.kind === 'prim' && r.kind === 'prim') {
      const a = Number(l.value);
      const b = Number(r.value);
      const isDouble = l.type === 'double' || r.type === 'double';
      switch (op) {
        case '+': return { kind: 'prim', type: isDouble ? 'double' : 'int', value: a + b };
        case '-': return { kind: 'prim', type: isDouble ? 'double' : 'int', value: a - b };
        case '*': return { kind: 'prim', type: isDouble ? 'double' : 'int', value: a * b };
        case '/':
          if (b === 0) throw new JError('ArithmeticException: / by zero', line);
          return { kind: 'prim', type: isDouble ? 'double' : 'int', value: isDouble ? a / b : Math.trunc(a / b) };
        case '%': return { kind: 'prim', type: 'int', value: Math.trunc(a) % Math.trunc(b) };
        case '<': return { kind: 'prim', type: 'boolean', value: a < b };
        case '>': return { kind: 'prim', type: 'boolean', value: a > b };
        case '<=': return { kind: 'prim', type: 'boolean', value: a <= b };
        case '>=': return { kind: 'prim', type: 'boolean', value: a >= b };
      }
    }
    throw new JError(`Operator '${op}' cannot be applied`, line);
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
      if (f.thisObjectId) {
        refCounts.set(f.thisObjectId, (refCounts.get(f.thisObjectId) ?? 0) + 1);
      }
      for (const v of f.vars.values()) {
        if (v.value.kind === 'ref') {
          refCounts.set(v.value.objectId, (refCounts.get(v.value.objectId) ?? 0) + 1);
        }
      }
    }
    for (const obj of this.heapObjects.values()) {
      if ((refCounts.get(obj.id) ?? 0) === 0) continue;
      if (obj.kind === 'array') {
        for (const it of obj.arrItems ?? []) {
          if (it.kind === 'ref') refCounts.set(it.objectId, (refCounts.get(it.objectId) ?? 0) + 1);
        }
      } else if (obj.kind === 'instance') {
        for (const fv of obj.fields?.values() ?? []) {
          if (fv.kind === 'ref') refCounts.set(fv.objectId, (refCounts.get(fv.objectId) ?? 0) + 1);
        }
      }
    }

    const stackFrames: StackFrameSnapshot[] = this.stackFrames.map((f) => {
      const variables: StackVariable[] = [];
      if (f.thisObjectId && this.heapObjects.has(f.thisObjectId)) {
        const thisObj = this.heapObjects.get(f.thisObjectId)!;
        const thisVarId = `jthis_${f.id}`;
        arrows.push({
          id: `jarr_${thisVarId}`,
          fromVarId: thisVarId,
          fromVarName: 'this',
          fromAddress: 'this',
          toAddress: thisObj.label,
          toTargetId: thisObj.id,
          kind: 'object',
        });
        variables.push({
          id: thisVarId,
          name: 'this',
          type: thisObj.typeName,
          address: `JVM Heap ${thisObj.label}`,
          value: 'ref →',
          rawValue: thisObj.id,
          initialized: true,
          isPointer: true,
          isReference: false,
          pointerTargetStatus: 'heap',
          targetObjectId: thisObj.id,
          frameId: f.id,
          scopeDepth: 0,
        });
      }
      for (const [name, v] of f.vars.entries()) {
        const isRef = v.value.kind === 'ref';
        const isNull = v.value.kind === 'null';
        const targetId = v.value.kind === 'ref' ? v.value.objectId : null;
        const targetObj = targetId ? this.heapObjects.get(targetId) : undefined;
        if (isRef && targetId) {
          arrows.push({
            id: `jarr_${v.id}`,
            fromVarId: v.id,
            fromVarName: name,
            fromAddress: name,
            toAddress: targetObj?.label ?? targetId,
            toTargetId: targetId,
            kind: 'object',
          });
        } else if (isNull) {
          arrows.push({
            id: `jarr_${v.id}`,
            fromVarId: v.id,
            fromVarName: name,
            fromAddress: name,
            toAddress: null,
            toTargetId: null,
            kind: 'null',
            label: 'null',
          });
        }

        const addrLabel = isRef
          ? targetObj?.kind === 'string' && targetObj.pooled
            ? `String Pool ${targetObj.label}`
            : `JVM Heap ${targetObj?.label ?? 'ref'}`
          : 'JVM stack';

        variables.push({
          id: v.id,
          name,
          type: v.type,
          address: addrLabel,
          value: isRef ? 'ref →' : isNull ? 'null' : String((v.value as { value: unknown }).value),
          rawValue: v.value.kind === 'null' ? null : v.value.kind === 'ref' ? v.value.objectId : v.value.value,
          initialized: true,
          isPointer: isRef || isNull,
          isReference: false,
          pointerTargetStatus: isNull ? 'null' : isRef ? 'heap' : 'none',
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
      if (rc === 0) continue;
      if (obj.kind === 'string') {
        let entries = obj.cachedEntries;
        if (!entries) {
          entries = [{ key: 'value', value: `"${obj.strValue}"` }];
          Object.freeze(entries);
          obj.cachedEntries = entries;
        }
        const cached = obj.cachedSnapshot;
        if (
          cached &&
          cached.entries === entries &&
          cached.refCount === rc &&
          cached.justUpdated === obj.justUpdated
        ) {
          heapObjects.push(cached);
        } else {
          const snap: HeapObjectSnapshot = {
            id: obj.id,
            label: obj.label,
            typeName: obj.typeName,
            kind: 'string',
            pooled: obj.pooled,
            isMutable: false,
            refCount: rc,
            justUpdated: obj.justUpdated,
            scalarPreview: `"${obj.strValue}"`,
            entries,
          };
          Object.freeze(snap);
          obj.cachedSnapshot = snap;
          heapObjects.push(snap);
        }
      } else if (obj.kind === 'array') {
        let entries = obj.cachedEntries;
        if (!entries) {
          entries = obj.arrItems!.map((it, idx) => ({
            key: `[${idx}]`,
            value: this.formatVal(it),
            isRef: it.kind === 'ref',
            targetObjectId: it.kind === 'ref' ? it.objectId : undefined,
          }));
          Object.freeze(entries);
          obj.cachedEntries = entries;
        }
        const cached = obj.cachedSnapshot;
        if (
          cached &&
          cached.entries === entries &&
          cached.refCount === rc &&
          cached.justUpdated === obj.justUpdated
        ) {
          heapObjects.push(cached);
        } else {
          const snap: HeapObjectSnapshot = {
            id: obj.id,
            label: obj.label,
            typeName: obj.typeName,
            kind: 'array',
            isMutable: true,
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
          entries = Array.from(obj.fields!.entries()).map(([k, fv]) => ({
            key: k,
            value: this.formatVal(fv),
            isRef: fv.kind === 'ref',
            targetObjectId: fv.kind === 'ref' ? fv.objectId : undefined,
          }));
          Object.freeze(entries);
          obj.cachedEntries = entries;
        }
        const cached = obj.cachedSnapshot;
        if (
          cached &&
          cached.entries === entries &&
          cached.refCount === rc &&
          cached.justUpdated === obj.justUpdated
        ) {
          heapObjects.push(cached);
        } else {
          const snap: HeapObjectSnapshot = {
            id: obj.id,
            label: obj.label,
            typeName: obj.typeName,
            kind: 'instance',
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
      language: 'java',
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

export function traceJavaVisualizer(source: string, stdin = ''): VisualizerTraceResult {
  try {
    const tokens = tokenizeJava(source);
    const { classes, topStmts } = new JParser(tokens).parseProgram();
    const tracer = new JavaTracer(source, classes, stdin);
    return tracer.run(topStmts);
  } catch (err) {
    const line = err instanceof JError ? err.line : 1;
    const message = err instanceof Error ? err.message : String(err);
    const diag: Diagnostic = {
      id: 'java_err',
      line,
      code: 'SYNTAX_ERROR',
      severity: 'fatal',
      title: 'Java Parse Error',
      message: `Line ${line} — ${message}`,
    };
    return {
      parseError: diag,
      frames: [
        {
          language: 'java',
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
