import { LanguageId, PresetSnippet, RuntimeKind, VisualizerTraceResult } from './types';
import { traceCppVisualizer } from './cpp/interpreter';
import { CPP_PRESETS } from './cpp/presets';
import { tracePythonVisualizer } from './python/interpreter';
import { PYTHON_PRESETS } from './python/presets';
import { traceJavaVisualizer } from './javaJs/javaInterpreter';
import { traceJsVisualizer } from './javaJs/jsInterpreter';
import { JAVA_PRESETS, JS_PRESETS } from './javaJs/presets';
import { traceHtmlCssVisualizer } from './htmlCss/interpreter';
import { HTML_CSS_PRESETS } from './htmlCss/presets';

export interface LanguageConfig {
  id: LanguageId;
  label: string;
  shortLabel: string;
  fileName: string;
  runtimeKind: RuntimeKind;
  runtimeBadge: string;
  presets: PresetSnippet[];
  trace: (source: string, stdin?: string) => VisualizerTraceResult;
}

export const LANGUAGES: LanguageConfig[] = [
  {
    id: 'cpp',
    label: 'C / C++',
    shortLabel: 'C / C++',
    fileName: 'main.cpp',
    runtimeKind: 'deterministic-interpreter',
    runtimeBadge: 'Deterministic Subset Interpreter',
    presets: CPP_PRESETS,
    trace: traceCppVisualizer,
  },
  {
    id: 'python',
    label: 'Python',
    shortLabel: 'Python',
    fileName: 'main.py',
    runtimeKind: 'deterministic-interpreter',
    runtimeBadge: 'Deterministic Subset Interpreter',
    presets: PYTHON_PRESETS,
    trace: tracePythonVisualizer,
  },
  {
    id: 'java',
    label: 'Java',
    shortLabel: 'Java',
    fileName: 'Main.java',
    runtimeKind: 'deterministic-interpreter',
    runtimeBadge: 'Deterministic Subset Interpreter',
    presets: JAVA_PRESETS,
    trace: traceJavaVisualizer,
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    shortLabel: 'JS',
    fileName: 'index.js',
    runtimeKind: 'deterministic-interpreter',
    runtimeBadge: 'Deterministic Subset Interpreter',
    presets: JS_PRESETS,
    trace: traceJsVisualizer,
  },
  {
    id: 'htmlcss',
    label: 'HTML / CSS',
    shortLabel: 'HTML/CSS',
    fileName: 'index.html',
    runtimeKind: 'live-sandboxed-dom',
    runtimeBadge: 'Live Browser Sandboxed DOM',
    presets: HTML_CSS_PRESETS,
    trace: traceHtmlCssVisualizer,
  },
];

export function getLanguageConfig(id: LanguageId): LanguageConfig {
  return LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
}
