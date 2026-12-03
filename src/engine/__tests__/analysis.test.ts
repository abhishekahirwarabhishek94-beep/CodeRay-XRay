import { describe, expect, it } from 'vitest';
import { getLanguageConfig } from '../index';
import { tracePythonVisualizer } from '../python/interpreter';
import { explainCodeLines, getBeginnerAnalogies } from '../analysis/lineExplainer';
import { buildFlowchart } from '../analysis/flowchartBuilder';
import { buildVariableWatch } from '../analysis/variableWatch';
import {
  analyzeCodeSummary,
  analyzeComplexity,
  buildMiniLearningPath,
  detectConcepts,
  generateQualityTips,
} from '../analysis/codeInsights';
import { explainDiagnostics } from '../analysis/errorExplainer';
import {
  CODE_GLOSSARY,
  compareCodeSnippets,
  generateLearningQuestions,
  getDefaultComparePair,
} from '../analysis/learningGenerator';

describe('CodeRay X-Ray Educational Analysis & Engine Additions', () => {
  it('supports Python immutable tuples and rejects tuple item mutation', () => {
    const okTrace = tracePythonVisualizer(`coords = (10, 20)\nprint(coords[1])`);
    expect(okTrace.parseError).toBeUndefined();
    const lastOk = okTrace.frames[okTrace.frames.length - 1];
    expect(lastOk.stdoutText).toBe('20\n');
    expect(lastOk.heapObjects![0].kind).toBe('tuple');
    expect(lastOk.heapObjects![0].isMutable).toBe(false);

    const errTrace = tracePythonVisualizer(`t = (1, 2)\nt[0] = 9`);
    const lastErr = errTrace.frames[errTrace.frames.length - 1];
    expect(lastErr.halted).toBe(true);
    expect(lastErr.diagnostics[0].message).toContain('tuple');
  });

  it('produces English and Hindi line-by-line explanations and beginner analogies', () => {
    const cppCfg = getLanguageConfig('cpp');
    const code = cppCfg.presets[0].code;
    const lines = explainCodeLines(code, 'cpp');
    expect(lines.length).toBe(code.split(/\r?\n/).length);
    for (const item of lines) {
      expect(item.what.en.length).toBeGreaterThan(0);
      expect(item.what.hi.length).toBeGreaterThan(0);
    }

    const analogies = getBeginnerAnalogies(code, 'cpp');
    expect(analogies.some((a) => a.id === 'ptr-house')).toBe(true);
    for (const analogy of analogies) {
      expect(analogy.exampleInCode && analogy.exampleInCode.length > 0).toBe(true);
    }

    const unsupportedPy = explainCodeLines(`squares = [x * x for x in range(5)]`, 'python');
    expect(unsupportedPy[0].isUnsupported).toBe(true);
    expect(unsupportedPy[0].category).toBe('unsupported');
    expect(unsupportedPy[0].what.hi.length).toBeGreaterThan(0);
  });

  it('generates structured flowcharts with loop, decision, output, start, and end nodes', () => {
    const code = `
for i in range(3):
    if i == 1:
        print(i)
    else:
        print(0)
`;
    const graph = buildFlowchart(code, 'python');
    expect(graph.nodes.some((n) => n.kind === 'start')).toBe(true);
    expect(graph.nodes.some((n) => n.kind === 'loop')).toBe(true);
    expect(graph.nodes.some((n) => n.kind === 'decision')).toBe(true);
    expect(graph.nodes.some((n) => n.kind === 'output')).toBe(true);
    expect(graph.nodes.some((n) => n.kind === 'end')).toBe(true);
    expect(graph.edges.some((e) => e.isLoopBack)).toBe(true);
  });

  it('computes Variable Watch diffs including C++ heap-target status across Dry Run steps', () => {
    const cfg = getLanguageConfig('cpp');
    const trace = cfg.trace(cfg.presets[0].code);
    const mutationIdx = trace.frames.findIndex((f) => f.statementText.includes('*p = 25'));
    expect(mutationIdx).toBeGreaterThan(0);
    const watch = buildVariableWatch(trace.frames, mutationIdx);
    const xWatch = watch.find((w) => w.name === 'x');
    expect(xWatch).toBeDefined();
    expect(xWatch!.previousValue).toBe('10');
    expect(xWatch!.currentValue).toBe('25');
    expect(xWatch!.changed).toBe(true);

    const heapTrace = cfg.trace(`int main() {\n  int* hp = new int(42);\n  *hp = 99;\n  return 0;\n}`);
    const hpMutIdx = heapTrace.frames.findIndex((f) => f.statementText.includes('*hp = 99'));
    expect(hpMutIdx).toBeGreaterThan(0);
    const hpWatch = buildVariableWatch(heapTrace.frames, hpMutIdx);
    const hpEntry = hpWatch.find((w) => w.name === 'hp');
    expect(hpEntry?.memoryInfo).toContain('ALLOCATED: 99');
  });

  it('analyzes complexity, concepts, learning path, summary, and quality tips', () => {
    const nestedLoopCode = `
int main() {
    for (int i = 0; i < 3; i++) {
        for (int j = 0; j < 2; j++) {
            std::cout << i << std::endl;
        }
    }
    return 0;
}
`;
    const complexity = analyzeComplexity(nestedLoopCode, 'cpp');
    expect(complexity.loopCount).toBe(2);
    expect(complexity.maxLoopDepth).toBe(2);
    expect(complexity.timeComplexity).toBe('O(n²)');

    const concepts = detectConcepts(nestedLoopCode, 'cpp');
    expect(concepts.some((c) => c.id === 'loops')).toBe(true);
    const path = buildMiniLearningPath(concepts);
    expect(path.some((p) => p.status === 'recommended-next')).toBe(true);

    const trace = getLanguageConfig('cpp').trace(nestedLoopCode);
    const summary = analyzeCodeSummary(nestedLoopCode, 'cpp', trace.frames);
    expect(summary.outputs.length).toBeGreaterThan(0);

    const leakCode = `int main() { int* p = new int(5); delete p; return 0; }`;
    const tips = generateQualityTips(leakCode, 'cpp');
    expect(tips.some((t) => t.id === 'cpp-null-after-free')).toBe(true);
  });

  it('explains diagnostics in EN/HI and generates quizzes, glossary, and code comparisons', () => {
    const cfg = getLanguageConfig('cpp');
    const faultTrace = cfg.trace(`int main() { int* p = nullptr; *p = 5; return 0; }`);
    const last = faultTrace.frames[faultTrace.frames.length - 1];
    const explained = explainDiagnostics(last.diagnostics, '', 'cpp');
    expect(explained).toHaveLength(1);
    expect(explained[0].category).toBe('runtime');
    expect(explained[0].howToFix.hi.length).toBeGreaterThan(0);

    const pyCfg = getLanguageConfig('python');
    const pyTrace = pyCfg.trace(pyCfg.presets[0].code);
    const questions = generateLearningQuestions(pyCfg.presets[0].code, 'python', pyTrace.frames);
    expect(questions.some((q) => q.kind === 'predict-output')).toBe(true);
    expect(questions.some((q) => q.kind === 'mcq')).toBe(true);

    const pair = getDefaultComparePair('python');
    const cmp = compareCodeSnippets(pair.codeA, pair.codeB, 'python', pyCfg.trace);
    expect(cmp.changedLines.some((l) => l.status === 'modified')).toBe(true);
    expect(cmp.outputA).not.toBe(cmp.outputB);

    expect(CODE_GLOSSARY.length).toBeGreaterThanOrEqual(8);
  });
});
