import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getLanguageConfig } from '../index';
import { MemoryCanvasPane } from '../../components/MemoryCanvasPane';
import { TopNav } from '../../components/TopNav';

describe('Release Readiness Regression Fixes (P0 / P1 / P2)', () => {
  it('P0 #2: reports accurate non-zero C++ memory leak count at return when mid-function leaks occurred', () => {
    const cppCfg = getLanguageConfig('cpp');
    const leakPreset = cppCfg.presets.find((p) => p.id === 'cpp-memory-leak')!;
    const trace = cppCfg.trace(leakPreset.code);
    const last = trace.frames[trace.frames.length - 1];
    const leakedBlocks = last.heapBlocks.filter((b) => b.status === 'LEAKED');

    expect(leakedBlocks.length).toBeGreaterThan(0);
    expect(last.explanation).not.toContain('0 memory leaks');
    expect(last.explanation).toContain(`${leakedBlocks.length} memory leak(s)`);
  });

  it('P1 #5: strips duplicated fatal title prefix in MemoryCanvasPane banner', () => {
    const cppCfg = getLanguageConfig('cpp');
    const uafTrace = cppCfg.trace(`int main() {
  int* ptr = new int(77);
  int* alias = ptr;
  delete ptr;
  int crash = *alias;
  return 0;
}`);
    const last = uafTrace.frames[uafTrace.frames.length - 1];
    const html = renderToStaticMarkup(React.createElement(MemoryCanvasPane, { currentFrame: last }));

    expect(html).toContain('Segmentation Fault (Use-After-Free):');
    expect(html).not.toContain(
      'Segmentation Fault (Use-After-Free):</span><span>Segmentation Fault (Use-After-Free):'
    );
  });

  it('P1 #6: Java final finished step points to closing main() brace instead of method signature line', () => {
    const javaCfg = getLanguageConfig('java');
    const poolPreset = javaCfg.presets.find((p) => p.id === 'java-string-pool')!;
    const trace = javaCfg.trace(poolPreset.code);
    const last = trace.frames[trace.frames.length - 1];

    expect(last.programFinished).toBe(true);
    expect(last.line).toBe(10);
  });

  it('P2 #8 & #9: TopNav renders CodeRay XRay brand consistently and applies select-reset class', () => {
    const cppCfg = getLanguageConfig('cpp');
    const sampleFrame = cppCfg.trace(cppCfg.presets[0].code).frames[0];
    const html = renderToStaticMarkup(
      React.createElement(TopNav, {
        language: 'cpp',
        onSelectLanguage: () => {},
        presets: cppCfg.presets,
        selectedPresetId: cppCfg.presets[0].id,
        onSelectPreset: () => {},
        onReset: () => {},
        onExportSnapshot: () => {},
        currentFrame: sampleFrame,
        totalFrames: 9,
        exportSuccess: false,
        explanationLang: 'en',
        onChangeExplanationLang: () => {},
        showLearningPanel: true,
        onToggleLearningPanel: () => {},
        learningDock: 'bottom',
        onChangeLearningDock: () => {},
        aiAssistEnabled: false,
        onChangeAiAssistEnabled: () => {},
      })
    );

    expect(html).toContain('CodeRay');
    expect(html).toContain('XRay');
    expect(html).not.toContain('CodeRay <span class="text-cyan-400">X-Ray</span>');
    expect(html).toContain('select-reset');
  });
});
