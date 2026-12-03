import { BaseType, CppType } from '../types';
import { Token, tokenize } from './tokenizer';

export type Expr =
  | { kind: 'literal'; valueType: 'int' | 'float' | 'char' | 'bool' | 'string' | 'null'; value: number | boolean | string | null; line: number }
  | { kind: 'ident'; name: string; line: number }
  | { kind: 'unary'; op: '&' | '*' | '-' | '+' | '!' | '~' | '++pre' | '--pre'; operand: Expr; line: number }
  | { kind: 'postfix'; op: '++' | '--'; operand: Expr; line: number }
  | { kind: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'ternary'; cond: Expr; whenTrue: Expr; whenFalse: Expr; line: number }
  | { kind: 'assign'; op: '=' | '+=' | '-=' | '*=' | '/=' | '%='; target: Expr; value: Expr; line: number }
  | { kind: 'index'; target: Expr; index: Expr; line: number }
  | { kind: 'call'; callee: string; args: Expr[]; line: number }
  | { kind: 'memberCall'; target: Expr; method: string; args: Expr[]; line: number }
  | { kind: 'cast'; targetType: CppType; operand: Expr; line: number }
  | {
      kind: 'new';
      allocType: CppType;
      isArray: boolean;
      arraySizeExpr?: Expr;
      initExpr?: Expr;
      initList?: Expr[];
      zeroInit?: boolean;
      line: number;
    }
  | { kind: 'sizeof'; targetType?: CppType; targetExpr?: Expr; line: number }
  | { kind: 'endl'; line: number }
  | { kind: 'boolalpha'; line: number };

export interface ParamDecl {
  type: CppType;
  name: string;
  line: number;
}

export interface VarDeclarator {
  name: string;
  type: CppType;
  init?: Expr;
  initList?: Expr[];
  stackArraySize?: Expr;
  line: number;
}

export interface SwitchCaseClause {
  value?: Expr;
  isDefault?: boolean;
  body: Stmt[];
  line: number;
}

export type Stmt =
  | { kind: 'block'; body: Stmt[]; line: number; endLine: number }
  | { kind: 'varDecl'; declarators: VarDeclarator[]; line: number }
  | { kind: 'delete'; isArray: boolean; target: Expr; line: number }
  | { kind: 'cout'; items: Expr[]; line: number }
  | { kind: 'cin'; targets: Expr[]; line: number }
  | { kind: 'getline'; target: Expr; line: number }
  | { kind: 'cinIgnore'; line: number }
  | { kind: 'return'; value?: Expr; line: number }
  | { kind: 'if'; cond: Expr; thenBranch: Stmt; elseBranch?: Stmt; line: number }
  | { kind: 'while'; cond: Expr; body: Stmt; line: number }
  | { kind: 'doWhile'; body: Stmt; cond: Expr; line: number }
  | { kind: 'for'; init?: Stmt; cond?: Expr; update?: Expr[]; body: Stmt; line: number }
  | { kind: 'switch'; expr: Expr; cases: SwitchCaseClause[]; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number }
  | { kind: 'expr'; expr: Expr; line: number }
  | { kind: 'empty'; line: number };

export interface FunctionDef {
  name: string;
  returnType: CppType;
  params: ParamDecl[];
  body: Extract<Stmt, { kind: 'block' }>;
  line: number;
}

export interface ProgramAST {
  functions: FunctionDef[];
  topLevelStmts: Stmt[];
}

export class ParseError extends Error {
  line: number;
  col: number;
  constructor(message: string, line: number, col: number) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

const BASE_TYPES = new Set<string>(['int', 'float', 'double', 'char', 'bool', 'string', 'void']);
const INT_MODIFIERS = new Set<string>(['long', 'short', 'unsigned', 'signed']);

export function formatCppType(t: CppType): string {
  const ptrs = '*'.repeat(t.pointerDepth);
  const ref = t.isReference ? '&' : '';
  const arr = t.isArray && t.arraySize !== undefined ? `[${t.arraySize}]` : '';
  return `${t.base}${ptrs}${ref}${arr}`;
}

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private prev(): Token {
    return this.tokens[Math.max(0, this.pos - 1)];
  }

  private isEOF(): boolean {
    return this.peek().type === 'EOF';
  }

  private advance(): Token {
    const t = this.peek();
    if (!this.isEOF()) this.pos++;
    return t;
  }

  private check(value: string, type?: Token['type']): boolean {
    const t = this.peek();
    if (type) return t.type === type && t.value === value;
    if (t.type === 'STRING' || t.type === 'CHAR' || t.type === 'NUMBER') return false;
    return t.value === value;
  }

  private match(value: string, type?: Token['type']): boolean {
    if (this.check(value, type)) {
      this.advance();
      return true;
    }
    return false;
  }

  private expect(value: string, message?: string): Token {
    if (this.check(value)) {
      return this.advance();
    }
    const t = this.peek();
    throw new ParseError(
      message ?? `Expected '${value}', found '${t.value || 'EOF'}'`,
      t.line,
      t.col
    );
  }

  private getTypeSpanLength(offset = 0): number {
    let idx = offset;
    if (this.peek(idx).value === 'const') idx++;
    if (this.peek(idx).value === 'std' && this.peek(idx + 1).value === '::' && this.peek(idx + 2).value === 'string') {
      return idx + 3 - offset;
    }
    let hasMod = false;
    while (INT_MODIFIERS.has(this.peek(idx).value)) {
      hasMod = true;
      idx++;
    }
    if (BASE_TYPES.has(this.peek(idx).value)) {
      return idx + 1 - offset;
    }
    return hasMod ? idx - offset : 0;
  }

  private isBaseTypeStart(offset = 0): boolean {
    return this.getTypeSpanLength(offset) > 0;
  }

  private parseBaseType(): BaseType {
    if (this.check('const')) this.advance();
    if (this.check('std') && this.peek(1).value === '::' && this.peek(2).value === 'string') {
      this.advance();
      this.advance();
      this.advance();
      return 'string';
    }
    let hasMod = false;
    while (INT_MODIFIERS.has(this.peek().value)) {
      hasMod = true;
      this.advance();
    }
    const t = this.peek();
    if (BASE_TYPES.has(t.value)) {
      this.advance();
      return t.value as BaseType;
    }
    if (hasMod) {
      return 'int';
    }
    throw new ParseError(`Expected type name, found '${t.value}'`, t.line, t.col);
  }

  private parsePointerAndRefModifiers(base: BaseType): CppType {
    let pointerDepth = 0;
    while (this.match('*')) {
      pointerDepth++;
    }
    const isReference = this.match('&');
    return { base, pointerDepth, isReference };
  }

  private looksLikeFunctionDef(): boolean {
    const span = this.getTypeSpanLength(0);
    if (span === 0) return false;
    let idx = span;
    while (this.peek(idx).value === '*' || this.peek(idx).value === '&') idx++;
    if (this.peek(idx).type !== 'IDENT') return false;
    idx++;
    return this.peek(idx).value === '(';
  }

  private looksLikeCast(): boolean {
    if (!this.check('(')) return false;
    const span = this.getTypeSpanLength(1);
    if (span === 0) return false;
    let idx = 1 + span;
    while (this.peek(idx).value === '*' || this.peek(idx).value === '&') idx++;
    return this.peek(idx).value === ')';
  }

  parseProgram(): ProgramAST {
    const functions: FunctionDef[] = [];
    const topLevelStmts: Stmt[] = [];

    while (!this.isEOF()) {
      if (this.check('using')) {
        this.advance();
        while (!this.isEOF() && !this.check(';')) {
          this.advance();
        }
        this.expect(';', "Expected ';' after using directive");
        continue;
      }

      if (this.looksLikeFunctionDef()) {
        const fn = this.parseFunctionDef();
        if (fn) functions.push(fn);
      } else {
        topLevelStmts.push(this.parseStatement());
      }
    }

    return { functions, topLevelStmts };
  }

  private parseFunctionDef(): FunctionDef | null {
    const startLine = this.peek().line;
    const base = this.parseBaseType();
    const returnType = this.parsePointerAndRefModifiers(base);
    const nameTok = this.peek();
    if (nameTok.type !== 'IDENT') {
      throw new ParseError(`Expected function name, found '${nameTok.value}'`, nameTok.line, nameTok.col);
    }
    this.advance();
    this.expect('(', "Expected '(' after function name");

    const params: ParamDecl[] = [];
    if (!this.check(')')) {
      do {
        if (this.check('void') && this.peek(1).value === ')') {
          this.advance();
          break;
        }
        const pLine = this.peek().line;
        const pBase = this.parseBaseType();
        const pType = this.parsePointerAndRefModifiers(pBase);
        let paramName = '';
        if (this.peek().type === 'IDENT') {
          paramName = this.advance().value;
        } else if (!this.check(',') && !this.check(')') && !this.check('[')) {
          const pNameTok = this.peek();
          throw new ParseError(`Expected parameter name, found '${pNameTok.value}'`, pNameTok.line, pNameTok.col);
        }
        while (this.match('[')) {
          if (!this.check(']')) {
            this.parseExpression();
          }
          this.expect(']', "Expected ']' in array parameter");
          pType.pointerDepth = Math.max(1, pType.pointerDepth);
        }
        if (paramName) {
          params.push({ type: pType, name: paramName, line: pLine });
        }
      } while (this.match(','));
    }
    this.expect(')', "Expected ')' after parameters");
    if (this.match(';')) {
      return null;
    }
    const body = this.parseBlock();
    return { name: nameTok.value, returnType, params, body, line: startLine };
  }

  private parseBlock(): Extract<Stmt, { kind: 'block' }> {
    const openTok = this.expect('{', "Expected '{'");
    const body: Stmt[] = [];
    while (!this.isEOF() && !this.check('}')) {
      body.push(this.parseStatement());
    }
    const closeTok = this.expect('}', "Expected '}'");
    return { kind: 'block', body, line: openTok.line, endLine: closeTok.line };
  }

  private parseStatement(): Stmt {
    if (this.match(';')) {
      return { kind: 'empty', line: this.prev().line };
    }
    if (this.check('{')) {
      return this.parseBlock();
    }
    if (this.check('if')) {
      return this.parseIf();
    }
    if (this.check('while')) {
      return this.parseWhile();
    }
    if (this.check('do')) {
      return this.parseDoWhile();
    }
    if (this.check('for')) {
      return this.parseFor();
    }
    if (this.check('switch')) {
      return this.parseSwitch();
    }
    if (this.match('break')) {
      const line = this.prev().line;
      this.expect(';', "Expected ';' after break");
      return { kind: 'break', line };
    }
    if (this.match('continue')) {
      const line = this.prev().line;
      this.expect(';', "Expected ';' after continue");
      return { kind: 'continue', line };
    }
    if (this.check('return')) {
      return this.parseReturn();
    }
    if (this.check('delete')) {
      return this.parseDelete();
    }
    if (this.isCoutStatement()) {
      return this.parseCout();
    }
    if (this.isCinStatement()) {
      return this.parseCin();
    }
    if (this.isGetlineStatement()) {
      return this.parseGetline();
    }
    if (this.isBaseTypeStart()) {
      const decl = this.parseVarDecl();
      this.expect(';', "Expected ';' after variable declaration");
      return decl;
    }

    const line = this.peek().line;
    const expr = this.parseExpression();
    this.expect(';', "Expected ';' after expression");
    return { kind: 'expr', expr, line };
  }

  private parseIf(): Stmt {
    const tok = this.advance();
    this.expect('(', "Expected '(' after 'if'");
    const cond = this.parseExpression();
    this.expect(')', "Expected ')' after if condition");
    const thenBranch = this.parseStatement();
    let elseBranch: Stmt | undefined;
    if (this.match('else')) {
      elseBranch = this.parseStatement();
    }
    return { kind: 'if', cond, thenBranch, elseBranch, line: tok.line };
  }

  private parseWhile(): Stmt {
    const tok = this.advance();
    this.expect('(', "Expected '(' after 'while'");
    const cond = this.parseExpression();
    this.expect(')', "Expected ')' after while condition");
    const body = this.parseStatement();
    return { kind: 'while', cond, body, line: tok.line };
  }

  private parseDoWhile(): Stmt {
    const tok = this.advance();
    const body = this.parseStatement();
    this.expect('while', "Expected 'while' after do-while body");
    this.expect('(', "Expected '(' after 'while'");
    const cond = this.parseExpression();
    this.expect(')', "Expected ')' after do-while condition");
    this.expect(';', "Expected ';' after do-while statement");
    return { kind: 'doWhile', body, cond, line: tok.line };
  }

  private parseSwitch(): Stmt {
    const tok = this.advance();
    this.expect('(', "Expected '(' after 'switch'");
    const expr = this.parseExpression();
    this.expect(')', "Expected ')' after switch expression");
    this.expect('{', "Expected '{' to open switch body");

    const cases: SwitchCaseClause[] = [];
    while (!this.isEOF() && !this.check('}')) {
      if (this.match('case')) {
        const line = this.prev().line;
        const value = this.parseExpression();
        this.expect(':', "Expected ':' after case label");
        const body: Stmt[] = [];
        while (!this.isEOF() && !this.check('case') && !this.check('default') && !this.check('}')) {
          body.push(this.parseStatement());
        }
        cases.push({ value, body, line });
      } else if (this.match('default')) {
        const line = this.prev().line;
        this.expect(':', "Expected ':' after default");
        const body: Stmt[] = [];
        while (!this.isEOF() && !this.check('case') && !this.check('default') && !this.check('}')) {
          body.push(this.parseStatement());
        }
        cases.push({ isDefault: true, body, line });
      } else {
        const unexpected = this.peek();
        throw new ParseError(
          `Expected 'case' or 'default' inside switch, found '${unexpected.value || 'EOF'}'`,
          unexpected.line,
          unexpected.col
        );
      }
    }
    this.expect('}', "Expected '}' to close switch body");
    return { kind: 'switch', expr, cases, line: tok.line };
  }

  private parseFor(): Stmt {
    const tok = this.advance();
    this.expect('(', "Expected '(' after 'for'");
    let init: Stmt | undefined;
    if (!this.check(';')) {
      if (this.isBaseTypeStart()) {
        init = this.parseVarDecl();
      } else {
        const line = this.peek().line;
        init = { kind: 'expr', expr: this.parseExpression(), line };
      }
    }
    this.expect(';', "Expected ';' after for-loop initializer");

    let cond: Expr | undefined;
    if (!this.check(';')) {
      cond = this.parseExpression();
    }
    this.expect(';', "Expected ';' after for-loop condition");

    let update: Expr[] | undefined;
    if (!this.check(')')) {
      update = [];
      do {
        update.push(this.parseExpression());
      } while (this.match(','));
    }
    this.expect(')', "Expected ')' after for-loop clauses");
    const body = this.parseStatement();
    return { kind: 'for', init, cond, update, body, line: tok.line };
  }

  private parseReturn(): Stmt {
    const tok = this.advance();
    let value: Expr | undefined;
    if (!this.check(';')) {
      value = this.parseExpression();
    }
    this.expect(';', "Expected ';' after return statement");
    return { kind: 'return', value, line: tok.line };
  }

  private parseDelete(): Stmt {
    const tok = this.advance();
    let isArray = false;
    if (this.match('[')) {
      this.expect(']', "Expected ']' in delete[]");
      isArray = true;
    }
    const target = this.parseExpression();
    this.expect(';', "Expected ';' after delete statement");
    return { kind: 'delete', isArray, target, line: tok.line };
  }

  private isCoutStatement(): boolean {
    if (this.check('cout')) return true;
    if (this.check('std') && this.peek(1).value === '::' && this.peek(2).value === 'cout') {
      return true;
    }
    return false;
  }

  private parseCout(): Stmt {
    const startLine = this.peek().line;
    if (this.match('std')) {
      this.expect('::', "Expected '::' after std");
    }
    this.expect('cout', "Expected 'cout'");
    const items: Expr[] = [];
    while (this.match('<<')) {
      items.push(this.parseShiftOperand());
    }
    if (items.length === 0) {
      throw new ParseError("Expected '<<' after cout", startLine, this.peek().col);
    }
    this.expect(';', "Expected ';' after cout statement");
    return { kind: 'cout', items, line: startLine };
  }

  private isCinStatement(): boolean {
    if (this.check('cin')) return true;
    if (this.check('std') && this.peek(1).value === '::' && this.peek(2).value === 'cin') {
      return true;
    }
    return false;
  }

  private parseCin(): Stmt {
    const startLine = this.peek().line;
    if (this.match('std')) {
      this.expect('::', "Expected '::' after std");
    }
    this.expect('cin', "Expected 'cin'");

    if (this.match('.')) {
      const methodTok = this.peek();
      if (methodTok.value === 'ignore') {
        this.advance();
        this.expect('(', "Expected '(' after cin.ignore");
        while (!this.isEOF() && !this.check(')')) {
          this.parseExpression();
          if (!this.match(',')) break;
        }
        this.expect(')', "Expected ')' after cin.ignore arguments");
        this.expect(';', "Expected ';' after cin.ignore()");
        return { kind: 'cinIgnore', line: startLine };
      }
      throw new ParseError(`Unsupported cin method '.${methodTok.value}'`, methodTok.line, methodTok.col);
    }

    const targets: Expr[] = [];
    while (this.match('>>')) {
      targets.push(this.parseUnary());
    }
    if (targets.length === 0) {
      throw new ParseError("Expected '>>' after cin", startLine, this.peek().col);
    }
    this.expect(';', "Expected ';' after cin statement");
    return { kind: 'cin', targets, line: startLine };
  }

  private isGetlineStatement(): boolean {
    if (this.check('getline')) return true;
    if (this.check('std') && this.peek(1).value === '::' && this.peek(2).value === 'getline') {
      return true;
    }
    return false;
  }

  private parseGetline(): Stmt {
    const startLine = this.peek().line;
    if (this.match('std')) {
      this.expect('::', "Expected '::' after std");
    }
    this.expect('getline', "Expected 'getline'");
    this.expect('(', "Expected '(' after getline");
    if (this.match('std')) {
      this.expect('::', "Expected '::' after std");
    }
    this.expect('cin', "Expected 'cin' as first argument of getline()");
    this.expect(',', "Expected ',' in getline(cin, var)");
    const target = this.parseUnary();
    this.expect(')', "Expected ')' after getline arguments");
    this.expect(';', "Expected ';' after getline statement");
    return { kind: 'getline', target, line: startLine };
  }

  private parseShiftOperand(): Expr {
    if (this.check('std') && this.peek(1).value === '::') {
      const line = this.peek().line;
      if (this.peek(2).value === 'endl') {
        this.advance();
        this.advance();
        this.advance();
        return { kind: 'endl', line };
      }
      if (this.peek(2).value === 'boolalpha') {
        this.advance();
        this.advance();
        this.advance();
        return { kind: 'boolalpha', line };
      }
    }
    if (this.match('endl')) {
      return { kind: 'endl', line: this.prev().line };
    }
    if (this.match('boolalpha')) {
      return { kind: 'boolalpha', line: this.prev().line };
    }
    return this.parseAssignment(true);
  }

  private parseVarDecl(): Extract<Stmt, { kind: 'varDecl' }> {
    const startLine = this.peek().line;
    const base = this.parseBaseType();
    const declarators: VarDeclarator[] = [];

    do {
      const declLine = this.peek().line;
      const type = this.parsePointerAndRefModifiers(base);
      const nameTok = this.peek();
      if (nameTok.type !== 'IDENT') {
        throw new ParseError(`Expected variable name, found '${nameTok.value}'`, nameTok.line, nameTok.col);
      }
      this.advance();

      let stackArraySize: Expr | undefined;
      if (this.match('[')) {
        if (!this.check(']')) {
          stackArraySize = this.parseExpression();
        }
        this.expect(']', "Expected ']' after array size");
      }

      let init: Expr | undefined;
      let initList: Expr[] | undefined;

      if (this.match('=')) {
        if (this.check('{')) {
          initList = this.parseBraceInitList();
        } else {
          init = this.parseAssignment();
        }
      } else if (this.check('(')) {
        this.advance();
        if (!this.check(')')) {
          init = this.parseExpression();
        }
        this.expect(')', "Expected ')' in direct initialization");
      } else if (this.check('{')) {
        const list = this.parseBraceInitList();
        if (stackArraySize || list.length > 1) {
          initList = list;
        } else if (list.length === 1) {
          init = list[0];
        }
      }

      declarators.push({
        name: nameTok.value,
        type,
        init,
        initList,
        stackArraySize,
        line: declLine,
      });
    } while (this.match(','));

    return { kind: 'varDecl', declarators, line: startLine };
  }

  private parseBraceInitList(): Expr[] {
    this.expect('{', "Expected '{'");
    const items: Expr[] = [];
    if (!this.check('}')) {
      do {
        if (this.check('}')) break;
        items.push(this.parseAssignment());
      } while (this.match(','));
    }
    this.expect('}', "Expected '}'");
    return items;
  }

  private parseExpression(): Expr {
    return this.parseAssignment(false);
  }

  private parseAssignment(stopAtShift = false): Expr {
    const left = this.parseConditional(stopAtShift);
    const opTok = this.peek();
    if (
      opTok.type === 'OP' &&
      (opTok.value === '=' ||
        opTok.value === '+=' ||
        opTok.value === '-=' ||
        opTok.value === '*=' ||
        opTok.value === '/=' ||
        opTok.value === '%=')
    ) {
      this.advance();
      const right = this.parseAssignment(stopAtShift);
      return {
        kind: 'assign',
        op: opTok.value,
        target: left,
        value: right,
        line: opTok.line,
      };
    }
    return left;
  }

  private parseConditional(stopAtShift = false): Expr {
    const cond = this.parseLogicalOr(stopAtShift);
    if (this.match('?')) {
      const line = this.prev().line;
      const whenTrue = this.parseAssignment(stopAtShift);
      this.expect(':', "Expected ':' in ternary expression");
      const whenFalse = this.parseConditional(stopAtShift);
      return { kind: 'ternary', cond, whenTrue, whenFalse, line };
    }
    return cond;
  }

  private parseLogicalOr(stopAtShift = false): Expr {
    let expr = this.parseLogicalAnd(stopAtShift);
    while (this.match('||')) {
      const line = this.prev().line;
      const right = this.parseLogicalAnd(stopAtShift);
      expr = { kind: 'binary', op: '||', left: expr, right, line };
    }
    return expr;
  }

  private parseLogicalAnd(stopAtShift = false): Expr {
    let expr = this.parseBitwiseOr(stopAtShift);
    while (this.match('&&')) {
      const line = this.prev().line;
      const right = this.parseBitwiseOr(stopAtShift);
      expr = { kind: 'binary', op: '&&', left: expr, right, line };
    }
    return expr;
  }

  private parseBitwiseOr(stopAtShift = false): Expr {
    let expr = this.parseBitwiseXor(stopAtShift);
    while (this.match('|')) {
      const line = this.prev().line;
      const right = this.parseBitwiseXor(stopAtShift);
      expr = { kind: 'binary', op: '|', left: expr, right, line };
    }
    return expr;
  }

  private parseBitwiseXor(stopAtShift = false): Expr {
    let expr = this.parseBitwiseAnd(stopAtShift);
    while (this.match('^')) {
      const line = this.prev().line;
      const right = this.parseBitwiseAnd(stopAtShift);
      expr = { kind: 'binary', op: '^', left: expr, right, line };
    }
    return expr;
  }

  private parseBitwiseAnd(stopAtShift = false): Expr {
    let expr = this.parseEquality(stopAtShift);
    while (this.match('&')) {
      const line = this.prev().line;
      const right = this.parseEquality(stopAtShift);
      expr = { kind: 'binary', op: '&', left: expr, right, line };
    }
    return expr;
  }

  private parseEquality(stopAtShift = false): Expr {
    let expr = this.parseRelational(stopAtShift);
    while (this.check('==') || this.check('!=')) {
      const op = this.advance();
      const right = this.parseRelational(stopAtShift);
      expr = { kind: 'binary', op: op.value, left: expr, right, line: op.line };
    }
    return expr;
  }

  private parseRelational(stopAtShift = false): Expr {
    let expr = this.parseShift(stopAtShift);
    while (this.check('<') || this.check('>') || this.check('<=') || this.check('>=')) {
      const op = this.advance();
      const right = this.parseShift(stopAtShift);
      expr = { kind: 'binary', op: op.value, left: expr, right, line: op.line };
    }
    return expr;
  }

  private parseShift(stopAtShift = false): Expr {
    let expr = this.parseAdditive();
    if (stopAtShift) return expr;
    while (this.check('<<') || this.check('>>')) {
      const op = this.advance();
      const right = this.parseAdditive();
      expr = { kind: 'binary', op: op.value, left: expr, right, line: op.line };
    }
    return expr;
  }

  private parseAdditive(): Expr {
    let expr = this.parseMultiplicative();
    while (this.check('+') || this.check('-')) {
      const op = this.advance();
      const right = this.parseMultiplicative();
      expr = { kind: 'binary', op: op.value, left: expr, right, line: op.line };
    }
    return expr;
  }

  private parseMultiplicative(): Expr {
    let expr = this.parseUnary();
    while (this.check('*') || this.check('/') || this.check('%')) {
      const op = this.advance();
      const right = this.parseUnary();
      expr = { kind: 'binary', op: op.value, left: expr, right, line: op.line };
    }
    return expr;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (this.looksLikeCast()) {
      this.advance(); // '('
      const base = this.parseBaseType();
      const targetType = this.parsePointerAndRefModifiers(base);
      this.expect(')', "Expected ')' in cast expression");
      const operand = this.parseUnary();
      return { kind: 'cast', targetType, operand, line: t.line };
    }
    if (this.match('&')) {
      return { kind: 'unary', op: '&', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('*')) {
      return { kind: 'unary', op: '*', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('-')) {
      return { kind: 'unary', op: '-', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('+')) {
      return { kind: 'unary', op: '+', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('!')) {
      return { kind: 'unary', op: '!', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('~')) {
      return { kind: 'unary', op: '~', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('++')) {
      return { kind: 'unary', op: '++pre', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('--')) {
      return { kind: 'unary', op: '--pre', operand: this.parseUnary(), line: t.line };
    }
    if (this.match('new')) {
      return this.parseNewExpr(t.line);
    }
    if (this.match('sizeof')) {
      this.expect('(', "Expected '(' after sizeof");
      let targetType: CppType | undefined;
      let targetExpr: Expr | undefined;
      if (this.isBaseTypeStart()) {
        const base = this.parseBaseType();
        targetType = this.parsePointerAndRefModifiers(base);
      } else {
        targetExpr = this.parseExpression();
      }
      this.expect(')', "Expected ')' after sizeof argument");
      return { kind: 'sizeof', targetType, targetExpr, line: t.line };
    }
    return this.parsePostfix();
  }

  private parseNewExpr(line: number): Expr {
    const base = this.parseBaseType();
    let pointerDepth = 0;
    while (this.match('*')) {
      pointerDepth++;
    }
    const allocType: CppType = { base, pointerDepth, isReference: false };

    if (this.match('[')) {
      const arraySizeExpr = this.parseExpression();
      this.expect(']', "Expected ']' in new[] expression");
      let initList: Expr[] | undefined;
      let zeroInit = false;
      if (this.check('{')) {
        initList = this.parseBraceInitList();
      } else if (this.match('(')) {
        this.expect(')', "Expected ')' in new T[n]()");
        zeroInit = true;
      }
      return {
        kind: 'new',
        allocType,
        isArray: true,
        arraySizeExpr,
        initList,
        zeroInit,
        line,
      };
    }

    let initExpr: Expr | undefined;
    let zeroInit = false;
    if (this.match('(')) {
      if (this.check(')')) {
        zeroInit = true;
      } else {
        initExpr = this.parseExpression();
      }
      this.expect(')', "Expected ')' after new initializer");
    } else if (this.check('{')) {
      const list = this.parseBraceInitList();
      if (list.length === 0) {
        zeroInit = true;
      } else {
        initExpr = list[0];
      }
    }

    return {
      kind: 'new',
      allocType,
      isArray: false,
      initExpr,
      zeroInit,
      line,
    };
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('[')) {
        const line = this.prev().line;
        const index = this.parseExpression();
        this.expect(']', "Expected ']'");
        expr = { kind: 'index', target: expr, index, line };
      } else if (this.match('(')) {
        const line = this.prev().line;
        if (expr.kind !== 'ident') {
          throw new ParseError('Only named functions can be called', line, this.prev().col);
        }
        const args: Expr[] = [];
        if (!this.check(')')) {
          do {
            args.push(this.parseExpression());
          } while (this.match(','));
        }
        this.expect(')', "Expected ')' after function arguments");
        expr = { kind: 'call', callee: expr.name, args, line };
      } else if (this.match('.')) {
        const line = this.prev().line;
        const propTok = this.advance();
        if (propTok.type !== 'IDENT') {
          throw new ParseError(`Expected member name after '.', found '${propTok.value}'`, propTok.line, propTok.col);
        }
        this.expect('(', `Expected '(' after '.${propTok.value}'`);
        const args: Expr[] = [];
        if (!this.check(')')) {
          do {
            args.push(this.parseExpression());
          } while (this.match(','));
        }
        this.expect(')', `Expected ')' after '.${propTok.value}()'`);
        expr = { kind: 'memberCall', target: expr, method: propTok.value, args, line };
      } else if (this.match('++')) {
        expr = { kind: 'postfix', op: '++', operand: expr, line: this.prev().line };
      } else if (this.match('--')) {
        expr = { kind: 'postfix', op: '--', operand: expr, line: this.prev().line };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.peek();

    if (this.match('(')) {
      const inner = this.parseExpression();
      this.expect(')', "Expected ')'");
      return inner;
    }

    if (t.type === 'NUMBER') {
      this.advance();
      const raw = t.value;
      if (raw.startsWith('0x') || raw.startsWith('0X')) {
        return { kind: 'literal', valueType: 'int', value: parseInt(raw, 16), line: t.line };
      }
      const stripped = raw.replace(/[fFlLuU]+$/, '');
      const isFloat = stripped.includes('.');
      return {
        kind: 'literal',
        valueType: isFloat ? 'float' : 'int',
        value: isFloat ? parseFloat(stripped) : parseInt(stripped, 10),
        line: t.line,
      };
    }

    if (t.type === 'STRING') {
      this.advance();
      return { kind: 'literal', valueType: 'string', value: t.value, line: t.line };
    }

    if (t.type === 'CHAR') {
      this.advance();
      return { kind: 'literal', valueType: 'char', value: t.value, line: t.line };
    }

    if (t.value === 'true' || t.value === 'false') {
      this.advance();
      return { kind: 'literal', valueType: 'bool', value: t.value === 'true', line: t.line };
    }

    if (t.value === 'nullptr' || t.value === 'NULL') {
      this.advance();
      return { kind: 'literal', valueType: 'null', value: null, line: t.line };
    }

    if (t.type === 'IDENT' || (t.type === 'KEYWORD' && (t.value === 'scanf' || t.value === 'getchar'))) {
      this.advance();
      return { kind: 'ident', name: t.value, line: t.line };
    }

    throw new ParseError(`Unexpected token '${t.value || 'EOF'}'`, t.line, t.col);
  }
}

export function parseCpp(source: string): ProgramAST {
  const tokens = tokenize(source);
  const parser = new Parser(tokens);
  return parser.parseProgram();
}
