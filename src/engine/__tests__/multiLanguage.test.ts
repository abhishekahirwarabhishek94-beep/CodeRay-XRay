import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../index';
import { tracePythonVisualizer } from '../python/interpreter';
import { traceJavaVisualizer } from '../javaJs/javaInterpreter';
import { traceJsVisualizer } from '../javaJs/jsInterpreter';
import { traceHtmlCssVisualizer } from '../htmlCss/interpreter';

describe('CodeRay X-Ray Multi-Language Tracers', () => {
  it('runs every preset across all 5 languages with zero parse errors or halts (except intentional segfault preset)', () => {
    for (const lang of LANGUAGES) {
      expect(lang.presets.length).toBeGreaterThanOrEqual(3);
      for (const preset of lang.presets) {
        const res = lang.trace(preset.code);
        expect(res.parseError).toBeUndefined();
        expect(res.frames.length).toBeGreaterThanOrEqual(1);
        const last = res.frames[res.frames.length - 1];
        if (preset.id !== 'cpp-dangling-pointer') {
          expect(last.halted).toBe(false);
        }
      }
    }
  });

  it('traces Python list aliasing, copy(), and reference counts', () => {
    const code = `
a = [10, 20, 30]
b = a
b.append(40)
c = a.copy()
c[0] = 999
print(a, c, a is b)
`;
    const res = tracePythonVisualizer(code);
    expect(res.parseError).toBeUndefined();
    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toContain('[10, 20, 30, 40]');
    expect(last.stdoutText).toContain('[999, 20, 30, 40]');
    expect(last.stdoutText).toContain('True');
    expect(last.heapObjects).toHaveLength(2);
    const shared = last.heapObjects!.find((o) => o.refCount === 2);
    expect(shared).toBeDefined();
    expect(last.arrows.filter((ar) => ar.toTargetId === shared!.id)).toHaveLength(2);
  });

  it('traces Python recursion call stack frames', () => {
    const code = `
def fact(n):
    if n <= 1:
        return 1
    return n * fact(n - 1)

ans = fact(4)
print(ans)
`;
    const res = tracePythonVisualizer(code);
    expect(res.frames.some((f) => f.stackFrames.length >= 4)).toBe(true);
    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toBe('24\n');
    expect(last.stackFrames).toHaveLength(1);
  });

  it('traces Java String Pool vs new String() and Box mutation', () => {
    const code = `
class Box {
    int value;
    Box(int v) { this.value = v; }
}
public class Main {
    public static void main(String[] args) {
        String s1 = "CodeRay";
        String s2 = "CodeRay";
        String s3 = new String("CodeRay");
        Box b = new Box(10);
        b.value = 42;
        System.out.println(s1 == s2);
        System.out.println(s1 == s3);
        System.out.println(s1.equals(s3));
        System.out.println(b.value);
    }
}
`;
    const res = traceJavaVisualizer(code);
    expect(res.parseError).toBeUndefined();
    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toBe('true\nfalse\ntrue\n42\n');
    const pooledStr = last.heapObjects!.find((o) => o.pooled === true);
    expect(pooledStr?.refCount).toBe(2);
  });

  it('traces JavaScript closures captured on Heap after outer function pops', () => {
    const code = `
function makeCounter() {
    let count = 0;
    return function inc() {
        count += 1;
        return count;
    };
}
const counter = makeCounter();
const a = counter();
const b = counter();
console.log(a, b);
`;
    const res = traceJsVisualizer(code);
    expect(res.parseError).toBeUndefined();
    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toBe('1 2\n');
    const closureObj = last.heapObjects!.find((o) => o.kind === 'closure');
    expect(closureObj).toBeDefined();
    expect(closureObj!.entries.find((e) => e.key === 'count')?.value).toBe('2');
  });

  it('parses HTML/CSS into an inspectable DOM tree with deterministic xrayIds', () => {
    const html = `
<style>.card { padding: 12px; }</style>
<section class="deck" id="main-deck">
  <article class="card">Hello</article>
  <article class="card">World</article>
</section>
`;
    const res = traceHtmlCssVisualizer(html);
    expect(res.parseError).toBeUndefined();
    const dom = res.frames[0].domTree!;
    expect(dom.tagName).toBe('body');
    expect(dom.children).toHaveLength(1);
    expect(dom.children[0].tagName).toBe('section');
    expect(dom.children[0].idAttr).toBe('main-deck');
    expect(dom.children[0].xrayId).toBe('root.0');
    expect(dom.children[0].children).toHaveLength(2);
    expect(dom.children[0].children[1].xrayId).toBe('root.0.1');
  });
});
