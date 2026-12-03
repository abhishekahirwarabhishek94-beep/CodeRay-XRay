import {
  BaseType,
  CppType,
  Diagnostic,
  DiagnosticCode,
  ExecutionFrame,
  HeapBlock,
  PointerArrow,
  PointerTargetStatus,
  StackFrameSnapshot,
  StackVariable,
  TraceResult,
  VisualizerTraceResult,
} from '../types';
import {
  Expr,
  FunctionDef,
  ParseError,
  ProgramAST,
  Stmt,
  formatCppType,
  parseCpp,
} from './parser';
import { LexerError } from './tokenizer';

const MAX_STEPS = 400;

interface RuntimeVar {
  id: string;
  name: string;
  cppType: CppType;
  address: number;
  aliasOfAddress?: number;
  rawValue: number | boolean | string | null | undefined;
  initialized: boolean;
  scopeDepth: number;
  isStackArray?: boolean;
  arrayLength?: number;
  elementAddresses?: number[];
  arrayRawValues?: (number | boolean | string | null | undefined)[];
  arrayInitialized?: boolean[];
  justUpdated?: boolean;
}

interface RuntimeFrame {
  id: string;
  name: string;
  variables: RuntimeVar[];
}

interface RuntimeHeapBlock {
  id: string;
  baseAddr: number;
  elementType: BaseType;
  pointerDepth: number;
  isArray: boolean;
  length: number;
  elemSize: number;
  rawValues: (number | boolean | string | null | undefined)[];
  initialized: boolean[];
  status: 'ALLOCATED' | 'FREED' | 'LEAKED';
  allocatedAtLine: number;
  freedAtLine?: number;
  leakedAtLine?: number;
  justUpdated?: boolean;
  byteSize: number;
  allocKind: 'new' | 'malloc' | 'calloc';
}

type LValue =
  | { kind: 'stackVar'; variable: RuntimeVar }
  | { kind: 'stackArrayElem'; variable: RuntimeVar; index: number }
  | { kind: 'heapElem'; block: RuntimeHeapBlock; index: number };

interface EvalResult {
  value: number | boolean | string | null | undefined;
  initialized: boolean;
  isPointer: boolean;
  pointerElemSize?: number;
  cppType?: CppType;
}

class FaultSignal extends Error {
  code: DiagnosticCode;
  line: number;
  relatedAddress?: string;
  relatedVar?: string;
  constructor(
    code: DiagnosticCode,
    message: string,
    line: number,
    relatedAddress?: string,
    relatedVar?: string
  ) {
    super(message);
    this.code = code;
    this.line = line;
    this.relatedAddress = relatedAddress;
    this.relatedVar = relatedVar;
  }
}

class ReturnSignal {
  value: EvalResult | undefined;
  line: number;
  constructor(value: EvalResult | undefined, line: number) {
    this.value = value;
    this.line = line;
  }
}

export function formatHex(addr: number): string {
  return '0x' + (addr >>> 0).toString(16);
}

function getTypeByteSize(cppType: CppType): number {
  if (cppType.pointerDepth > 0 || cppType.isReference) return 8;
  switch (cppType.base) {
    case 'double':
      return 8;
    case 'int':
    case 'float':
      return 4;
    case 'char':
    case 'bool':
      return 1;
    default:
      return 4;
  }
}

function getAlignedSlotSize(cppType: CppType): number {
  const raw = getTypeByteSize(cppType);
  return raw <= 4 ? 4 : 8;
}

function formatDisplayValue(
  raw: number | boolean | string | null | undefined,
  initialized: boolean,
  cppType: CppType
): string {
  if (!initialized) return '<uninit>';
  if (cppType.pointerDepth > 0) {
    if (raw === null || raw === 0) return 'nullptr';
    if (typeof raw === 'number') return formatHex(raw);
    return String(raw);
  }
  if (cppType.base === 'char') {
    if (typeof raw === 'string') return `'${raw}'`;
    if (typeof raw === 'number') return `'${String.fromCharCode(raw)}'`;
  }
  if (cppType.base === 'bool') {
    return raw ? 'true' : 'false';
  }
  if (cppType.base === 'float' || cppType.base === 'double') {
    if (typeof raw === 'number') {
      return Number.isInteger(raw) ? raw.toFixed(1) : String(Number(raw.toPrecision(6)));
    }
  }
  if (raw === null) return 'nullptr';
  return String(raw);
}

function coerceToType(
  raw: number | boolean | string | null | undefined,
  target: CppType
): number | boolean | string | null {
  if (target.pointerDepth > 0) {
    if (raw === null || raw === 0) return null;
    if (typeof raw === 'number') return raw;
    return null;
  }
  switch (target.base) {
    case 'int':
      if (typeof raw === 'boolean') return raw ? 1 : 0;
      if (typeof raw === 'string') return raw.length > 0 ? raw.charCodeAt(0) : 0;
      if (typeof raw === 'number') return Math.trunc(raw);
      return 0;
    case 'float':
    case 'double':
      if (typeof raw === 'boolean') return raw ? 1 : 0;
      if (typeof raw === 'number') return raw;
      return 0;
    case 'bool':
      return Boolean(raw);
    case 'char':
      if (typeof raw === 'string') return raw.charAt(0) || '\0';
      if (typeof raw === 'number') return String.fromCharCode(raw & 0xff);
      if (typeof raw === 'boolean') return raw ? '\x01' : '\0';
      return '\0';
    default:
      return typeof raw === 'number' || typeof raw === 'boolean' || typeof raw === 'string'
        ? raw
        : 0;
  }
}

class Tracer {
  private sourceLines: string[];
  private functions = new Map<string, FunctionDef>();
  private frames: ExecutionFrame[] = [];
  private runtimeFrames: RuntimeFrame[] = [];
  private heapBlocks: RuntimeHeapBlock[] = [];
  private expiredStackAddrs = new Set<number>();
  private diagnostics: Diagnostic[] = [];
  private leakedBlockIds = new Set<string>();
  private reportedDanglingKeys = new Set<string>();
  private stdoutChunks: string[] = [];
  private boolalpha = false;

  private stackAddrCursor = 0x7ffee40c;
  private heapAddrCursor = 0x55a012c0;
  private nextVarSeq = 1;
  private nextFrameSeq = 1;
  private nextDiagSeq = 1;
  private stepCount = 0;

  constructor(source: string) {
    this.sourceLines = source.split(/\r?\n/);
  }

  run(ast: ProgramAST): TraceResult {
    for (const fn of ast.functions) {
      this.functions.set(fn.name, fn);
    }

    const mainFn = this.functions.get('main');

    if (!mainFn && ast.topLevelStmts.length === 0) {
      return {
        frames: [
          this.buildEmptyFrame(0, 1, '', 'Program is empty. Write C/C++ code inside int main() to begin.'),
        ],
      };
    }

    const entryLine = mainFn ? mainFn.line : 1;
    const entryName = mainFn ? 'main()' : 'global()';
    const rootFrame: RuntimeFrame = {
      id: `frame_${this.nextFrameSeq++}`,
      name: entryName,
      variables: [],
    };
    this.runtimeFrames.push(rootFrame);

    this.recordSnapshot(
      entryLine,
      this.getLineText(entryLine),
      `Entered ${entryName} stack frame. Step forward to trace memory allocation.`,
      [],
      false,
      undefined,
      false
    );

    let halted = false;
    let haltReason: string | undefined;

    try {
      if (mainFn) {
        try {
          this.execBlock(mainFn.body, 0, false);
        } catch (sig) {
          if (sig instanceof ReturnSignal) {
            const exitDiags = this.checkExitLeaks(sig.line);
            const totalLeaks = this.heapBlocks.filter((b) => b.status === 'LEAKED').length;
            const retText = this.getLineText(sig.line);
            const msg =
              totalLeaks > 0
                ? `main() returned — ${totalLeaks} memory leak(s) detected!`
                : `main() returned cleanly with 0 memory leaks.`;
            this.recordSnapshot(sig.line, retText, msg, exitDiags, false, undefined, true);
            return { frames: this.frames };
          }
          throw sig;
        }
        const endLine = mainFn.body.endLine;
        const exitDiags = this.checkExitLeaks(endLine);
        const totalLeaks = this.heapBlocks.filter((b) => b.status === 'LEAKED').length;
        const msg =
          totalLeaks > 0
            ? `main() finished — ${totalLeaks} unfreed heap allocation(s) leaked at exit!`
            : `Program finished cleanly with all dynamic memory freed.`;
        this.recordSnapshot(endLine, this.getLineText(endLine), msg, exitDiags, false, undefined, true);
      } else {
        for (const stmt of ast.topLevelStmts) {
          this.execStmt(stmt, 0);
        }
        const lastLine = ast.topLevelStmts[ast.topLevelStmts.length - 1]?.line ?? 1;
        const exitDiags = this.checkExitLeaks(lastLine);
        const totalLeaks = this.heapBlocks.filter((b) => b.status === 'LEAKED').length;
        const msg =
          totalLeaks > 0
            ? `Execution finished — ${totalLeaks} memory leak(s) detected!`
            : `Execution finished cleanly.`;
        this.recordSnapshot(lastLine, this.getLineText(lastLine), msg, exitDiags, false, undefined, true);
      }
    } catch (err) {
      if (err instanceof FaultSignal) {
        halted = true;
        haltReason = err.message;
        const fatalDiag = this.createDiagnostic(
          err.line,
          err.code,
          'fatal',
          this.faultTitle(err.code),
          err.message,
          err.relatedAddress,
          err.relatedVar
        );
        this.diagnostics.push(fatalDiag);
        this.recordSnapshot(
          err.line,
          this.getLineText(err.line),
          `EXECUTION HALTED: ${err.message}`,
          [fatalDiag],
          true,
          haltReason,
          false
        );
      } else {
        throw err;
      }
    }

    if (halted && this.frames.length > 0) {
      return { frames: this.frames };
    }

    return { frames: this.frames };
  }

  private faultTitle(code: DiagnosticCode): string {
    switch (code) {
      case 'SEGFAULT_NULL':
        return 'Segmentation Fault (Null Dereference)';
      case 'SEGFAULT_UAF':
        return 'Segmentation Fault (Use-After-Free)';
      case 'SEGFAULT_UNINIT':
        return 'Segmentation Fault (Uninitialized Pointer)';
      case 'DOUBLE_FREE':
        return 'Double Free Detected';
      case 'INVALID_DELETE':
        return 'Invalid free / delete Operation';
      case 'MEMORY_LEAK':
        return 'Memory Leak Detected';
      case 'DANGLING_POINTER':
        return 'Dangling Pointer Warning';
      default:
        return 'Runtime Error';
    }
  }

  private getLineText(line: number): string {
    return (this.sourceLines[line - 1] ?? '').trim();
  }

  private currentFrame(): RuntimeFrame {
    return this.runtimeFrames[this.runtimeFrames.length - 1];
  }

  private allocStackAddress(slotSize: number): number {
    this.stackAddrCursor -= slotSize;
    return this.stackAddrCursor;
  }

  private allocHeapAddress(byteSize: number): number {
    const addr = this.heapAddrCursor;
    const stride = Math.max(0x20, Math.ceil(byteSize / 16) * 16);
    this.heapAddrCursor += stride;
    return addr;
  }

  private clearUpdateFlags() {
    for (const f of this.runtimeFrames) {
      for (const v of f.variables) v.justUpdated = false;
    }
    for (const b of this.heapBlocks) {
      b.justUpdated = false;
    }
  }

  private findVariable(name: string): RuntimeVar | undefined {
    const frame = this.currentFrame();
    for (let i = frame.variables.length - 1; i >= 0; i--) {
      if (frame.variables[i].name === name) {
        return frame.variables[i];
      }
    }
    return undefined;
  }

  private findHeapBlockContaining(addr: number): { block: RuntimeHeapBlock; index: number } | undefined {
    for (const block of this.heapBlocks) {
      const end = block.baseAddr + block.length * block.elemSize;
      if (addr >= block.baseAddr && addr < end) {
        const offset = addr - block.baseAddr;
        if (offset % block.elemSize === 0) {
          return { block, index: offset / block.elemSize };
        }
      }
    }
    return undefined;
  }

  private findStackVarAt(addr: number): { variable: RuntimeVar; arrayIndex?: number } | undefined {
    for (const frame of this.runtimeFrames) {
      for (const v of frame.variables) {
        if (v.cppType.isReference) continue;
        if (v.isStackArray && v.elementAddresses) {
          const idx = v.elementAddresses.indexOf(addr);
          if (idx !== -1) {
            return { variable: v, arrayIndex: idx };
          }
        } else if (v.address === addr) {
          return { variable: v };
        }
      }
    }
    return undefined;
  }

  private checkReachabilityAndLeaks(line: number): Diagnostic[] {
    const newDiags: Diagnostic[] = [];
    const reachableAddrs = new Set<number>();
    const queue: number[] = [];

    for (const frame of this.runtimeFrames) {
      for (const v of frame.variables) {
        if (v.cppType.pointerDepth > 0 && v.initialized && typeof v.rawValue === 'number') {
          if (!reachableAddrs.has(v.rawValue)) {
            reachableAddrs.add(v.rawValue);
            queue.push(v.rawValue);
          }
        }
        if (v.isStackArray && v.cppType.pointerDepth > 0 && v.arrayRawValues && v.arrayInitialized) {
          for (let i = 0; i < v.arrayRawValues.length; i++) {
            const val = v.arrayRawValues[i];
            if (v.arrayInitialized[i] && typeof val === 'number' && !reachableAddrs.has(val)) {
              reachableAddrs.add(val);
              queue.push(val);
            }
          }
        }
      }
    }

    while (queue.length > 0) {
      const addr = queue.shift()!;
      const heapHit = this.findHeapBlockContaining(addr);
      if (heapHit && heapHit.block.status === 'ALLOCATED' && heapHit.block.pointerDepth > 0) {
        for (let i = 0; i < heapHit.block.length; i++) {
          const val = heapHit.block.rawValues[i];
          if (heapHit.block.initialized[i] && typeof val === 'number' && !reachableAddrs.has(val)) {
            reachableAddrs.add(val);
            queue.push(val);
          }
        }
      }
    }

    for (const block of this.heapBlocks) {
      if (block.status === 'ALLOCATED') {
        let isReachable = false;
        for (let i = 0; i < block.length; i++) {
          if (reachableAddrs.has(block.baseAddr + i * block.elemSize)) {
            isReachable = true;
            break;
          }
        }
        if (!isReachable && !this.leakedBlockIds.has(block.id)) {
          block.status = 'LEAKED';
          block.leakedAtLine = line;
          block.justUpdated = true;
          this.leakedBlockIds.add(block.id);
          const freeHint = block.allocKind === 'new' ? `delete${block.isArray ? '[]' : ''}` : 'free()';
          const diag = this.createDiagnostic(
            line,
            'MEMORY_LEAK',
            'error',
            'Memory Leak Detected',
            `Heap block at ${formatHex(block.baseAddr)} (${block.byteSize} bytes, ${this.formatBlockType(block)}) is no longer referenced by any pointer and was never freed with ${freeHint}.`,
            formatHex(block.baseAddr)
          );
          this.diagnostics.push(diag);
          newDiags.push(diag);
        }
      }
    }

    return newDiags;
  }

  private checkExitLeaks(line: number): Diagnostic[] {
    const newDiags: Diagnostic[] = [];
    for (const block of this.heapBlocks) {
      if (block.status === 'ALLOCATED') {
        block.status = 'LEAKED';
        block.leakedAtLine = line;
        block.justUpdated = true;
        if (!this.leakedBlockIds.has(block.id)) {
          this.leakedBlockIds.add(block.id);
          const freeHint = block.allocKind === 'new' ? `delete${block.isArray ? '[]' : ''}` : 'free()';
          const diag = this.createDiagnostic(
            line,
            'MEMORY_LEAK',
            'error',
            'Memory Leak at Program Exit',
            `Program exited while heap block at ${formatHex(block.baseAddr)} (${block.byteSize} bytes, ${this.formatBlockType(block)}) remained allocated without ${freeHint}.`,
            formatHex(block.baseAddr)
          );
          this.diagnostics.push(diag);
          newDiags.push(diag);
        }
      }
    }
    return newDiags;
  }

  private checkDanglingPointers(line: number): Diagnostic[] {
    const newDiags: Diagnostic[] = [];
    for (const frame of this.runtimeFrames) {
      for (const v of frame.variables) {
        if (v.cppType.pointerDepth > 0 && v.initialized && typeof v.rawValue === 'number') {
          const heapHit = this.findHeapBlockContaining(v.rawValue);
          const isFreedHeap = heapHit && heapHit.block.status === 'FREED';
          const isExpiredStack = this.expiredStackAddrs.has(v.rawValue);
          if (isFreedHeap || isExpiredStack) {
            const key = `${v.id}_${formatHex(v.rawValue)}`;
            if (!this.reportedDanglingKeys.has(key)) {
              this.reportedDanglingKeys.add(key);
              const reason = isFreedHeap
                ? `freed heap block ${formatHex(heapHit!.block.baseAddr)}`
                : `out-of-scope stack address ${formatHex(v.rawValue)}`;
              const diag = this.createDiagnostic(
                line,
                'DANGLING_POINTER',
                'warning',
                'Dangling Pointer Warning',
                `Pointer '${v.name}' still points to ${reason}. Assign '${v.name} = nullptr;' (or NULL) to avoid Use-After-Free.`,
                formatHex(v.rawValue),
                v.name
              );
              this.diagnostics.push(diag);
              newDiags.push(diag);
            }
          }
        }
      }
    }
    return newDiags;
  }

  private createDiagnostic(
    line: number,
    code: DiagnosticCode,
    severity: Diagnostic['severity'],
    title: string,
    message: string,
    relatedAddress?: string,
    relatedVar?: string
  ): Diagnostic {
    return {
      id: `diag_${this.nextDiagSeq++}`,
      line,
      code,
      severity,
      title,
      message,
      relatedAddress,
      relatedVar,
    };
  }

  private formatBlockType(block: RuntimeHeapBlock): string {
    const ptrs = '*'.repeat(block.pointerDepth);
    return block.isArray ? `${block.elementType}${ptrs}[${block.length}]` : `${block.elementType}${ptrs}`;
  }

  private execBlock(block: Extract<Stmt, { kind: 'block' }>, scopeDepth: number, popOnExit = true): void {
    for (const stmt of block.body) {
      this.execStmt(stmt, scopeDepth + 1);
    }
    if (popOnExit) {
      const popDiags = this.popScope(scopeDepth + 1, block.endLine);
      if (popDiags.length > 0) {
        this.recordSnapshot(
          block.endLine,
          this.getLineText(block.endLine),
          `Exited scope at line ${block.endLine} — local variables destroyed.`,
          popDiags,
          false,
          undefined,
          false
        );
      }
    }
  }

  private popScope(scopeDepth: number, line: number): Diagnostic[] {
    const frame = this.currentFrame();
    const kept: RuntimeVar[] = [];
    for (const v of frame.variables) {
      if (v.scopeDepth >= scopeDepth) {
        if (!v.cppType.isReference) {
          this.expiredStackAddrs.add(v.address);
          if (v.elementAddresses) {
            for (const a of v.elementAddresses) this.expiredStackAddrs.add(a);
          }
        }
      } else {
        kept.push(v);
      }
    }
    frame.variables = kept;
    const leakDiags = this.checkReachabilityAndLeaks(line);
    const danglingDiags = this.checkDanglingPointers(line);
    return [...leakDiags, ...danglingDiags];
  }

  private guardStepLimit(line: number) {
    this.stepCount++;
    if (this.stepCount > MAX_STEPS) {
      throw new FaultSignal(
        'RUNTIME_ERROR',
        `Execution stopped after ${MAX_STEPS} steps (possible infinite loop).`,
        line
      );
    }
  }

  private freePointer(targetExpr: Expr, line: number, isDeleteStmt: boolean, isArrayDelete: boolean): void {
    const ptrVal = this.evalExpr(targetExpr, line);
    const targetVarName = targetExpr.kind === 'ident' ? targetExpr.name : undefined;
    const opLabel = isDeleteStmt ? (isArrayDelete ? 'delete[]' : 'delete') : 'free()';

    if (!ptrVal.initialized) {
      throw new FaultSignal(
        'SEGFAULT_UNINIT',
        `Attempted to ${opLabel} an uninitialized pointer${targetVarName ? ` '${targetVarName}'` : ''}.`,
        line,
        undefined,
        targetVarName
      );
    }

    if (ptrVal.value === null || ptrVal.value === 0) {
      this.recordSnapshot(
        line,
        this.getLineText(line),
        `${opLabel} on nullptr/NULL is a safe no-op.`,
        [],
        false,
        undefined,
        false
      );
      return;
    }

    if (typeof ptrVal.value !== 'number') {
      throw new FaultSignal('INVALID_DELETE', `Invalid pointer passed to ${opLabel}.`, line);
    }

    const addr = ptrVal.value;
    const stackHit = this.findStackVarAt(addr);
    if (stackHit || this.expiredStackAddrs.has(addr)) {
      throw new FaultSignal(
        'INVALID_DELETE',
        `Cannot free stack address ${formatHex(addr)} — only heap memory allocated with 'new' or 'malloc' can be freed.`,
        line,
        formatHex(addr),
        targetVarName
      );
    }

    const heapHit = this.findHeapBlockContaining(addr);
    if (!heapHit || heapHit.index !== 0) {
      throw new FaultSignal(
        'INVALID_DELETE',
        `Invalid ${opLabel} at ${formatHex(addr)}: address is not the start of an allocated heap block.`,
        line,
        formatHex(addr),
        targetVarName
      );
    }

    const { block } = heapHit;
    if (block.status === 'FREED') {
      throw new FaultSignal(
        'DOUBLE_FREE',
        `Double Free detected! Heap block at ${formatHex(block.baseAddr)} was already freed on line ${block.freedAtLine}.`,
        line,
        formatHex(block.baseAddr),
        targetVarName
      );
    }

    block.status = 'FREED';
    block.freedAtLine = line;
    block.justUpdated = true;

    const extraDiags: Diagnostic[] = [];
    if (isDeleteStmt && isArrayDelete !== block.isArray) {
      const mismatchDiag = this.createDiagnostic(
        line,
        'INVALID_DELETE',
        'warning',
        'Mismatched delete Operator',
        block.isArray
          ? `Used 'delete' instead of 'delete[]' on heap array at ${formatHex(block.baseAddr)}.`
          : `Used 'delete[]' instead of 'delete' on scalar heap block at ${formatHex(block.baseAddr)}.`,
        formatHex(block.baseAddr),
        targetVarName
      );
      this.diagnostics.push(mismatchDiag);
      extraDiags.push(mismatchDiag);
    }

    const danglingDiags = this.checkDanglingPointers(line);
    const allNew = [...extraDiags, ...danglingDiags];

    this.recordSnapshot(
      line,
      this.getLineText(line),
      `Freed heap block at ${formatHex(block.baseAddr)} (${block.byteSize} bytes) via ${opLabel}.${
        danglingDiags.length > 0 ? ' Pointer(s) still referencing this address are now DANGLING.' : ''
      }`,
      allNew,
      false,
      undefined,
      false
    );
  }

  private execStmt(stmt: Stmt, scopeDepth: number): void {
    this.guardStepLimit(stmt.line);

    switch (stmt.kind) {
      case 'empty':
        return;

      case 'block': {
        this.execBlock(stmt, scopeDepth, true);
        return;
      }

      case 'varDecl': {
        this.clearUpdateFlags();
        const explanations: string[] = [];

        for (const decl of stmt.declarators) {
          const frame = this.currentFrame();

          // Stack array declaration
          if (decl.stackArraySize || (decl.initList && !decl.type.isReference && decl.type.pointerDepth === 0)) {
            let len = decl.initList?.length ?? 0;
            if (decl.stackArraySize) {
              const szRes = this.evalExpr(decl.stackArraySize, stmt.line);
              len = Math.max(1, Math.min(64, Number(szRes.value ?? 1)));
            }
            const elemSize = getAlignedSlotSize(decl.type);
            const elementAddresses: number[] = [];
            for (let i = len - 1; i >= 0; i--) {
              elementAddresses.unshift(this.allocStackAddress(elemSize));
            }
            const arrayRawValues: (number | boolean | string | null | undefined)[] = [];
            const arrayInitialized: boolean[] = [];
            for (let i = 0; i < len; i++) {
              if (decl.initList && i < decl.initList.length) {
                const elemRes = this.evalExpr(decl.initList[i], stmt.line);
                arrayRawValues.push(coerceToType(elemRes.value, decl.type));
                arrayInitialized.push(true);
              } else if (decl.initList) {
                arrayRawValues.push(0);
                arrayInitialized.push(true);
              } else {
                arrayRawValues.push(undefined);
                arrayInitialized.push(false);
              }
            }
            const newVar: RuntimeVar = {
              id: `var_${this.nextVarSeq++}`,
              name: decl.name,
              cppType: { ...decl.type, isArray: true, arraySize: len },
              address: elementAddresses[0],
              rawValue: elementAddresses[0],
              initialized: true,
              scopeDepth,
              isStackArray: true,
              arrayLength: len,
              elementAddresses,
              arrayRawValues,
              arrayInitialized,
              justUpdated: true,
            };
            frame.variables.push(newVar);
            explanations.push(
              `Allocated stack array '${decl.name}[${len}]' starting at ${formatHex(newVar.address)}.`
            );
            continue;
          }

          // Reference variable
          if (decl.type.isReference) {
            if (!decl.init) {
              throw new FaultSignal(
                'RUNTIME_ERROR',
                `Reference variable '${decl.name}' must be initialized.`,
                stmt.line,
                undefined,
                decl.name
              );
            }
            const targetLVal = this.resolveLValue(decl.init);
            const targetAddr = this.getLValueAddress(targetLVal);
            const aliasSlotAddr = this.allocStackAddress(8);
            const newRef: RuntimeVar = {
              id: `var_${this.nextVarSeq++}`,
              name: decl.name,
              cppType: decl.type,
              address: aliasSlotAddr,
              aliasOfAddress: targetAddr,
              rawValue: targetAddr,
              initialized: true,
              scopeDepth,
              justUpdated: true,
            };
            frame.variables.push(newRef);
            explanations.push(
              `Bound reference '${decl.name}' (${formatCppType(decl.type)}) as an alias to address ${formatHex(targetAddr)}.`
            );
            continue;
          }

          // Scalar or pointer variable
          const slotSize = getAlignedSlotSize(decl.type);
          const addr = this.allocStackAddress(slotSize);
          let rawValue: number | boolean | string | null | undefined = undefined;
          let initialized = false;

          if (decl.init) {
            const evalRes = this.evalExpr(decl.init, stmt.line);
            if (!evalRes.initialized) {
              rawValue = undefined;
              initialized = false;
            } else {
              rawValue = coerceToType(evalRes.value, decl.type);
              initialized = true;
              // If initialized from malloc/calloc, refine heap block element type to match declared pointer base type
              if (decl.type.pointerDepth > 0 && typeof rawValue === 'number') {
                const hit = this.findHeapBlockContaining(rawValue);
                if (hit && hit.block.allocKind !== 'new') {
                  this.refineMallocBlockType(hit.block, decl.type);
                }
              }
            }
          }

          const newVar: RuntimeVar = {
            id: `var_${this.nextVarSeq++}`,
            name: decl.name,
            cppType: decl.type,
            address: addr,
            rawValue,
            initialized,
            scopeDepth,
            justUpdated: true,
          };
          frame.variables.push(newVar);

          const formattedVal = formatDisplayValue(rawValue, initialized, decl.type);
          if (decl.type.pointerDepth > 0) {
            explanations.push(
              initialized
                ? `Declared pointer '${decl.name}' (${formatCppType(decl.type)}) at ${formatHex(addr)} holding ${formattedVal}.`
                : `Declared uninitialized pointer '${decl.name}' at ${formatHex(addr)}.`
            );
          } else {
            explanations.push(
              initialized
                ? `Allocated '${decl.name}' (${formatCppType(decl.type)}) on stack at ${formatHex(addr)} = ${formattedVal}.`
                : `Allocated uninitialized '${decl.name}' (${formatCppType(decl.type)}) at ${formatHex(addr)}.`
            );
          }
        }

        const leakDiags = this.checkReachabilityAndLeaks(stmt.line);
        const danglingDiags = this.checkDanglingPointers(stmt.line);
        this.recordSnapshot(
          stmt.line,
          this.getLineText(stmt.line),
          explanations.join(' '),
          [...leakDiags, ...danglingDiags],
          false,
          undefined,
          false
        );
        return;
      }

      case 'delete': {
        this.clearUpdateFlags();
        this.freePointer(stmt.target, stmt.line, true, stmt.isArray);
        return;
      }

      case 'cout': {
        this.clearUpdateFlags();
        let lineOut = '';
        for (const item of stmt.items) {
          if (item.kind === 'endl') {
            lineOut += '\n';
            continue;
          }
          if (item.kind === 'boolalpha') {
            this.boolalpha = true;
            continue;
          }
          const res = this.evalExpr(item, stmt.line);
          if (!res.initialized) {
            lineOut += '<uninit>';
          } else if (res.isPointer) {
            lineOut += res.value === null || res.value === 0 ? '0x0' : formatHex(Number(res.value));
          } else if (typeof res.value === 'boolean') {
            lineOut += this.boolalpha ? (res.value ? 'true' : 'false') : res.value ? '1' : '0';
          } else {
            lineOut += String(res.value);
          }
        }
        this.stdoutChunks.push(lineOut);
        this.recordSnapshot(
          stmt.line,
          this.getLineText(stmt.line),
          `Printed to stdout: ${JSON.stringify(lineOut.replace(/\n$/, ''))}`,
          [],
          false,
          undefined,
          false
        );
        return;
      }

      case 'return': {
        this.clearUpdateFlags();
        const val = stmt.value ? this.evalExpr(stmt.value, stmt.line) : undefined;
        throw new ReturnSignal(val, stmt.line);
      }

      case 'if': {
        this.clearUpdateFlags();
        const condRes = this.evalExpr(stmt.cond, stmt.line);
        const taken = Boolean(condRes.value);
        this.recordSnapshot(
          stmt.line,
          this.getLineText(stmt.line),
          `Evaluated if condition -> ${taken ? 'true (entering branch)' : 'false'}.`,
          [],
          false,
          undefined,
          false
        );
        if (taken) {
          this.execStmt(stmt.thenBranch, scopeDepth);
        } else if (stmt.elseBranch) {
          this.execStmt(stmt.elseBranch, scopeDepth);
        }
        return;
      }

      case 'while': {
        while (true) {
          this.guardStepLimit(stmt.line);
          this.clearUpdateFlags();
          const condRes = this.evalExpr(stmt.cond, stmt.line);
          const taken = Boolean(condRes.value);
          this.recordSnapshot(
            stmt.line,
            this.getLineText(stmt.line),
            `While condition evaluated to ${taken ? 'true' : 'false'}.`,
            [],
            false,
            undefined,
            false
          );
          if (!taken) break;
          this.execStmt(stmt.body, scopeDepth);
        }
        return;
      }

      case 'for': {
        const loopScope = scopeDepth + 1;
        if (stmt.init) {
          this.execStmt(stmt.init, loopScope);
        }
        while (true) {
          this.guardStepLimit(stmt.line);
          this.clearUpdateFlags();
          let taken = true;
          if (stmt.cond) {
            taken = Boolean(this.evalExpr(stmt.cond, stmt.line).value);
          }
          this.recordSnapshot(
            stmt.line,
            this.getLineText(stmt.line),
            `For-loop check -> ${taken ? 'continue' : 'exit loop'}.`,
            [],
            false,
            undefined,
            false
          );
          if (!taken) break;
          this.execStmt(stmt.body, loopScope);
          if (stmt.update) {
            this.clearUpdateFlags();
            this.evalExpr(stmt.update, stmt.line);
          }
        }
        this.popScope(loopScope, stmt.line);
        return;
      }

      case 'expr': {
        this.clearUpdateFlags();
        // Handle free(ptr) directly as a statement so it records its own clear snapshot
        if (stmt.expr.kind === 'call' && stmt.expr.callee === 'free') {
          if (stmt.expr.args.length !== 1) {
            throw new FaultSignal('RUNTIME_ERROR', 'free() requires exactly 1 pointer argument.', stmt.line);
          }
          this.freePointer(stmt.expr.args[0], stmt.line, false, false);
          return;
        }

        // Handle printf(...) directly
        if (stmt.expr.kind === 'call' && stmt.expr.callee === 'printf') {
          const printed = this.execPrintf(stmt.expr.args, stmt.line);
          this.recordSnapshot(
            stmt.line,
            this.getLineText(stmt.line),
            `printf() wrote to stdout: ${JSON.stringify(printed.replace(/\n$/, ''))}`,
            [],
            false,
            undefined,
            false
          );
          return;
        }

        const desc = this.describeExprAction(stmt.expr, stmt.line);
        const leakDiags = this.checkReachabilityAndLeaks(stmt.line);
        const danglingDiags = this.checkDanglingPointers(stmt.line);
        this.recordSnapshot(
          stmt.line,
          this.getLineText(stmt.line),
          desc,
          [...leakDiags, ...danglingDiags],
          false,
          undefined,
          false
        );
        return;
      }
    }
  }

  private refineMallocBlockType(block: RuntimeHeapBlock, ptrType: CppType) {
    const elemType: CppType = {
      base: ptrType.base === 'void' ? 'int' : ptrType.base,
      pointerDepth: Math.max(0, ptrType.pointerDepth - 1),
      isReference: false,
    };
    const unitSize = getTypeByteSize(elemType);
    const count = Math.max(1, Math.floor(block.byteSize / unitSize));
    block.elementType = elemType.base;
    block.pointerDepth = elemType.pointerDepth;
    block.elemSize = getAlignedSlotSize(elemType);
    block.isArray = count > 1;
    block.length = count;
    while (block.rawValues.length < count) {
      block.rawValues.push(block.allocKind === 'calloc' ? 0 : undefined);
      block.initialized.push(block.allocKind === 'calloc');
    }
    block.rawValues.length = count;
    block.initialized.length = count;
  }

  private execPrintf(args: Expr[], line: number): string {
    if (args.length === 0) return '';
    const fmtEval = this.evalExpr(args[0], line);
    const fmt = String(fmtEval.value ?? '');
    let argIdx = 1;
    let out = '';

    for (let i = 0; i < fmt.length; i++) {
      if (fmt[i] === '%' && i + 1 < fmt.length) {
        let j = i + 1;
        let precision: number | null = null;
        if (fmt[j] === '.') {
          j++;
          let numStr = '';
          while (j < fmt.length && /[0-9]/.test(fmt[j])) {
            numStr += fmt[j++];
          }
          if (numStr) precision = parseInt(numStr, 10);
        }
        const spec = fmt[j];
        if (spec === '%') {
          out += '%';
          i = j;
          continue;
        }
        const valRes = argIdx < args.length ? this.evalExpr(args[argIdx++], line) : undefined;
        if (!valRes || !valRes.initialized) {
          out += '<uninit>';
        } else if (spec === 'd' || spec === 'i' || spec === 'u') {
          out += String(Math.trunc(Number(valRes.value ?? 0)));
        } else if (spec === 'f') {
          const num = Number(valRes.value ?? 0);
          out += precision !== null ? num.toFixed(precision) : num.toFixed(6);
        } else if (spec === 'c') {
          out += typeof valRes.value === 'number' ? String.fromCharCode(valRes.value) : String(valRes.value);
        } else if (spec === 'p') {
          out += valRes.value === null || valRes.value === 0 ? '0x0' : formatHex(Number(valRes.value));
        } else if (spec === 's') {
          out += String(valRes.value ?? '');
        } else {
          out += `%${spec}`;
        }
        i = j;
      } else {
        out += fmt[i];
      }
    }

    this.stdoutChunks.push(out);
    return out;
  }

  private describeExprAction(expr: Expr, line: number): string {
    if (expr.kind === 'assign') {
      const res = this.evalExpr(expr, line);
      const valStr = res.isPointer
        ? res.value === null
          ? 'nullptr'
          : formatHex(Number(res.value))
        : String(res.value);
      if (expr.target.kind === 'unary' && expr.target.op === '*') {
        return `Dereferenced pointer and updated target value to ${valStr}.`;
      }
      if (expr.target.kind === 'index') {
        return `Updated array element to ${valStr}.`;
      }
      if (expr.target.kind === 'ident') {
        return `Assigned '${expr.target.name}' = ${valStr}.`;
      }
      return `Updated memory value to ${valStr}.`;
    }
    const res = this.evalExpr(expr, line);
    return `Evaluated expression -> ${res.value === null ? 'nullptr' : String(res.value)}.`;
  }

  private getLValueAddress(lval: LValue): number {
    switch (lval.kind) {
      case 'stackVar':
        return lval.variable.address;
      case 'stackArrayElem':
        return lval.variable.elementAddresses![lval.index];
      case 'heapElem':
        return lval.block.baseAddr + lval.index * lval.block.elemSize;
    }
  }

  private getLValueType(lval: LValue): CppType {
    switch (lval.kind) {
      case 'stackVar':
        return lval.variable.cppType;
      case 'stackArrayElem':
        return { base: lval.variable.cppType.base, pointerDepth: lval.variable.cppType.pointerDepth, isReference: false };
      case 'heapElem':
        return { base: lval.block.elementType, pointerDepth: lval.block.pointerDepth, isReference: false };
    }
  }

  private readLValue(lval: LValue): EvalResult {
    switch (lval.kind) {
      case 'stackVar': {
        const v = lval.variable;
        return {
          value: v.rawValue,
          initialized: v.initialized,
          isPointer: v.cppType.pointerDepth > 0,
          pointerElemSize: v.cppType.pointerDepth > 0 ? getAlignedSlotSize({ ...v.cppType, pointerDepth: v.cppType.pointerDepth - 1 }) : undefined,
          cppType: v.cppType,
        };
      }
      case 'stackArrayElem': {
        const v = lval.variable;
        return {
          value: v.arrayRawValues![lval.index],
          initialized: v.arrayInitialized![lval.index],
          isPointer: v.cppType.pointerDepth > 0,
          cppType: this.getLValueType(lval),
        };
      }
      case 'heapElem': {
        const b = lval.block;
        return {
          value: b.rawValues[lval.index],
          initialized: b.initialized[lval.index],
          isPointer: b.pointerDepth > 0,
          pointerElemSize: b.pointerDepth > 0 ? getAlignedSlotSize({ base: b.elementType, pointerDepth: b.pointerDepth - 1, isReference: false }) : undefined,
          cppType: this.getLValueType(lval),
        };
      }
    }
  }

  private writeLValue(lval: LValue, rawVal: number | boolean | string | null) {
    const targetType = this.getLValueType(lval);
    const coerced = coerceToType(rawVal, targetType);
    switch (lval.kind) {
      case 'stackVar': {
        lval.variable.rawValue = coerced;
        lval.variable.initialized = true;
        lval.variable.justUpdated = true;
        break;
      }
      case 'stackArrayElem': {
        lval.variable.arrayRawValues![lval.index] = coerced;
        lval.variable.arrayInitialized![lval.index] = true;
        lval.variable.justUpdated = true;
        break;
      }
      case 'heapElem': {
        lval.block.rawValues[lval.index] = coerced;
        lval.block.initialized[lval.index] = true;
        lval.block.justUpdated = true;
        break;
      }
    }
  }

  private resolveAddressAsLValue(addr: number | null | undefined, initialized: boolean, line: number, varHint?: string): LValue {
    if (!initialized) {
      throw new FaultSignal(
        'SEGFAULT_UNINIT',
        `Segmentation Fault: Dereferenced uninitialized pointer${varHint ? ` '${varHint}'` : ''}.`,
        line,
        undefined,
        varHint
      );
    }
    if (addr === undefined || addr === null || addr === 0) {
      throw new FaultSignal(
        'SEGFAULT_NULL',
        `Segmentation Fault (SIGSEGV): Attempted to dereference nullptr/NULL (0x0)${varHint ? ` via '${varHint}'` : ''}.`,
        line,
        '0x0',
        varHint
      );
    }

    if (this.expiredStackAddrs.has(addr)) {
      throw new FaultSignal(
        'SEGFAULT_UAF',
        `Segmentation Fault (Dangling Stack Pointer): Address ${formatHex(addr)} belongs to a variable that went out of scope.`,
        line,
        formatHex(addr),
        varHint
      );
    }

    const heapHit = this.findHeapBlockContaining(addr);
    if (heapHit) {
      if (heapHit.block.status === 'FREED') {
        throw new FaultSignal(
          'SEGFAULT_UAF',
          `Segmentation Fault (Use-After-Free): Dereferenced ${varHint ? `'${varHint}' pointing to ` : ''}freed heap block ${formatHex(heapHit.block.baseAddr)} (freed at line ${heapHit.block.freedAtLine}).`,
          line,
          formatHex(heapHit.block.baseAddr),
          varHint
        );
      }
      return { kind: 'heapElem', block: heapHit.block, index: heapHit.index };
    }

    const stackHit = this.findStackVarAt(addr);
    if (stackHit) {
      if (stackHit.arrayIndex !== undefined) {
        return { kind: 'stackArrayElem', variable: stackHit.variable, index: stackHit.arrayIndex };
      }
      return { kind: 'stackVar', variable: stackHit.variable };
    }

    throw new FaultSignal(
      'SEGFAULT_NULL',
      `Segmentation Fault: Invalid or out-of-bounds memory access at ${formatHex(addr)}.`,
      line,
      formatHex(addr),
      varHint
    );
  }

  private resolveLValue(expr: Expr): LValue {
    if (expr.kind === 'ident') {
      const v = this.findVariable(expr.name);
      if (!v) {
        throw new FaultSignal(
          'RUNTIME_ERROR',
          `Undeclared identifier '${expr.name}'.`,
          expr.line,
          undefined,
          expr.name
        );
      }
      if (v.cppType.isReference && v.aliasOfAddress !== undefined) {
        return this.resolveAddressAsLValue(v.aliasOfAddress, true, expr.line, v.name);
      }
      return { kind: 'stackVar', variable: v };
    }

    if (expr.kind === 'unary' && expr.op === '*') {
      const ptrEval = this.evalExpr(expr.operand, expr.line);
      const hint = expr.operand.kind === 'ident' ? expr.operand.name : undefined;
      const addr = typeof ptrEval.value === 'number' ? ptrEval.value : ptrEval.value === null ? null : undefined;
      return this.resolveAddressAsLValue(addr, ptrEval.initialized, expr.line, hint);
    }

    if (expr.kind === 'index') {
      const baseEval = this.evalExpr(expr.target, expr.line);
      const idxEval = this.evalExpr(expr.index, expr.line);
      const hint = expr.target.kind === 'ident' ? expr.target.name : undefined;
      if (!baseEval.initialized) {
        throw new FaultSignal(
          'SEGFAULT_UNINIT',
          `Segmentation Fault: Indexed uninitialized pointer${hint ? ` '${hint}'` : ''}.`,
          expr.line,
          undefined,
          hint
        );
      }
      if (baseEval.value === null || baseEval.value === 0) {
        throw new FaultSignal(
          'SEGFAULT_NULL',
          `Segmentation Fault (SIGSEGV): Indexed nullptr${hint ? ` '${hint}'` : ''}.`,
          expr.line,
          '0x0',
          hint
        );
      }
      const baseAddr = Number(baseEval.value);
      const idx = Math.trunc(Number(idxEval.value ?? 0));
      const stride = baseEval.pointerElemSize ?? 4;
      return this.resolveAddressAsLValue(baseAddr + idx * stride, true, expr.line, hint);
    }

    throw new FaultSignal('RUNTIME_ERROR', 'Expression is not assignable (not an lvalue).', expr.line);
  }

  private evalExpr(expr: Expr, line: number): EvalResult {
    switch (expr.kind) {
      case 'literal':
        return {
          value: expr.value,
          initialized: true,
          isPointer: expr.valueType === 'null',
        };

      case 'ident': {
        const v = this.findVariable(expr.name);
        if (!v) {
          throw new FaultSignal('RUNTIME_ERROR', `Undeclared variable '${expr.name}'.`, expr.line, undefined, expr.name);
        }
        if (v.cppType.isReference && v.aliasOfAddress !== undefined) {
          const targetLVal = this.resolveAddressAsLValue(v.aliasOfAddress, true, expr.line, v.name);
          return this.readLValue(targetLVal);
        }
        if (v.isStackArray) {
          return {
            value: v.address,
            initialized: true,
            isPointer: true,
            pointerElemSize: getAlignedSlotSize(v.cppType),
            cppType: { base: v.cppType.base, pointerDepth: v.cppType.pointerDepth + 1, isReference: false },
          };
        }
        return {
          value: v.rawValue,
          initialized: v.initialized,
          isPointer: v.cppType.pointerDepth > 0,
          pointerElemSize:
            v.cppType.pointerDepth > 0
              ? getAlignedSlotSize({ ...v.cppType, pointerDepth: v.cppType.pointerDepth - 1 })
              : undefined,
          cppType: v.cppType,
        };
      }

      case 'cast': {
        const inner = this.evalExpr(expr.operand, line);
        if (expr.targetType.pointerDepth > 0 && typeof inner.value === 'number') {
          const heapHit = this.findHeapBlockContaining(inner.value);
          if (heapHit && heapHit.block.allocKind !== 'new') {
            this.refineMallocBlockType(heapHit.block, expr.targetType);
          }
          return {
            value: inner.value,
            initialized: inner.initialized,
            isPointer: true,
            pointerElemSize: getAlignedSlotSize({ ...expr.targetType, pointerDepth: expr.targetType.pointerDepth - 1 }),
            cppType: expr.targetType,
          };
        }
        return {
          value: coerceToType(inner.value, expr.targetType),
          initialized: inner.initialized,
          isPointer: expr.targetType.pointerDepth > 0,
          cppType: expr.targetType,
        };
      }

      case 'unary': {
        if (expr.op === '&') {
          const lval = this.resolveLValue(expr.operand);
          const addr = this.getLValueAddress(lval);
          const innerType = this.getLValueType(lval);
          return {
            value: addr,
            initialized: true,
            isPointer: true,
            pointerElemSize: getAlignedSlotSize(innerType),
            cppType: { ...innerType, pointerDepth: innerType.pointerDepth + 1, isReference: false },
          };
        }
        if (expr.op === '*') {
          const lval = this.resolveLValue(expr);
          return this.readLValue(lval);
        }
        if (expr.op === '++pre' || expr.op === '--pre') {
          const lval = this.resolveLValue(expr.operand);
          const cur = this.readLValue(lval);
          const delta = expr.op === '++pre' ? 1 : -1;
          const step = cur.isPointer ? (cur.pointerElemSize ?? 4) * delta : delta;
          const next = Number(cur.value ?? 0) + step;
          this.writeLValue(lval, next);
          return { ...cur, value: next, initialized: true };
        }
        const opRes = this.evalExpr(expr.operand, line);
        if (expr.op === '-') return { value: -Number(opRes.value ?? 0), initialized: opRes.initialized, isPointer: false };
        if (expr.op === '+') return { value: +Number(opRes.value ?? 0), initialized: opRes.initialized, isPointer: false };
        if (expr.op === '!') return { value: !Boolean(opRes.value), initialized: opRes.initialized, isPointer: false };
        return opRes;
      }

      case 'postfix': {
        const lval = this.resolveLValue(expr.operand);
        const cur = this.readLValue(lval);
        const delta = expr.op === '++' ? 1 : -1;
        const step = cur.isPointer ? (cur.pointerElemSize ?? 4) * delta : delta;
        const next = Number(cur.value ?? 0) + step;
        this.writeLValue(lval, next);
        return cur;
      }

      case 'index': {
        const lval = this.resolveLValue(expr);
        return this.readLValue(lval);
      }

      case 'assign': {
        const lval = this.resolveLValue(expr.target);
        const rhs = this.evalExpr(expr.value, line);
        if (!rhs.initialized) {
          throw new FaultSignal('UNINITIALIZED_READ', 'Cannot assign from an uninitialized value.', expr.line);
        }
        if (expr.op === '=') {
          const coerced = coerceToType(rhs.value, this.getLValueType(lval));
          this.writeLValue(lval, coerced);
          return { value: coerced, initialized: true, isPointer: this.getLValueType(lval).pointerDepth > 0 };
        }
        const lhs = this.readLValue(lval);
        const a = Number(lhs.value ?? 0);
        const b = Number(rhs.value ?? 0);
        let next = a;
        if (expr.op === '+=') next = lhs.isPointer ? a + b * (lhs.pointerElemSize ?? 4) : a + b;
        else if (expr.op === '-=') next = lhs.isPointer ? a - b * (lhs.pointerElemSize ?? 4) : a - b;
        else if (expr.op === '*=') next = a * b;
        else if (expr.op === '/=') {
          if (b === 0) throw new FaultSignal('RUNTIME_ERROR', 'Division by zero.', expr.line);
          next = a / b;
        } else if (expr.op === '%=') {
          if (b === 0) throw new FaultSignal('RUNTIME_ERROR', 'Modulo by zero.', expr.line);
          next = Math.trunc(a) % Math.trunc(b);
        }
        const coerced = coerceToType(next, this.getLValueType(lval));
        this.writeLValue(lval, coerced);
        return { value: coerced, initialized: true, isPointer: this.getLValueType(lval).pointerDepth > 0 };
      }

      case 'binary': {
        const l = this.evalExpr(expr.left, line);
        if (expr.op === '&&') {
          if (!Boolean(l.value)) return { value: false, initialized: true, isPointer: false };
          const r = this.evalExpr(expr.right, line);
          return { value: Boolean(r.value), initialized: true, isPointer: false };
        }
        if (expr.op === '||') {
          if (Boolean(l.value)) return { value: true, initialized: true, isPointer: false };
          const r = this.evalExpr(expr.right, line);
          return { value: Boolean(r.value), initialized: true, isPointer: false };
        }
        const r = this.evalExpr(expr.right, line);

        if (l.isPointer && !r.isPointer && (expr.op === '+' || expr.op === '-')) {
          if (l.value === null) return { value: null, initialized: true, isPointer: true, pointerElemSize: l.pointerElemSize };
          const stride = l.pointerElemSize ?? 4;
          const offset = Math.trunc(Number(r.value ?? 0)) * stride;
          return {
            value: expr.op === '+' ? Number(l.value) + offset : Number(l.value) - offset,
            initialized: l.initialized,
            isPointer: true,
            pointerElemSize: stride,
          };
        }

        const ln = l.value === null ? 0 : Number(l.value);
        const rn = r.value === null ? 0 : Number(r.value);

        switch (expr.op) {
          case '+':
            return { value: ln + rn, initialized: true, isPointer: false };
          case '-':
            return { value: ln - rn, initialized: true, isPointer: false };
          case '*':
            return { value: ln * rn, initialized: true, isPointer: false };
          case '/':
            if (rn === 0) throw new FaultSignal('RUNTIME_ERROR', 'Division by zero.', expr.line);
            return {
              value: Number.isInteger(ln) && Number.isInteger(rn) ? Math.trunc(ln / rn) : ln / rn,
              initialized: true,
              isPointer: false,
            };
          case '%':
            if (rn === 0) throw new FaultSignal('RUNTIME_ERROR', 'Modulo by zero.', expr.line);
            return { value: Math.trunc(ln) % Math.trunc(rn), initialized: true, isPointer: false };
          case '==':
            return { value: l.value === r.value, initialized: true, isPointer: false };
          case '!=':
            return { value: l.value !== r.value, initialized: true, isPointer: false };
          case '<':
            return { value: ln < rn, initialized: true, isPointer: false };
          case '>':
            return { value: ln > rn, initialized: true, isPointer: false };
          case '<=':
            return { value: ln <= rn, initialized: true, isPointer: false };
          case '>=':
            return { value: ln >= rn, initialized: true, isPointer: false };
          default:
            return { value: 0, initialized: true, isPointer: false };
        }
      }

      case 'new': {
        const elemSize = getAlignedSlotSize(expr.allocType);
        const length = expr.isArray
          ? Math.max(1, Math.min(64, Math.trunc(Number(this.evalExpr(expr.arraySizeExpr!, line).value ?? 1))))
          : 1;
        const byteSize = getTypeByteSize(expr.allocType) * length;
        const baseAddr = this.allocHeapAddress(length * elemSize);

        const rawValues: (number | boolean | string | null | undefined)[] = [];
        const initialized: boolean[] = [];

        if (expr.isArray) {
          for (let i = 0; i < length; i++) {
            if (expr.initList && i < expr.initList.length) {
              const ev = this.evalExpr(expr.initList[i], line);
              rawValues.push(coerceToType(ev.value, expr.allocType));
              initialized.push(true);
            } else if (expr.initList || expr.zeroInit) {
              rawValues.push(coerceToType(0, expr.allocType));
              initialized.push(true);
            } else {
              rawValues.push(undefined);
              initialized.push(false);
            }
          }
        } else {
          if (expr.initExpr) {
            const ev = this.evalExpr(expr.initExpr, line);
            rawValues.push(coerceToType(ev.value, expr.allocType));
            initialized.push(true);
          } else if (expr.zeroInit) {
            rawValues.push(coerceToType(0, expr.allocType));
            initialized.push(true);
          } else {
            rawValues.push(undefined);
            initialized.push(false);
          }
        }

        const block: RuntimeHeapBlock = {
          id: `heap_${formatHex(baseAddr)}`,
          baseAddr,
          elementType: expr.allocType.base,
          pointerDepth: expr.allocType.pointerDepth,
          isArray: expr.isArray,
          length,
          elemSize,
          rawValues,
          initialized,
          status: 'ALLOCATED',
          allocatedAtLine: expr.line,
          justUpdated: true,
          byteSize,
          allocKind: 'new',
        };
        this.heapBlocks.push(block);

        return {
          value: baseAddr,
          initialized: true,
          isPointer: true,
          pointerElemSize: elemSize,
          cppType: { ...expr.allocType, pointerDepth: expr.allocType.pointerDepth + 1 },
        };
      }

      case 'sizeof': {
        if (expr.targetType) {
          return { value: getTypeByteSize(expr.targetType), initialized: true, isPointer: false };
        }
        if (expr.targetExpr?.kind === 'ident') {
          const v = this.findVariable(expr.targetExpr.name);
          if (v) {
            const sz = v.isStackArray && v.arrayLength ? getTypeByteSize(v.cppType) * v.arrayLength : getTypeByteSize(v.cppType);
            return { value: sz, initialized: true, isPointer: false };
          }
        }
        return { value: 4, initialized: true, isPointer: false };
      }

      case 'call': {
        // C malloc(bytes)
        if (expr.callee === 'malloc') {
          if (expr.args.length !== 1) {
            throw new FaultSignal('RUNTIME_ERROR', 'malloc() expects 1 byte-size argument.', expr.line);
          }
          const byteSize = Math.max(1, Math.trunc(Number(this.evalExpr(expr.args[0], line).value ?? 4)));
          const elemSize = 4;
          const length = Math.max(1, Math.min(64, Math.ceil(byteSize / elemSize)));
          const baseAddr = this.allocHeapAddress(length * elemSize);
          const block: RuntimeHeapBlock = {
            id: `heap_${formatHex(baseAddr)}`,
            baseAddr,
            elementType: 'int',
            pointerDepth: 0,
            isArray: length > 1,
            length,
            elemSize,
            rawValues: Array.from({ length }, () => undefined),
            initialized: Array.from({ length }, () => false),
            status: 'ALLOCATED',
            allocatedAtLine: expr.line,
            justUpdated: true,
            byteSize,
            allocKind: 'malloc',
          };
          this.heapBlocks.push(block);
          return {
            value: baseAddr,
            initialized: true,
            isPointer: true,
            pointerElemSize: elemSize,
            cppType: { base: 'void', pointerDepth: 1, isReference: false },
          };
        }

        // C calloc(count, elemSize)
        if (expr.callee === 'calloc') {
          if (expr.args.length !== 2) {
            throw new FaultSignal('RUNTIME_ERROR', 'calloc() expects (count, elemSize).', expr.line);
          }
          const count = Math.max(1, Math.min(64, Math.trunc(Number(this.evalExpr(expr.args[0], line).value ?? 1))));
          const unitSize = Math.max(1, Math.trunc(Number(this.evalExpr(expr.args[1], line).value ?? 4)));
          const byteSize = count * unitSize;
          const elemSize = unitSize >= 8 ? 8 : 4;
          const baseAddr = this.allocHeapAddress(count * elemSize);
          const block: RuntimeHeapBlock = {
            id: `heap_${formatHex(baseAddr)}`,
            baseAddr,
            elementType: 'int',
            pointerDepth: 0,
            isArray: count > 1,
            length: count,
            elemSize,
            rawValues: Array.from({ length: count }, () => 0),
            initialized: Array.from({ length: count }, () => true),
            status: 'ALLOCATED',
            allocatedAtLine: expr.line,
            justUpdated: true,
            byteSize,
            allocKind: 'calloc',
          };
          this.heapBlocks.push(block);
          return {
            value: baseAddr,
            initialized: true,
            isPointer: true,
            pointerElemSize: elemSize,
            cppType: { base: 'void', pointerDepth: 1, isReference: false },
          };
        }

        if (expr.callee === 'printf') {
          this.execPrintf(expr.args, expr.line);
          return { value: 0, initialized: true, isPointer: false };
        }

        const fn = this.functions.get(expr.callee);
        if (!fn) {
          throw new FaultSignal('RUNTIME_ERROR', `Unknown function '${expr.callee}'.`, expr.line);
        }
        const argResults: { evalRes: EvalResult; lval?: LValue }[] = expr.args.map((arg) => {
          let lval: LValue | undefined;
          try {
            if (arg.kind === 'ident' || (arg.kind === 'unary' && arg.op === '*') || arg.kind === 'index') {
              lval = this.resolveLValue(arg);
            }
          } catch {
            // ignore
          }
          return { evalRes: this.evalExpr(arg, line), lval };
        });

        const newFrame: RuntimeFrame = {
          id: `frame_${this.nextFrameSeq++}`,
          name: `${fn.name}()`,
          variables: [],
        };

        for (let i = 0; i < fn.params.length; i++) {
          const param = fn.params[i];
          const passed = argResults[i];
          if (param.type.isReference) {
            if (!passed?.lval) {
              throw new FaultSignal('RUNTIME_ERROR', `Reference parameter '${param.name}' requires an lvalue argument.`, expr.line);
            }
            const targetAddr = this.getLValueAddress(passed.lval);
            const aliasAddr = this.allocStackAddress(8);
            newFrame.variables.push({
              id: `var_${this.nextVarSeq++}`,
              name: param.name,
              cppType: param.type,
              address: aliasAddr,
              aliasOfAddress: targetAddr,
              rawValue: targetAddr,
              initialized: true,
              scopeDepth: 1,
              justUpdated: true,
            });
          } else {
            const addr = this.allocStackAddress(getAlignedSlotSize(param.type));
            const coerced = passed?.evalRes.initialized ? coerceToType(passed.evalRes.value, param.type) : undefined;
            newFrame.variables.push({
              id: `var_${this.nextVarSeq++}`,
              name: param.name,
              cppType: param.type,
              address: addr,
              rawValue: coerced,
              initialized: Boolean(passed?.evalRes.initialized),
              scopeDepth: 1,
              justUpdated: true,
            });
          }
        }

        this.runtimeFrames.push(newFrame);
        this.recordSnapshot(
          fn.line,
          this.getLineText(fn.line),
          `Called ${fn.name}() — pushed new stack frame.`,
          [],
          false,
          undefined,
          false
        );

        let retVal: EvalResult = { value: 0, initialized: true, isPointer: false };
        try {
          this.execBlock(fn.body, 0, false);
        } catch (sig) {
          if (sig instanceof ReturnSignal) {
            if (sig.value) retVal = sig.value;
          } else {
            throw sig;
          }
        }

        const popped = this.runtimeFrames.pop()!;
        for (const v of popped.variables) {
          if (!v.cppType.isReference) {
            this.expiredStackAddrs.add(v.address);
            if (v.elementAddresses) {
              for (const a of v.elementAddresses) this.expiredStackAddrs.add(a);
            }
          }
        }
        const leakDiags = this.checkReachabilityAndLeaks(expr.line);
        const danglingDiags = this.checkDanglingPointers(expr.line);
        this.recordSnapshot(
          expr.line,
          this.getLineText(expr.line),
          `Returned from ${fn.name}() — popped stack frame.`,
          [...leakDiags, ...danglingDiags],
          false,
          undefined,
          false
        );

        return retVal;
      }

      case 'endl':
      case 'boolalpha':
        return { value: '\n', initialized: true, isPointer: false };
    }
  }

  private getPointerTargetStatus(v: RuntimeVar): PointerTargetStatus {
    if (!v.cppType.pointerDepth) return 'none';
    if (!v.initialized) return 'uninitialized';
    if (v.rawValue === null || v.rawValue === 0) return 'null';
    if (typeof v.rawValue !== 'number') return 'none';

    const addr = v.rawValue;
    if (this.expiredStackAddrs.has(addr)) return 'dangling';
    const heapHit = this.findHeapBlockContaining(addr);
    if (heapHit) {
      if (heapHit.block.status === 'FREED') return 'dangling';
      return 'heap';
    }
    const stackHit = this.findStackVarAt(addr);
    if (stackHit) return 'stack';
    return 'dangling';
  }

  private buildSnapshotData(): {
    stackFrames: StackFrameSnapshot[];
    heapBlocks: HeapBlock[];
    arrows: PointerArrow[];
  } {
    const arrows: PointerArrow[] = [];

    const stackFrames: StackFrameSnapshot[] = this.runtimeFrames.map((rf) => ({
      id: rf.id,
      name: rf.name,
      variables: rf.variables.map((v): StackVariable => {
        const isPointer = v.cppType.pointerDepth > 0;
        const isReference = v.cppType.isReference;
        const ptrStatus = this.getPointerTargetStatus(v);

        let displayVal = formatDisplayValue(v.rawValue, v.initialized, v.cppType);
        if (isReference && v.aliasOfAddress !== undefined) {
          const heapHit = this.findHeapBlockContaining(v.aliasOfAddress);
          const stackHit = this.findStackVarAt(v.aliasOfAddress);
          if (heapHit && heapHit.block.status !== 'FREED') {
            const elemType: CppType = { base: heapHit.block.elementType, pointerDepth: heapHit.block.pointerDepth, isReference: false };
            displayVal = formatDisplayValue(heapHit.block.rawValues[heapHit.index], heapHit.block.initialized[heapHit.index], elemType);
          } else if (stackHit) {
            if (stackHit.arrayIndex !== undefined) {
              const elemType: CppType = { base: stackHit.variable.cppType.base, pointerDepth: stackHit.variable.cppType.pointerDepth, isReference: false };
              displayVal = formatDisplayValue(
                stackHit.variable.arrayRawValues![stackHit.arrayIndex],
                stackHit.variable.arrayInitialized![stackHit.arrayIndex],
                elemType
              );
            } else {
              displayVal = formatDisplayValue(stackHit.variable.rawValue, stackHit.variable.initialized, stackHit.variable.cppType);
            }
          } else {
            displayVal = '<dangling>';
          }
        }

        let arrayValues: string[] | undefined;
        if (v.isStackArray && v.arrayRawValues && v.arrayInitialized) {
          const elemType: CppType = { base: v.cppType.base, pointerDepth: v.cppType.pointerDepth, isReference: false };
          arrayValues = v.arrayRawValues.map((rv, idx) => formatDisplayValue(rv, v.arrayInitialized![idx], elemType));
          displayVal = `[${arrayValues.join(', ')}]`;
        }

        if (isPointer && v.initialized) {
          if (v.rawValue === null || v.rawValue === 0) {
            arrows.push({
              id: `arrow_${v.id}`,
              fromVarId: v.id,
              fromVarName: v.name,
              fromAddress: formatHex(v.address),
              toAddress: null,
              toTargetId: null,
              kind: 'null',
              label: 'nullptr',
            });
          } else if (typeof v.rawValue === 'number') {
            const addr = v.rawValue;
            const heapHit = this.findHeapBlockContaining(addr);
            const stackHit = this.findStackVarAt(addr);
            if (heapHit) {
              const isFreed = heapHit.block.status === 'FREED';
              arrows.push({
                id: `arrow_${v.id}`,
                fromVarId: v.id,
                fromVarName: v.name,
                fromAddress: formatHex(v.address),
                toAddress: formatHex(addr),
                toTargetId: heapHit.block.id,
                kind: isFreed ? 'dangling' : 'heap',
                label: isFreed ? 'DANGLING' : undefined,
              });
            } else if (stackHit) {
              arrows.push({
                id: `arrow_${v.id}`,
                fromVarId: v.id,
                fromVarName: v.name,
                fromAddress: formatHex(v.address),
                toAddress: formatHex(addr),
                toTargetId: stackHit.variable.id,
                kind: 'stack',
              });
            } else {
              arrows.push({
                id: `arrow_${v.id}`,
                fromVarId: v.id,
                fromVarName: v.name,
                fromAddress: formatHex(v.address),
                toAddress: formatHex(addr),
                toTargetId: null,
                kind: 'dangling',
                label: 'DANGLING',
              });
            }
          }
        } else if (isReference && v.aliasOfAddress !== undefined) {
          const heapHit = this.findHeapBlockContaining(v.aliasOfAddress);
          const stackHit = this.findStackVarAt(v.aliasOfAddress);
          const toTargetId = heapHit ? heapHit.block.id : stackHit ? stackHit.variable.id : null;
          arrows.push({
            id: `arrow_${v.id}`,
            fromVarId: v.id,
            fromVarName: v.name,
            fromAddress: formatHex(v.aliasOfAddress),
            toAddress: formatHex(v.aliasOfAddress),
            toTargetId,
            kind: toTargetId ? 'reference' : 'dangling',
            label: 'alias',
          });
        }

        return {
          id: v.id,
          name: v.name,
          type: formatCppType(v.cppType),
          parsedType: v.cppType,
          address: isReference && v.aliasOfAddress !== undefined ? formatHex(v.aliasOfAddress) : formatHex(v.address),
          aliasOfAddress: v.aliasOfAddress !== undefined ? formatHex(v.aliasOfAddress) : undefined,
          value: displayVal,
          rawValue: v.rawValue === undefined ? null : v.rawValue,
          initialized: v.initialized,
          isPointer,
          isReference,
          isArray: v.isStackArray,
          arrayLength: v.arrayLength,
          arrayValues,
          pointerTargetStatus: ptrStatus,
          frameId: rf.id,
          scopeDepth: v.scopeDepth,
          justUpdated: v.justUpdated,
        };
      }),
    }));

    const heapBlocks: HeapBlock[] = this.heapBlocks.map((b) => {
      const elemType: CppType = { base: b.elementType, pointerDepth: b.pointerDepth, isReference: false };
      return {
        id: b.id,
        address: formatHex(b.baseAddr),
        type: this.formatBlockType(b),
        elementType: b.elementType,
        isArray: b.isArray,
        length: b.length,
        values: b.rawValues.map((rv, i) => formatDisplayValue(rv, b.initialized[i], elemType)),
        rawValues: b.rawValues.map((rv) => (rv === undefined ? null : rv)),
        initialized: [...b.initialized],
        status: b.status,
        allocatedAtLine: b.allocatedAtLine,
        freedAtLine: b.freedAtLine,
        leakedAtLine: b.leakedAtLine,
        justUpdated: b.justUpdated,
        byteSize: b.byteSize,
        allocKind: b.allocKind,
      };
    });

    return { stackFrames, heapBlocks, arrows };
  }

  private recordSnapshot(
    line: number,
    statementText: string,
    explanation: string,
    newDiagnostics: Diagnostic[],
    halted: boolean,
    haltReason?: string,
    programFinished = false
  ) {
    const { stackFrames, heapBlocks, arrows } = this.buildSnapshotData();
    const stdoutText = this.stdoutChunks.join('');
    const stdoutLines = stdoutText ? stdoutText.split('\n') : [];
    this.frames.push({
      stepIndex: this.frames.length,
      line,
      statementText,
      explanation,
      stackFrames,
      heapBlocks,
      arrows,
      stdout: stdoutLines,
      stdoutText,
      diagnostics: [...this.diagnostics],
      newDiagnostics: [...newDiagnostics],
      halted,
      haltReason,
      programFinished,
    });
  }

  private buildEmptyFrame(
    stepIndex: number,
    line: number,
    statementText: string,
    explanation: string
  ): ExecutionFrame {
    return {
      stepIndex,
      line,
      statementText,
      explanation,
      stackFrames: [],
      heapBlocks: [],
      arrows: [],
      stdout: [],
      stdoutText: '',
      diagnostics: [],
      newDiagnostics: [],
      halted: false,
      programFinished: true,
    };
  }
}

export function traceCppExecution(source: string): TraceResult {
  try {
    const ast = parseCpp(source);
    const tracer = new Tracer(source);
    return tracer.run(ast);
  } catch (err) {
    if (err instanceof LexerError || err instanceof ParseError) {
      const diag: Diagnostic = {
        id: 'parse_error',
        line: err.line,
        code: 'SYNTAX_ERROR',
        severity: 'fatal',
        title: 'Syntax Error',
        message: `Line ${err.line}:${err.col} — ${err.message}`,
      };
      return {
        frames: [
          {
            stepIndex: 0,
            line: err.line,
            statementText: '',
            explanation: diag.message,
            stackFrames: [],
            heapBlocks: [],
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
        parseError: diag,
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    const diag: Diagnostic = {
      id: 'internal_error',
      line: 1,
      code: 'RUNTIME_ERROR',
      severity: 'fatal',
      title: 'Interpreter Error',
      message,
    };
    return { frames: [], parseError: diag };
  }
}

export function traceCppVisualizer(source: string): VisualizerTraceResult {
  const res = traceCppExecution(source);
  return {
    parseError: res.parseError,
    frames: res.frames.map((f) => ({
      ...f,
      language: 'cpp',
      mode: 'raw-memory',
    })),
  };
}
