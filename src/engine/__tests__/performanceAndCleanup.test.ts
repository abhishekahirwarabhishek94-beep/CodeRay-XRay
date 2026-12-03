import { describe, expect, it } from 'vitest';
import { getLanguageConfig } from '../index';
import { buildVariableWatch } from '../analysis/variableWatch';
import { clearHighlightCache, renderHighlightedLine } from '../../components/syntaxHighlight';

describe('Part 5.4: Performance, Bounded Caches & Snapshot Scalability Regression Tests', () => {
  it('completes 300-400 step stress traces cleanly across C++, Python, JS, Java, and 250-node HTML within budget', () => {
    const cases: { lang: 'cpp' | 'python' | 'javascript' | 'java' | 'htmlcss'; code: string }[] = [
      {
        lang: 'cpp',
        code: `int main() {
  int* arr = new int[20];
  int sum = 0;
  for (int i = 0; i < 200; i++) {
    int idx = i % 20;
    arr[idx] = i;
    sum += arr[idx];
  }
  delete[] arr;
  return 0;
}`,
      },
      {
        lang: 'python',
        code: `items = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
total = 0
i = 0
while i < 250:
    items[i % 10] = i
    total += i
    i += 1
print(total)`,
      },
      {
        lang: 'javascript',
        code: `const arr = [1, 2, 3, 4, 5];
let total = 0;
for (let i = 0; i < 250; i++) {
  arr[i % 5] = i;
  total += i;
}
console.log(total);`,
      },
      {
        lang: 'java',
        code: `public class Main {
  public static void main(String[] args) {
    int[] arr = new int[10];
    int s = 0;
    for (int i = 0; i < 200; i++) {
      arr[i % 10] = i;
      s += i;
    }
    System.out.println(s);
  }
}`,
      },
      {
        lang: 'htmlcss',
        code: `<style>\n${Array.from({ length: 40 }, (_, i) => `.c${i} { padding: ${i % 12}px; }`).join('\n')}\n</style>\n<div id="root">\n${Array.from({ length: 250 }, (_, i) => `  <article class="c${i % 40}" id="n-${i}"><span>${i}</span></article>`).join('\n')}\n</div>`,
      },
    ];

    for (const item of cases) {
      const t0 = performance.now();
      const res = getLanguageConfig(item.lang).trace(item.code);
      const elapsed = performance.now() - t0;
      expect(res.frames.length).toBeGreaterThanOrEqual(1);
      // Guardrail against accidental quadratic regressions in any tracer
      expect(elapsed).toBeLessThan(200);
    }
  });

  it('preserves indexed buildVariableWatch accuracy across C++ stack/heap pointers and Python refs', () => {
    const cpp = getLanguageConfig('cpp').trace(`
int main() {
  int x = 10;
  int* sp = &x;
  int* hp = new int(42);
  *sp = 25;
  *hp = 99;
  delete hp;
  return 0;
}
`);
    const spUpdateIdx = cpp.frames.findIndex((f) => f.statementText.includes('*sp = 25'));
    const watchSp = buildVariableWatch(cpp.frames, spUpdateIdx);
    expect(watchSp.find((w) => w.name === 'sp')?.memoryInfo).toContain('-> x');
    expect(watchSp.find((w) => w.name === 'x')?.changed).toBe(true);

    const hpDeleteIdx = cpp.frames.findIndex((f) => f.statementText.includes('delete hp'));
    const watchDel = buildVariableWatch(cpp.frames, hpDeleteIdx);
    expect(watchDel.find((w) => w.name === 'hp')?.memoryInfo).toContain('FREED');

    const py = getLanguageConfig('python').trace(`a = [1, 2]\nb = a\nb.append(3)`);
    const pyWatch = buildVariableWatch(py.frames, py.frames.length - 1);
    expect(pyWatch.find((w) => w.name === 'a')?.memoryInfo).toContain('refs:2');
    expect(pyWatch.find((w) => w.name === 'a')?.currentValue).toContain('list (3)');
  });

  it('memoizes renderHighlightedLine via bounded LRU cache across repeated renders', () => {
    clearHighlightCache();
    const line = '  int* ptr = new int(42);';
    const first = renderHighlightedLine(line, 'cpp');
    const second = renderHighlightedLine(line, 'cpp');
    // Identical virtual DOM array returned on cache hit
    expect(second).toBe(first);

    // Inserting >1000 unique lines must remain stable and never throw/leak unboundedly
    for (let i = 0; i < 1200; i++) {
      renderHighlightedLine(`int var_${i} = ${i};`, 'cpp');
    }
    // Older evicted key still re-highlights accurately when requested again
    const rehighlighted = renderHighlightedLine(line, 'cpp');
    expect(Array.isArray(rehighlighted)).toBe(true);
    clearHighlightCache();
  });
});
