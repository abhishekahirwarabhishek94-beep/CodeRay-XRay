export type LanguageId = 'cpp' | 'python' | 'java' | 'javascript' | 'htmlcss';

export type VisualizerMode = 'raw-memory' | 'object-graph' | 'dom-xray';

export type BaseType = 'int' | 'float' | 'double' | 'char' | 'bool' | 'void';

export interface CppType {
  base: BaseType;
  pointerDepth: number; // 0 = value, 1 = *, 2 = **, etc.
  isReference: boolean; // true for T&
  isArray?: boolean;
  arraySize?: number;
}

export type DiagnosticSeverity = 'info' | 'warning' | 'error' | 'fatal';

export type DiagnosticCode =
  | 'MEMORY_LEAK'
  | 'DANGLING_POINTER'
  | 'SEGFAULT_NULL'
  | 'SEGFAULT_UAF'
  | 'SEGFAULT_UNINIT'
  | 'DOUBLE_FREE'
  | 'INVALID_DELETE'
  | 'SYNTAX_ERROR'
  | 'RUNTIME_ERROR'
  | 'UNINITIALIZED_READ';

export interface Diagnostic {
  id: string;
  line: number;
  code: DiagnosticCode;
  severity: DiagnosticSeverity;
  title: string;
  message: string;
  relatedAddress?: string;
  relatedVar?: string;
}

export type PointerTargetStatus =
  | 'stack'
  | 'heap'
  | 'freed'
  | 'null'
  | 'dangling'
  | 'uninitialized'
  | 'none';

export interface StackVariable {
  id: string;
  name: string;
  type: string;
  parsedType?: CppType;
  address: string;
  aliasOfAddress?: string;
  value: string;
  rawValue: number | boolean | string | null;
  initialized: boolean;
  isPointer: boolean;
  isReference: boolean;
  isArray?: boolean;
  arrayLength?: number;
  arrayValues?: string[];
  pointerTargetStatus: PointerTargetStatus;
  targetObjectId?: string;
  frameId: string;
  scopeDepth: number;
  justUpdated?: boolean;
}

export interface StackFrameSnapshot {
  id: string;
  name: string;
  variables: StackVariable[];
}

export type HeapStatus = 'ALLOCATED' | 'FREED' | 'LEAKED';

export interface HeapBlock {
  id: string;
  address: string;
  type: string;
  elementType: BaseType;
  isArray: boolean;
  length: number;
  values: string[];
  rawValues: (number | boolean | string | null)[];
  initialized: boolean[];
  status: HeapStatus;
  allocatedAtLine: number;
  freedAtLine?: number;
  leakedAtLine?: number;
  justUpdated?: boolean;
  byteSize: number;
  allocKind?: 'new' | 'malloc' | 'calloc';
}

export type HeapObjectKind = 'list' | 'dict' | 'array' | 'object' | 'instance' | 'string' | 'closure';

export interface HeapObjectEntry {
  key: string;
  value: string;
  isRef?: boolean;
  targetObjectId?: string;
}

export interface HeapObjectSnapshot {
  id: string;
  label: string;
  typeName: string;
  kind: HeapObjectKind;
  refCount: number;
  entries: HeapObjectEntry[];
  scalarPreview?: string;
  pooled?: boolean;
  justUpdated?: boolean;
}

export interface PointerArrow {
  id: string;
  fromVarId: string;
  fromVarName: string;
  fromAddress: string;
  toAddress: string | null;
  toTargetId: string | null;
  kind: 'stack' | 'heap' | 'dangling' | 'null' | 'reference' | 'object';
  label?: string;
}

export interface DomNodeSnapshot {
  xrayId: string;
  tagName: string;
  idAttr?: string;
  classList: string[];
  attributes: Record<string, string>;
  textPreview?: string;
  children: DomNodeSnapshot[];
}

export interface BoxModelMetrics {
  xrayId: string;
  tagName: string;
  selectorLabel: string;
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  border: { top: number; right: number; bottom: number; left: number };
  padding: { top: number; right: number; bottom: number; left: number };
  display: string;
  position: string;
  boxSizing: string;
}

export interface ExecutionFrame {
  stepIndex: number;
  line: number;
  statementText: string;
  explanation: string;
  stackFrames: StackFrameSnapshot[];
  heapBlocks: HeapBlock[];
  heapObjects?: HeapObjectSnapshot[];
  arrows: PointerArrow[];
  stdout: string[];
  stdoutText: string;
  diagnostics: Diagnostic[];
  newDiagnostics: Diagnostic[];
  halted: boolean;
  haltReason?: string;
  programFinished: boolean;
}

export interface VisualizerFrame extends ExecutionFrame {
  language: LanguageId;
  mode: VisualizerMode;
  domTree?: DomNodeSnapshot | null;
}

export interface TraceResult {
  frames: ExecutionFrame[];
  parseError?: Diagnostic;
}

export interface VisualizerTraceResult {
  frames: VisualizerFrame[];
  parseError?: Diagnostic;
}

export interface PresetSnippet {
  id: string;
  language?: LanguageId;
  title: string;
  badge: string;
  description: string;
  code: string;
}
