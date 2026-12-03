export type LanguageId = 'cpp' | 'python' | 'java' | 'javascript' | 'htmlcss';

export type VisualizerMode = 'raw-memory' | 'object-graph' | 'dom-xray';

export type ExplanationLanguage = 'en' | 'hi';

export type RuntimeKind = 'deterministic-interpreter' | 'live-sandboxed-dom';

export type BaseType = 'int' | 'float' | 'double' | 'char' | 'bool' | 'string' | 'void';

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

export type HeapObjectKind = 'list' | 'tuple' | 'dict' | 'array' | 'object' | 'instance' | 'string' | 'closure';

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
  isMutable?: boolean;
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
  waitingForInput?: {
    line: number;
    promptLabel: string;
    expectedType: string;
  };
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

// ==========================================
// Learn & Understand / Static & Trace Analysis Types
// ==========================================

export interface LocalizedText {
  en: string;
  hi: string;
}

export interface LineExplanation {
  line: number;
  code: string;
  category:
    | 'declaration'
    | 'pointer'
    | 'memory'
    | 'function'
    | 'control'
    | 'output'
    | 'markup'
    | 'style'
    | 'comment'
    | 'unsupported'
    | 'other';
  isUnsupported?: boolean;
  what: LocalizedText;
  why: LocalizedText;
  how: LocalizedText;
  whatChanges: LocalizedText;
}

export interface BeginnerAnalogy {
  id: string;
  concept: string;
  title: LocalizedText;
  analogy: LocalizedText;
  exampleInCode?: string;
}

export type FlowchartNodeKind = 'start' | 'input' | 'process' | 'decision' | 'loop' | 'output' | 'end';

export interface FlowchartNode {
  id: string;
  kind: FlowchartNodeKind;
  label: string;
  line: number;
  x: number;
  y: number;
}

export interface FlowchartEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  isLoopBack?: boolean;
}

export interface FlowchartGraph {
  nodes: FlowchartNode[];
  edges: FlowchartEdge[];
}

export interface WatchedVariable {
  id: string;
  name: string;
  type: string;
  currentValue: string;
  previousValue: string | null;
  changed: boolean;
  isNew: boolean;
  scope: string;
  memoryInfo: string;
}

export interface CodeSummaryReport {
  purpose: LocalizedText;
  mainFunctions: string[];
  inputs: string[];
  outputs: string[];
  importantLogic: LocalizedText[];
  conceptsUsed: string[];
}

export interface ErrorExplanation {
  diagnosticId: string;
  line: number;
  category: 'syntax' | 'runtime' | 'logical' | 'unsupported';
  severity: DiagnosticSeverity;
  title: string;
  whatWentWrong: LocalizedText;
  whereOccurred: string;
  whyHappened: LocalizedText;
  howToFix: LocalizedText;
}

export interface ComplexityReport {
  timeComplexity: string;
  spaceComplexity: string;
  loopCount: number;
  maxLoopDepth: number;
  hasRecursion: boolean;
  hasDynamicAllocation: boolean;
  confidence: 'exact' | 'approximate' | 'unknown';
  reasoning: LocalizedText[];
  disclaimer: LocalizedText;
}

export type ConceptLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface ConceptTag {
  id: string;
  name: string;
  level: ConceptLevel;
  description: LocalizedText;
}

export interface LearningPathStep {
  id: string;
  level: ConceptLevel;
  topic: string;
  status: 'completed-in-code' | 'recommended-next' | 'upcoming';
  reason: LocalizedText;
}

export interface QualityTip {
  id: string;
  line?: number;
  kind: 'definite-issue' | 'optional-improvement';
  category: 'readability' | 'naming' | 'organization' | 'duplication' | 'possible-bug' | 'maintainability';
  title: string;
  suggestion: LocalizedText;
}

export interface GlossaryEntry {
  term: string;
  category: string;
  shortDef: LocalizedText;
  example: string;
  languages: LanguageId[];
  matchPattern?: string;
}

export interface QuizQuestion {
  id: string;
  kind: 'predict-output' | 'mcq' | 'concept' | 'challenge';
  difficulty: ConceptLevel;
  prompt: LocalizedText;
  options?: string[];
  correctAnswer: string;
  hints: LocalizedText[];
  explanation: LocalizedText;
}

export interface ComparisonResult {
  summary: LocalizedText;
  changedLines: { lineA?: string; lineB?: string; lineNumber: number; status: 'same' | 'modified' | 'added' | 'removed' }[];
  outputA: string;
  outputB: string;
  canVerifyBehavior: boolean;
  verificationNotice?: LocalizedText;
  logicDiff: LocalizedText;
  readabilityNote: LocalizedText;
  efficiencyNote: LocalizedText;
  whyOutputDiffers: LocalizedText;
  recommendation: LocalizedText;
}

