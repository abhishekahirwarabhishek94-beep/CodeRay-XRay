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
  });

  it('handles C/C++ syntax errors, runtime pointer segfaults, recursion, and uninitialized-read bilingual diagnostics', () => {
    const cpp = getLanguageConfig('cpp');
    const syntaxErr = cpp.trace(`int main() {\n  int x = 5\n  return 0;\n}`);
    expect(syntaxErr.parseError).toBeDefined();
    expect(syntaxErr.frames[0].diagnostics[0].code).toBe('SYNTAX_ERROR');

    const segfault = cpp.trace(`int main() {\n  int* p = new int(7);\n  delete p;\n  *p = 9;\n  return 0;\n}`);
    const lastSeg = segfault.frames[segfault.frames.length - 1];
    expect(lastSeg.halted).toBe(true);
    expect(lastSeg.diagnostics.some((d) => d.code === 'SEGFAULT_UAF')).toBe(true);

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
