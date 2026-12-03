import { describe, expect, it } from 'vitest';
import { traceJsVisualizer } from '../javaJs/jsInterpreter';
import { JS_PRESETS } from '../javaJs/presets';
import { VisualizerFrame } from '../types';

function assertEveryArrowResolvesCleanly(frames: VisualizerFrame[]) {
  for (const frame of frames) {
    const heapIds = new Set((frame.heapObjects ?? []).map((o) => o.id));
    for (const arrow of frame.arrows) {
      expect(arrow.kind).not.toBe('dangling');
      if (arrow.kind !== 'null') {
        expect(arrow.toTargetId).toBeTruthy();
        expect(heapIds.has(arrow.toTargetId!)).toBe(true);
      }
    }
  }
}

describe('Part 5.3: JavaScript Function Declarations, Expressions & Closure Arrows', () => {
  it('omits unresolved heap arrows for top-level function declarations while executing calls cleanly', () => {
    const code = `
function add(a, b) {
  return a + b;
}
const sum = add(4, 6);
console.log(sum);
`;
    const res = traceJsVisualizer(code);
    expect(res.parseError).toBeUndefined();
    assertEveryArrowResolvesCleanly(res.frames);

    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toBe('10\n');
    expect(last.arrows).toHaveLength(0);

    const addVar = last.stackFrames[0].variables.find((v) => v.name === 'add');
    expect(addVar).toBeDefined();
    expect(addVar?.isPointer).toBe(false);
    expect(addVar?.value).toBe('fn add()');
    expect(addVar?.pointerTargetStatus).toBe('none');
  });

  it('handles top-level and named function expressions cleanly without unresolved arrows', () => {
    const code = `
const square = function sq(n) {
  return n * n;
};
const anon = function(x) {
  return x + 1;
};
console.log(square(5), anon(9));
`;
    const res = traceJsVisualizer(code);
    expect(res.parseError).toBeUndefined();
    assertEveryArrowResolvesCleanly(res.frames);

    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toBe('25 10\n');
    expect(last.arrows).toHaveLength(0);

    const sqVar = last.stackFrames[0].variables.find((v) => v.name === 'square');
    const anonVar = last.stackFrames[0].variables.find((v) => v.name === 'anon');
    expect(sqVar?.isPointer).toBe(false);
    expect(sqVar?.value).toBe('fn sq()');
    expect(anonVar?.isPointer).toBe(false);
    expect(anonVar?.value).toBe('fn anonymous()');
  });

  it('preserves Closure Scope (Retained) and resolves makeCounter arrows cleanly', () => {
    const code = `
function makeCounter() {
  let count = 0;
  return function inc() {
    count += 1;
    return count;
  };
}
const counter = makeCounter();
const first = counter();
const second = counter();
console.log(first, second);
`;
    const res = traceJsVisualizer(code);
    expect(res.parseError).toBeUndefined();
    assertEveryArrowResolvesCleanly(res.frames);

    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toBe('1 2\n');

    // Top-level makeCounter emits no arrow
    const makeCounterVar = last.stackFrames[0].variables.find((v) => v.name === 'makeCounter');
    expect(makeCounterVar?.isPointer).toBe(false);
    expect(makeCounterVar?.value).toBe('fn makeCounter()');

    // Returned closure counter points directly to Closure Scope (Retained)
    const counterVar = last.stackFrames[0].variables.find((v) => v.name === 'counter');
    expect(counterVar?.isPointer).toBe(true);
    expect(counterVar?.targetObjectId).toMatch(/^jsclosure_/);
    const closureCard = last.heapObjects?.find((o) => o.id === counterVar?.targetObjectId);
    expect(closureCard).toBeDefined();
    expect(closureCard?.label).toBe('Closure Scope (Retained)');
    expect(closureCard?.entries.find((e) => e.key === 'count')?.value).toBe('2');
  });

  it('retains nested closure scopes cleanly and preserves valid arrows across multi-level closures', () => {
    const code = `
function outer(x) {
  let y = 10;
  return function middle(z) {
    return function inner() {
      return x + y + z;
    };
  };
}
const fn = outer(5)(20);
console.log(fn());
`;
    const res = traceJsVisualizer(code);
    expect(res.parseError).toBeUndefined();
    assertEveryArrowResolvesCleanly(res.frames);

    const last = res.frames[res.frames.length - 1];
    expect(last.stdoutText).toBe('35\n');

    const closureCards = (last.heapObjects ?? []).filter((o) => o.kind === 'closure');
    expect(closureCards.length).toBeGreaterThanOrEqual(2);
    const allEntries = closureCards.flatMap((c) => c.entries);
    expect(allEntries.find((e) => e.key === 'x')?.value).toBe('5');
    expect(allEntries.find((e) => e.key === 'y')?.value).toBe('10');
    expect(allEntries.find((e) => e.key === 'z')?.value).toBe('20');
  });

  it('validates all existing JS presets emit zero unresolved reference arrows in every frame', () => {
    expect(JS_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const preset of JS_PRESETS) {
      const res = traceJsVisualizer(preset.code);
      expect(res.parseError).toBeUndefined();
      assertEveryArrowResolvesCleanly(res.frames);
      expect(res.frames[res.frames.length - 1].halted).toBe(false);
    }
  });
});
