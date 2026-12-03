import { VisualizerTraceResult } from '../types';
import { parseHtmlDomTree } from './parser';

export function traceHtmlCssVisualizer(source: string): VisualizerTraceResult {
  const domTree = parseHtmlDomTree(source);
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
        diagnostics: [],
        newDiagnostics: [],
        halted: false,
        programFinished: true,
        domTree,
      },
    ],
  };
}
