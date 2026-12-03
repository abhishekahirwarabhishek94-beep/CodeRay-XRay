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
  analyzePredictionMistake,
  CODE_GLOSSARY,
  compareCodeSnippets,
  detectRelevantGlossaryTerms,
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

  it('produces English and Hindi line-by-line explanations, beginner analogies, and unsupported notices', () => {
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

  it('classifies complexity accurately as exact, approximate, or unknown', () => {
    const exactCode = `
int main() {
    for (int i = 0; i < 3; i++) {
        for (int j = 0; j < 2; j++) {
            std::cout << i << std::endl;
        }
    }
    return 0;
}
`;
    const exact = analyzeComplexity(exactCode, 'cpp', false);
    expect(exact.loopCount).toBe(2);
    expect(exact.maxLoopDepth).toBe(2);
    expect(exact.timeComplexity).toBe('O(n²)');
    expect(exact.confidence).toBe('exact');

    const approxWhile = analyzeComplexity(`x = 5\nwhile x > 0:\n    x -= 1`, 'python', false);
    expect(approxWhile.confidence).toBe('approximate');

    const unknownParseErr = analyzeComplexity(`int main( {`, 'cpp', true);
    expect(unknownParseErr.confidence).toBe('unknown');
    expect(unknownParseErr.timeComplexity).toBe('Unknown');

    const unknownUnsupported = analyzeComplexity(`switch(x) { case 1: break; }`, 'cpp', false);
    expect(unknownUnsupported.confidence).toBe('unknown');
  });

  it('detects concepts accurately without false claims, builds learning path, summary, and separates definite vs optional quality tips', () => {
    const simpleCpp = `int x = 10;\nint y = x + 5;`;
    const simpleConcepts = detectConcepts(simpleCpp, 'cpp');
    expect(simpleConcepts.some((c) => c.id === 'variables')).toBe(true);
    expect(simpleConcepts.some((c) => c.id === 'functions')).toBe(false);
    expect(simpleConcepts.some((c) => c.id === 'loops')).toBe(false);

    const path = buildMiniLearningPath(simpleConcepts, ['conditionals']);
    expect(path.find((p) => p.id === 'conditionals')?.status).toBe('completed-in-code');
    expect(path.some((p) => p.status === 'recommended-next')).toBe(true);

    const leakCfg = getLanguageConfig('cpp');
    const leakCode = leakCfg.presets.find((p) => p.id === 'cpp-memory-leak')!.code;
    const leakTrace = leakCfg.trace(leakCode);
    const summary = analyzeCodeSummary(leakCode, 'cpp', leakTrace.frames);
    expect(summary.conceptsUsed.length).toBeGreaterThan(0);

    const tips = generateQualityTips(leakCode, 'cpp', leakTrace.frames);
    expect(tips.some((t) => t.kind === 'definite-issue')).toBe(true);
    expect(tips.some((t) => t.kind === 'optional-improvement')).toBe(true);
  });

  it('explains diagnostics & unsupported constructs, generates leveled quizzes, checks predictions, filters glossary, and flags unverified comparisons', () => {
    const cfg = getLanguageConfig('cpp');
    const faultTrace = cfg.trace(`int main() { int* p = nullptr; *p = 5; return 0; }`);
    const last = faultTrace.frames[faultTrace.frames.length - 1];
    const explained = explainDiagnostics(last.diagnostics, `try { int x = 1; }`, 'cpp');
    expect(explained.some((e) => e.category === 'runtime')).toBe(true);
    expect(explained.some((e) => e.category === 'unsupported')).toBe(true);

    const pyCfg = getLanguageConfig('python');
    const pyTrace = pyCfg.trace(pyCfg.presets[0].code);
    const questions = generateLearningQuestions(pyCfg.presets[0].code, 'python', pyTrace.frames);
    expect(questions.some((q) => q.difficulty === 'Beginner')).toBe(true);
    expect(questions.some((q) => q.difficulty === 'Intermediate')).toBe(true);
    expect(questions.some((q) => q.difficulty === 'Advanced')).toBe(true);
    for (const q of questions) {
      expect(q.hints.length).toBeGreaterThanOrEqual(2);
    }

    const mistake = analyzePredictionMistake('wrong', pyTrace.frames[pyTrace.frames.length - 1].stdoutText, pyTrace.frames, 'python');
    expect(mistake.en.length).toBeGreaterThan(0);
    expect(mistake.hi.length).toBeGreaterThan(0);

    const relevantGlossary = detectRelevantGlossaryTerms(pyCfg.presets[0].code, 'python');
    expect(relevantGlossary.some((g) => g.term === 'Array / List')).toBe(true);
    expect(CODE_GLOSSARY.length).toBeGreaterThanOrEqual(15);

    const pair = getDefaultComparePair('python');
    const cmpOk = compareCodeSnippets(pair.codeA, pair.codeB, 'python', pyCfg.trace);
    expect(cmpOk.canVerifyBehavior).toBe(true);
    expect(cmpOk.logicDiff.en.length).toBeGreaterThan(0);
    expect(cmpOk.efficiencyNote.en.length).toBeGreaterThan(0);

    const cmpBroken = compareCodeSnippets(`a = [x for x in range(3)]`, pair.codeB, 'python', pyCfg.trace);
    expect(cmpBroken.canVerifyBehavior).toBe(false);
    expect(cmpBroken.verificationNotice).toBeDefined();
  });
});
