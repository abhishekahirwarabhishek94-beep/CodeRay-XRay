import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getLanguageConfig } from '../index';
import { buildVariableWatch } from '../analysis/variableWatch';
import { ObjectGraphCanvasPane } from '../../components/ObjectGraphCanvasPane';
import { MemoryCanvasPane } from '../../components/MemoryCanvasPane';
import {
  computeContainerPreviewPlan,
  DEFAULT_CONTAINER_PREVIEW_LIMIT,
} from '../../utils/containerPreview';
import { HeapBlock, VisualizerFrame } from '../types';

describe('Part 5.7 Phase 2: Bounded Large Container Previews & VariableWatch', () => {
  it('leaves <= 48 item containers un-truncated and detects overflow updates when > 48 items', () => {
    const small = computeContainerPreviewPlan({
      totalItems: 12,
      isExpanded: false,
      getValueAt: (i) => String(i),
    });
    expect(small.isTruncated).toBe(false);
    expect(small.visibleCount).toBe(12);

    const largeCollapsed = computeContainerPreviewPlan({
      totalItems: 500,
      isExpanded: false,
      prevItemsCount: 500,
      getValueAt: (i) => (i === 420 ? '999' : String(i)),
      getPrevValueAt: (i) => String(i),
    });
    expect(largeCollapsed.isTruncated).toBe(true);
    expect(largeCollapsed.visibleCount).toBe(DEFAULT_CONTAINER_PREVIEW_LIMIT);
    expect(largeCollapsed.hiddenCount).toBe(500 - DEFAULT_CONTAINER_PREVIEW_LIMIT);
    expect(largeCollapsed.overflowUpdatedIndices).toEqual([420]);

    const largeExpanded = computeContainerPreviewPlan({
      totalItems: 500,
      isExpanded: true,
      prevItemsCount: 500,
      getValueAt: (i) => String(i),
      getPrevValueAt: (i) => String(i),
    });
    expect(largeExpanded.isTruncated).toBe(false);
    expect(largeExpanded.visibleCount).toBe(500);
  });

  it('bounds DOM cells in ObjectGraphCanvasPane for 200, 500, and 1000 elements while surfacing updated indices and keeping anchors', () => {
    for (const size of [200, 500, 1000]) {
      const code = `arr = [${Array.from({ length: size }, (_, i) => i).join(', ')}]\narr[${size - 5}] = 999`;
      const trace = getLanguageConfig('python').trace(code);
      const mutationIdx = trace.frames.length - 2; // frame where arr[size - 5] = 999 runs
      const html = renderToStaticMarkup(
        React.createElement(ObjectGraphCanvasPane, {
          currentFrame: trace.frames[mutationIdx],
          prevFrame: trace.frames[mutationIdx - 1],
        })
      );

      expect(html).toContain(`[${DEFAULT_CONTAINER_PREVIEW_LIMIT - 1}]`);
      expect(html).toContain('Updated outside preview');
      expect(html).toContain(`[${size - 5}]`);
      expect(html).toContain('999');
      expect(html).toContain(`Show all ${size} items (${size - DEFAULT_CONTAINER_PREVIEW_LIMIT} hidden)`);
      expect(html).toContain('data-arrow-from=');
      expect(html).toContain('data-arrow-to=');
      // Items in the skipped middle must NOT all be mounted when collapsed
      expect(html).not.toContain(`[${Math.floor(size / 2)}]`);
    }
  });

  it('bounds DOM cells in MemoryCanvasPane and surfaces modified overflow indices cleanly', () => {
    const size = 500;
    const prevBlock: HeapBlock = {
      id: 'heap_500',
      address: '0x55a012c0',
      type: `int[${size}]`,
      elementType: 'int',
      isArray: true,
      length: size,
      values: Array.from({ length: size }, (_, i) => String(i)),
      rawValues: Array.from({ length: size }, (_, i) => i),
      initialized: Array.from({ length: size }, () => true),
      status: 'ALLOCATED',
      allocatedAtLine: 2,
      justUpdated: false,
      byteSize: size * 4,
      allocKind: 'new',
    };
    const curBlock: HeapBlock = {
      ...prevBlock,
      values: Array.from({ length: size }, (_, i) => (i === 350 ? '888' : String(i))),
      rawValues: Array.from({ length: size }, (_, i) => (i === 350 ? 888 : i)),
      justUpdated: true,
    };
    const baseFrame: VisualizerFrame = {
      language: 'cpp',
      mode: 'raw-memory',
      stepIndex: 0,
      line: 2,
      statementText: 'int* p = new int[500];',
      explanation: 'Allocated array',
      stackFrames: [
        {
          id: 'sf_main',
          name: 'main()',
          variables: [
            {
              id: 'var_p',
              name: 'p',
              type: 'int*',
              address: '0x7ffd0010',
              value: '0x55a012c0',
              rawValue: '0x55a012c0',
              initialized: true,
              isPointer: true,
              isReference: false,
              pointerTargetStatus: 'heap',
              targetObjectId: 'heap_500',
              frameId: 'sf_main',
              scopeDepth: 0,
            },
          ],
        },
      ],
      heapBlocks: [prevBlock],
      arrows: [],
      stdout: [],
      stdoutText: '',
      diagnostics: [],
      newDiagnostics: [],
      halted: false,
      programFinished: false,
    };
    const nextFrame: VisualizerFrame = {
      ...baseFrame,
      stepIndex: 1,
      line: 3,
      statementText: 'p[350] = 888;',
      explanation: 'Updated heap element',
      heapBlocks: [curBlock],
    };

    const html = renderToStaticMarkup(
      React.createElement(MemoryCanvasPane, {
        currentFrame: nextFrame,
        prevFrame: baseFrame,
      })
    );
    expect(html).toContain('Updated outside preview');
    expect(html).toContain('[350]');
    expect(html).toContain('888');
    expect(html).toContain(`Show all ${size} items (${size - DEFAULT_CONTAINER_PREVIEW_LIMIT} hidden)`);
    expect(html).not.toContain('[200]');
    expect(html).toContain('data-arrow-from=');
    expect(html).toContain('data-arrow-to=');

    const watch = buildVariableWatch([baseFrame, nextFrame], 1);
    expect(watch[0].changed).toBe(true);
    expect(watch[0].memoryInfo).toContain('+488 more');
    expect(watch[0].memoryInfo).toContain('[350]=888');
  });

  it('keeps VariableWatch compact on 1000-element arrays while accurately reporting overflow changes', () => {
    const code = `arr = [${Array.from({ length: 1000 }, (_, i) => i).join(', ')}]\narr[995] = 777`;
    const py = getLanguageConfig('python').trace(code);
    const mutationIdx = py.frames.length - 2;
    const watch = buildVariableWatch(py.frames, mutationIdx);
    const arrWatch = watch.find((w) => w.name === 'arr')!;

    expect(arrWatch.changed).toBe(true);
    expect(arrWatch.currentValue).toContain('+988 more');
    expect(arrWatch.currentValue).toContain('[995]:777');
    expect(arrWatch.currentValue.length).toBeLessThan(260);
  });
});
