import { describe, expect, it } from 'vitest';
import { getLanguageConfig, LANGUAGES } from '../index';
import { tracePythonVisualizer } from '../python/interpreter';
import { traceJsVisualizer } from '../javaJs/jsInterpreter';
import { traceJavaVisualizer } from '../javaJs/javaInterpreter';
import { parseHtmlDomTreeWithDiagnostics, parseSandboxMessage } from '../htmlCss/parser';
import { traceHtmlCssVisualizer } from '../htmlCss/interpreter';
import { explainDiagnostics } from '../analysis/errorExplainer';
import {
  DEFAULT_SANDBOX_PREFERENCES,
  loadSandboxPreferences,
} from '../../utils/settingsStorage';
import { Diagnostic } from '../types';

describe('Security, Settings Transparency & Hardened Language Engines', () => {
  it('enforces safe default settings with AI assistance disabled and zero API keys', () => {
    expect(DEFAULT_SANDBOX_PREFERENCES.aiAssistEnabled).toBe(false);
    expect(DEFAULT_SANDBOX_PREFERENCES.explanationLang).toBe('en');
    expect(DEFAULT_SANDBOX_PREFERENCES.learningDock).toBe('bottom');
    const loaded = loadSandboxPreferences();
    expect(loaded.aiAssistEnabled).toBe(false);
  });

  it('uses explicit, honest runtime badges across all 5 supported languages', () => {
    for (const cfg of LANGUAGES) {
      if (cfg.id === 'htmlcss') {
        expect(cfg.runtimeKind).toBe('live-sandboxed-dom');
        expect(cfg.runtimeBadge).toBe('Live Browser Sandboxed DOM');
      } else {
        expect(cfg.runtimeKind).toBe('deterministic-interpreter');
        expect(cfg.runtimeBadge).toBe('Deterministic Subset Interpreter');
      }
    }
  });

  it('strictly validates sandboxed iframe postMessage payloads via parseSandboxMessage', () => {
    // Reject non-objects and malformed payloads
    expect(parseSandboxMessage(null)).toBeNull();
    expect(parseSandboxMessage('XRAY_METRICS')).toBeNull();
    expect(parseSandboxMessage([])).toBeNull();
    expect(parseSandboxMessage({ type: 'XRAY_NODE_CLICKED', xrayId: 'root.0"]' })).toBeNull();
    expect(parseSandboxMessage({ type: 'XRAY_NODE_CLICKED', xrayId: 'div.0' })).toBeNull();
    expect(parseSandboxMessage({ type: 'UNKNOWN', xrayId: 'root.0' })).toBeNull();

    // Reject malformed metrics (negative dimensions, NaN, bad tagName)
    expect(
      parseSandboxMessage({
        type: 'XRAY_METRICS',
        metrics: {
          xrayId: 'root.0',
          tagName: '<script>',
          selectorLabel: 'div',
          width: -5,
          height: 20,
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
          border: { top: 0, right: 0, bottom: 0, left: 0 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
          display: 'block',
          position: 'static',
          boxSizing: 'border-box',
        },
      })
    ).toBeNull();

    // Accept well-formed XRAY_NODE_CLICKED and XRAY_METRICS
    expect(parseSandboxMessage({ type: 'XRAY_NODE_CLICKED', xrayId: 'root.0.2' })).toEqual({
      type: 'XRAY_NODE_CLICKED',
      xrayId: 'root.0.2',
    });

    const validMetrics = {
      type: 'XRAY_METRICS',
      metrics: {
        xrayId: 'root.0.1',
        tagName: 'div',
        selectorLabel: 'div.card',
        width: 120,
        height: 48,
        margin: { top: 8, right: 8, bottom: 8, left: 8 },
        border: { top: 1, right: 1, bottom: 1, left: 1 },
        padding: { top: 12, right: 12, bottom: 12, left: 12 },
        display: 'flex',
        position: 'relative',
        boxSizing: 'border-box',
      },
    };
    expect(parseSandboxMessage(validMetrics)).toEqual(validMetrics);
  });

  it('reports Python mutability/aliasing vs immutable rebinding metadata clearly', () => {
    const code = `
x = 10
x = 20
nums = [1, 2]
alias = nums
alias[0] = 99
t = (5, 6)
`;
    const res = tracePythonVisualizer(code);
    expect(res.parseError).toBeUndefined();
    const rebindFrame = res.frames.find((f) => f.line === 3);
    expect(rebindFrame?.explanation).toContain('Rebound');
    expect(rebindFrame?.explanation).toContain('immutable');

    const aliasFrame = res.frames.find((f) => f.line === 5);
    expect(aliasFrame?.explanation).toContain('Aliased');
    expect(aliasFrame?.explanation).toContain('mutable');

    const last = res.frames[res.frames.length - 1];
    const listObj = last.heapObjects?.find((o) => o.kind === 'list');
    const tupleObj = last.heapObjects?.find((o) => o.kind === 'tuple');
    expect(listObj?.isMutable).toBe(true);
    expect(listObj?.refCount).toBe(2);
    expect(tupleObj?.isMutable).toBe(false);
  });

  it('surfaces JavaScript closure retention and Java String Pool immutability metadata', () => {
    const jsRes = traceJsVisualizer(`
function outer() {
  let hits = 0;
  return function hit() {
    hits += 1;
    return hits;
  };
}
const fn = outer();
console.log(fn());
`);
    expect(jsRes.parseError).toBeUndefined();
    const declFrame = jsRes.frames.find((f) => f.explanation.includes('lexical scope alive on Heap'));
    expect(declFrame).toBeDefined();
    expect(declFrame?.statementText).toContain('const fn');
    const lastJs = jsRes.frames[jsRes.frames.length - 1];
    const closureCard = lastJs.heapObjects?.find((o) => o.kind === 'closure');
    expect(closureCard?.label).toContain('Closure Scope');
    expect(closureCard?.isMutable).toBe(true);

    const javaRes = traceJavaVisualizer(`
public class Main {
  public static void main(String[] args) {
    String a = "Hi";
    String b = new String("Hi");
    System.out.println(a == b);
  }
}
`);
    const pooledFrame = javaRes.frames.find((f) => f.statementText.includes('String a'));
    expect(pooledFrame?.explanation).toContain('String Pool');
    const heapStrFrame = javaRes.frames.find((f) => f.statementText.includes('String b'));
    expect(heapStrFrame?.explanation).toContain('bypasses String Pool');
    const lastJava = javaRes.frames[javaRes.frames.length - 1];
    expect(lastJava.heapObjects?.every((o) => o.isMutable === false)).toBe(true);
  });

  it('detects HTML unclosed tags and duplicate element IDs in DOM diagnostics', () => {
    const brokenHtml = `
<div id="hero">Title</div>
<section id="hero">
  <p>Missing closing section tag
`;
    const parsed = parseHtmlDomTreeWithDiagnostics(brokenHtml);
    expect(parsed.warnings.some((w) => w.message.includes('Duplicate id="hero"'))).toBe(true);
    expect(parsed.warnings.some((w) => w.message.includes('Unclosed <section>'))).toBe(true);

    const htmlFrame = traceHtmlCssVisualizer(brokenHtml).frames[0];
    expect(htmlFrame.diagnostics.length).toBeGreaterThanOrEqual(2);

    const cssAndVoidBroken = `
<style>.card { color: red;</style>
<img src="logo.png"></img>
`;
    const parsed2 = parseHtmlDomTreeWithDiagnostics(cssAndVoidBroken);
    expect(parsed2.warnings.some((w) => w.message.includes('CSS syntax warning'))).toBe(true);
    expect(parsed2.warnings.some((w) => w.message.includes('Void element <img>'))).toBe(true);
  });

  it('tracks Python nested transitive reference counts, clear(), and local vs global scalar frames', () => {
    const pyCode = `
g = 100
def add_one(v):
    local_sum = v + 1
    return local_sum
res = add_one(g)
inner = [1, 2]
outer = [inner]
inner = None
outer.clear()
`;
    const pyRes = tracePythonVisualizer(pyCode);
    expect(pyRes.parseError).toBeUndefined();
    const callFrame = pyRes.frames.find((f) => f.stackFrames.length === 2 && f.stackFrames[1].variables.some((v) => v.name === 'local_sum'));
    expect(callFrame).toBeDefined();
    expect(callFrame!.stackFrames[0].variables.find((v) => v.name === 'g')?.address).toBe('global frame');
    expect(callFrame!.stackFrames[1].variables.find((v) => v.name === 'local_sum')?.address).toBe('local frame');

    // When inner = None ran while outer still held inner, inner MUST still stay alive in heapObjects
    const afterUnbindInner = pyRes.frames.find((f) => f.statementText.includes('inner = None'));
    expect(afterUnbindInner?.heapObjects?.some((o) => o.kind === 'list' && o.entries.length === 2)).toBe(true);

    const afterClear = pyRes.frames[pyRes.frames.length - 1];
    expect(afterClear.heapObjects?.find((o) => o.kind === 'list')?.entries).toHaveLength(0);
  });

  it('enforces JS const bindings, captures lexical metadata, and exposes Java this + String Pool addresses', () => {
    const constReassign = traceJsVisualizer(`
const limit = 5;
limit = 6;
`);
    const lastConstErr = constReassign.frames[constReassign.frames.length - 1];
    expect(lastConstErr.halted).toBe(true);
    expect(lastConstErr.diagnostics[0].message).toContain("Assignment to constant variable 'limit'");

    const constArr = traceJsVisualizer(`
const items = [1];
items.push(2);
`);
    expect(constArr.frames[constArr.frames.length - 1].halted).toBe(false);
    expect(constArr.frames[constArr.frames.length - 1].heapObjects?.[0].entries).toHaveLength(2);

    const javaThisRes = traceJavaVisualizer(`
class Node {
  int val;
  Node(int v) { this.val = v; }
  void update(int v) { this.val = v; }
}
public class Main {
  public static void main(String[] args) {
    String p = "pool";
    String h = new String("pool");
    Node n = new Node(1);
    n.update(9);
  }
}
`);
    const ctorOrMethodFrame = javaThisRes.frames.find((f) =>
      f.stackFrames.some((sf) => sf.variables.some((v) => v.name === 'this'))
    );
    expect(ctorOrMethodFrame).toBeDefined();
    const lastJ = javaThisRes.frames[javaThisRes.frames.length - 1];
    const mainVars = lastJ.stackFrames[0].variables;
    expect(mainVars.find((v) => v.name === 'p')?.address).toContain('String Pool');
    expect(mainVars.find((v) => v.name === 'h')?.address).toContain('JVM Heap');
  });

  it('handles C/C++ syntax errors, runtime pointer segfaults, double free vs invalid delete, recursion, and uninitialized-read bilingual diagnostics', () => {
    const cpp = getLanguageConfig('cpp');
    const syntaxErr = cpp.trace(`int main() {\n  int x = 5\n  return 0;\n}`);
    expect(syntaxErr.parseError).toBeDefined();
    expect(syntaxErr.frames[0].diagnostics[0].code).toBe('SYNTAX_ERROR');

    const segfault = cpp.trace(`int main() {\n  int* p = new int(7);\n  delete p;\n  *p = 9;\n  return 0;\n}`);
    const lastSeg = segfault.frames[segfault.frames.length - 1];
    expect(lastSeg.halted).toBe(true);
    expect(lastSeg.diagnostics.some((d) => d.code === 'SEGFAULT_UAF')).toBe(true);

    const doubleFree = cpp.trace(`int main() {\n  int* p = new int(7);\n  delete p;\n  delete p;\n  return 0;\n}`);
    const lastDf = doubleFree.frames[doubleFree.frames.length - 1];
    expect(lastDf.halted).toBe(true);
    expect(lastDf.diagnostics.some((d) => d.code === 'DOUBLE_FREE')).toBe(true);
    const dfExplained = explainDiagnostics(lastDf.diagnostics, doubleFree.frames[0].statementText, 'cpp');
    expect(dfExplained.some((e) => e.howToFix.hi.includes('nullptr'))).toBe(true);

    const invalidDel = cpp.trace(`int main() {\n  int x = 3;\n  int* p = &x;\n  delete p;\n  return 0;\n}`);
    const lastId = invalidDel.frames[invalidDel.frames.length - 1];
    expect(lastId.halted).toBe(true);
    expect(lastId.diagnostics.some((d) => d.code === 'INVALID_DELETE')).toBe(true);
    const idExplained = explainDiagnostics(lastId.diagnostics, '', 'cpp');
    expect(idExplained.some((e) => e.whatWentWrong.hi.includes('Stack'))).toBe(true);

    const rec = cpp.trace(`int sum(int n) {\n  if (n <= 0) return 0;\n  return n + sum(n - 1);\n}\nint main() {\n  int r = sum(3);\n  return 0;\n}`);
    expect(rec.parseError).toBeUndefined();
    expect(rec.frames.some((f) => f.stackFrames.length >= 3)).toBe(true);

    const customUninit: Diagnostic[] = [
      {
        id: 'u1',
        line: 2,
        code: 'UNINITIALIZED_READ',
        severity: 'warning',
        title: 'Uninitialized Read',
        message: 'Variable z read before initialization',
        relatedVar: 'z',
      },
    ];
    const explained = explainDiagnostics(customUninit, 'int main() {\n  int z;\n  return z;\n}', 'cpp');
    expect(explained[0].whatWentWrong.en).toContain('z');
    expect(explained[0].howToFix.hi).toContain('z');
  });
});
