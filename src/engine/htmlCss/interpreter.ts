import { Diagnostic, VisualizerTraceResult } from '../types';
import { parseHtmlDomTreeWithDiagnostics } from './parser';

export function traceHtmlCssVisualizer(source: string): VisualizerTraceResult {
  const { root, warnings } = parseHtmlDomTreeWithDiagnostics(source);
  const diagnostics: Diagnostic[] = warnings.map((w, idx) => ({
    id: `html_warn_${idx + 1}`,
    line: w.line,
    code: 'SYNTAX_ERROR',
    severity: 'warning',
    title: 'HTML Structure Warning',
    message: w.message,
  }));

  return {
    frames: [
      {
        language: 'htmlcss',
        mode: 'dom-xray',
        stepIndex: 0,
        line: 1,
        statementText: 'Live DOM & CSS Box Model',
        explanation:
          'Live Auto-Render active. Hover or click any DOM node to inspect its CSS Box Model in the preview.',
        stackFrames: [],
        heapBlocks: [],
        heapObjects: [],
        arrows: [],
        stdout: [],
        stdoutText: '',
        diagnostics,
        newDiagnostics: diagnostics,
        halted: false,
        programFinished: true,
        domTree: root,
      },
    ],
  };
}
