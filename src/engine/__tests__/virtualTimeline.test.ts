import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getLanguageConfig } from '../index';
import {
  computeStepScrollTop,
  computeVirtualWindow,
  TIMELINE_OVERSCAN,
  TIMELINE_ROW_STRIDE,
} from '../../utils/virtualWindow';
import { DryRunTimeline } from '../../components/learning/DryRunTimeline';

describe('Part 5.5: Virtualized Execution History (DryRunTimeline)', () => {
  it('computes bounded visible windows for empty, small, and 400+ item histories', () => {
    expect(computeVirtualWindow({ totalItems: 0, scrollTop: 0, viewportHeight: 240 })).toEqual({
      startIndex: 0,
      endIndex: -1,
      totalHeight: 0,
    });

    const small = computeVirtualWindow({ totalItems: 5, scrollTop: 0, viewportHeight: 240 });
    expect(small.startIndex).toBe(0);
    expect(small.endIndex).toBe(4);

    const largeTop = computeVirtualWindow({ totalItems: 401, scrollTop: 0, viewportHeight: 240 });
    const countTop = largeTop.endIndex - largeTop.startIndex + 1;
    expect(largeTop.startIndex).toBe(0);
    expect(countTop).toBeLessThanOrEqual(5 + TIMELINE_OVERSCAN + 1);
    expect(largeTop.totalHeight).toBeGreaterThan(18000);

    const largeMid = computeVirtualWindow({
      totalItems: 500,
      scrollTop: 200 * TIMELINE_ROW_STRIDE,
      viewportHeight: 240,
    });
    const countMid = largeMid.endIndex - largeMid.startIndex + 1;
    expect(largeMid.startIndex).toBe(200 - TIMELINE_OVERSCAN);
    expect(countMid).toBeLessThanOrEqual(5 + 2 * TIMELINE_OVERSCAN + 1);

    // Zero viewport fallback and overscroll bounds
    const zeroViewport = computeVirtualWindow({ totalItems: 401, scrollTop: -100, viewportHeight: 0 });
    expect(zeroViewport.startIndex).toBe(0);
    expect(zeroViewport.endIndex).toBeGreaterThan(0);
    expect(zeroViewport.endIndex).toBeLessThan(20);

    const bottomOverflow = computeVirtualWindow({
      totalItems: 401,
      scrollTop: 999999,
      viewportHeight: 240,
    });
    expect(bottomOverflow.endIndex).toBe(400);
    expect(bottomOverflow.startIndex).toBeGreaterThan(380);
  });

  it('auto-scrolls active execution step into view only when outside visible range', () => {
    // Already visible
    expect(computeStepScrollTop(2, 401, 0, 240)).toBeNull();

    // Below viewport (e.g., reopening tab at step 400 when scrollTop is 0)
    const downTop = computeStepScrollTop(400, 401, 0, 240);
    expect(downTop).not.toBeNull();
    expect(downTop!).toBeGreaterThan(18000);

    // Above viewport (e.g., reset to step 0 when scrolled near bottom)
    const upTop = computeStepScrollTop(0, 401, 18000, 240);
    expect(upTop).toBe(0);

    // Out-of-bounds safety
    expect(computeStepScrollTop(-1, 10, 0, 240)).toBeNull();
    expect(computeStepScrollTop(10, 10, 0, 240)).toBeNull();
  });

  it('renders DryRunTimeline cleanly for empty, small, and 401-frame traces without mounting all 401 rows', () => {
    const noop = () => {};

    // 1. Empty frames
    const emptyHtml = renderToStaticMarkup(
      React.createElement(DryRunTimeline, {
        frames: [],
        stepIndex: 0,
        onSelectStep: noop,
        onStepBackward: noop,
        onStepForward: noop,
        onReset: noop,
        explanationLang: 'en',
      })
    );
    expect(emptyHtml).toContain('No execution steps recorded yet.');

    // 2. Small trace (C++ preset)
    const cppSmall = getLanguageConfig('cpp').trace(getLanguageConfig('cpp').presets[0].code);
    const smallHtml = renderToStaticMarkup(
      React.createElement(DryRunTimeline, {
        frames: cppSmall.frames,
        stepIndex: 2,
        onSelectStep: noop,
        onStepBackward: noop,
        onStepForward: noop,
        onReset: noop,
        explanationLang: 'en',
      })
    );
    const smallOptionCount = (smallHtml.match(/role="option"/g) ?? []).length;
    expect(smallOptionCount).toBe(cppSmall.frames.length);

    // 3. Large 400+ frame trace at stepIndex = 400 (tab reopen scenario)
    const pyStress = `items = [0, 1, 2, 3, 4]\ni = 0\nwhile i < 190:\n    items[i % 5] = i\n    i += 1\nprint(i)`;
    const py401 = getLanguageConfig('python').trace(pyStress);
    expect(py401.frames.length).toBeGreaterThanOrEqual(401);

    const largeHtml = renderToStaticMarkup(
      React.createElement(DryRunTimeline, {
        frames: py401.frames,
        stepIndex: 400,
        onSelectStep: noop,
        onStepBackward: noop,
        onStepForward: noop,
        onReset: noop,
        explanationLang: 'en',
      })
    );
    const largeOptionCount = (largeHtml.match(/role="option"/g) ?? []).length;
    expect(largeOptionCount).toBeLessThanOrEqual(20);
    expect(largeOptionCount).toBeGreaterThanOrEqual(5);
    expect(largeHtml).toContain('#401');
    expect(largeHtml).toContain('aria-selected="true"');
  });
});
