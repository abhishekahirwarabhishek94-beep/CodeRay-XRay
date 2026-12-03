import { describe, expect, it } from 'vitest';
import { getLanguageConfig } from '../index';
import { explainDiagnostics } from '../analysis/errorExplainer';
import { explainCodeLines } from '../analysis/lineExplainer';

describe('Part 5.6: Engine Structural Sharing, Immutable Snapshots & Analysis Caching', () => {
  it('shares unchanged heap entries, stdout arrays, and diagnostics references across Python, JS, and Java steps', () => {
    const py = getLanguageConfig('python').trace(`big = [1, 2, 3, 4, 5]
total = 0
i = 0
while i < 10:
    total += big[i % 5]
    i += 1
print(total)`);

    // Step after initialization where 'big' is untouched and no print/error happens yet
    const f2 = py.frames[2];
    const f3 = py.frames[3];
    const f4 = py.frames[4];
    expect(f3.diagnostics).toBe(f2.diagnostics);
    expect(f3.stdout).toBe(f2.stdout);

    const big2 = (f2.heapObjects ?? []).find((h) => h.entries.length === 5)!;
    const big3 = (f3.heapObjects ?? []).find((h) => h.entries.length === 5)!;
    const big4 = (f4.heapObjects ?? []).find((h) => h.entries.length === 5)!;
    expect(big3.entries).toBe(big2.entries);
    expect(big4).toBe(big3);
    expect(Object.isFrozen(big4)).toBe(true);
    expect(Object.isFrozen(big4.entries)).toBe(true);
    expect(py.frames[py.frames.length - 1].stdoutText).toBe('30\n');

    const js = getLanguageConfig('javascript').trace(`const arr = [10, 20, 30];
let s = 0;
for (let i = 0; i < 6; i++) {
  s += arr[i % 3];
}
console.log(s);`);
    expect(js.frames[3].diagnostics).toBe(js.frames[2].diagnostics);
    expect(js.frames[3].stdout).toBe(js.frames[2].stdout);
    const jsArr2 = (js.frames[2].heapObjects ?? []).find((h) => h.kind === 'array')!;
    const jsArr3 = (js.frames[3].heapObjects ?? []).find((h) => h.kind === 'array')!;
    expect(jsArr3.entries).toBe(jsArr2.entries);
    expect(js.frames[js.frames.length - 1].stdoutText).toBe('120\n');

    const java = getLanguageConfig('java').trace(`public class Main {
  public static void main(String[] args) {
    int[] nums = {5, 10, 15};
    String s = "Pool";
    int sum = 0;
    for (int i = 0; i < 4; i++) {
      sum += nums[i % 3];
    }
    System.out.println(sum);
  }
}`);
    expect(java.frames[4].diagnostics).toBe(java.frames[3].diagnostics);
    expect(java.frames[4].stdout).toBe(java.frames[3].stdout);
    const jArr3 = (java.frames[3].heapObjects ?? []).find((h) => h.kind === 'array')!;
    const jArr4 = (java.frames[4].heapObjects ?? []).find((h) => h.kind === 'array')!;
    expect(jArr4.entries).toBe(jArr3.entries);
    expect(java.frames[java.frames.length - 1].stdoutText).toBe('35\n');
  });

  it('never serves stale heap data on nested container mutations, for-update side effects, or closures', () => {
    // JS nested array referenced inside object + push() updating outer Array(N) typeName
    const jsNested = getLanguageConfig('javascript').trace(`const inner = [1, 2];
const outer = { list: inner };
inner.push(3);
for (let i = 0; i < 2; inner.push(i++ + 10)) {
  const x = i;
}
console.log(outer.list.length);`);
    const lastJs = jsNested.frames[jsNested.frames.length - 1];
    const outerObj = (lastJs.heapObjects ?? []).find((h) => h.kind === 'object')!;
    const innerArr = (lastJs.heapObjects ?? []).find((h) => h.kind === 'array')!;
    expect(innerArr.entries.map((e) => e.value)).toEqual(['1', '2', '3', '10', '11']);
    expect(outerObj.entries[0].value).toBe('<Array(5)>');
    expect(lastJs.stdoutText).toBe('5\n');

    // JS retained closure mutation across multiple calls
    const jsClosure = getLanguageConfig('javascript').trace(`function makeCounter() {
  let count = 0;
  return function inc() {
    count += 1;
    return count;
  };
}
const c = makeCounter();
const a = c();
const b = c();`);
    const lastCl = jsClosure.frames[jsClosure.frames.length - 1];
    const clScope = (lastCl.heapObjects ?? []).find((h) => h.kind === 'closure')!;
    expect(clScope.entries.find((e) => e.key === 'count')?.value).toBe('2');

    // Python alias and nested dict/list mutation
    const pyAlias = getLanguageConfig('python').trace(`row = [1, 2]
alias = row
info = {"nums": row}
alias.append(99)
alias[0] = 42
print(info["nums"])`);
    const lastPy = pyAlias.frames[pyAlias.frames.length - 1];
    const rowSnap = (lastPy.heapObjects ?? []).find((h) => h.kind === 'list')!;
    expect(rowSnap.refCount).toBe(3);
    expect(rowSnap.entries.map((e) => e.value)).toEqual(['42', '2', '99']);
    expect(lastPy.stdoutText).toBe('[42, 2, 99]\n');

    // Java field + array element mutation
    const javaMut = getLanguageConfig('java').trace(`class Box { int v; Box(int x) { this.v = x; } }
public class Main {
  public static void main(String[] args) {
    Box b = new Box(1);
    Box alias = b;
    alias.v = 77;
    int[] arr = new int[2];
    arr[1] = b.v;
    System.out.println(arr[1]);
  }
}`);
    const lastJava = javaMut.frames[javaMut.frames.length - 1];
    const boxSnap = (lastJava.heapObjects ?? []).find((h) => h.kind === 'instance')!;
    const jArrSnap = (lastJava.heapObjects ?? []).find((h) => h.kind === 'array')!;
    expect(boxSnap.refCount).toBe(2);
    expect(boxSnap.entries.find((e) => e.key === 'v')?.value).toBe('77');
    expect(jArrSnap.entries[1].value).toBe('77');
  });

  it('memoizes explainCodeLines and explainDiagnostics cleanly across repeated lookups', () => {
    const source = `x = [x * 2 for x in range(3)]\nprint(x)`;
    const lines1 = explainCodeLines(source, 'python');
    const lines2 = explainCodeLines(source, 'python');
    expect(lines2).toBe(lines1);
    expect(Object.isFrozen(lines1)).toBe(true);

    const diag1 = explainDiagnostics([], source, 'python');
    const diag2 = explainDiagnostics([], source, 'python');
    expect(diag2).toBe(diag1);
    expect(diag1.some((d) => d.category === 'unsupported')).toBe(true);
    expect(Object.isFrozen(diag1)).toBe(true);
  });
});
