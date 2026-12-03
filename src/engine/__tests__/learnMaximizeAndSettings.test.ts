import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getLanguageConfig } from '../index';
import { LearningPanel } from '../../components/learning/LearningPanel';
import { TopNav } from '../../components/TopNav';

function createBaseLearningProps() {
  const cfg = getLanguageConfig('cpp');
  const code = 'int main() {\n  int x = 10;\n  return 0;\n}';
  const frames = cfg.trace(code).frames;
  return {
    code,
    language: 'cpp' as const,
    frames,
    currentFrame: frames[0],
    stepIndex: 0,
    onSelectStep: vi.fn(),
    onStepBackward: vi.fn(),
    onStepForward: vi.fn(),
    onReset: vi.fn(),
    onJumpToLine: vi.fn(),
    onRunAll: vi.fn(),
    explanationLang: 'en' as const,
    onChangeExplanationLang: vi.fn(),
    aiAssistEnabled: true,
    onClose: vi.fn(),
  };
}

describe('UI Enhancements: Learn & Understand Maximize + Settings Popover', () => {
  it('renders Maximize control in LearningPanel when collapsed/normal in English and Hindi', () => {
    const base = createBaseLearningProps();

    const htmlEn = renderToStaticMarkup(
      React.createElement(LearningPanel, {
        ...base,
        isMaximized: false,
        onToggleMaximize: vi.fn(),
      })
    );
    expect(htmlEn).toContain('aria-label="Maximize Learn and Understand Panel"');
    expect(htmlEn).toContain('aria-pressed="false"');
    expect(htmlEn).toContain('>Maximize</span>');
    expect(htmlEn).toContain('Collapse');

    const htmlHi = renderToStaticMarkup(
      React.createElement(LearningPanel, {
        ...base,
        explanationLang: 'hi',
        isMaximized: false,
        onToggleMaximize: vi.fn(),
      })
    );
    expect(htmlHi).toContain('बड़ा करें');
    expect(htmlHi).toContain('aria-pressed="false"');
  });

  it('renders Restore control in LearningPanel when maximized in English and Hindi', () => {
    const base = createBaseLearningProps();

    const htmlEn = renderToStaticMarkup(
      React.createElement(LearningPanel, {
        ...base,
        isMaximized: true,
        onToggleMaximize: vi.fn(),
      })
    );
    expect(htmlEn).toContain('aria-label="Restore Learn and Understand Panel"');
    expect(htmlEn).toContain('aria-pressed="true"');
    expect(htmlEn).toContain('>Restore</span>');

    const htmlHi = renderToStaticMarkup(
      React.createElement(LearningPanel, {
        ...base,
        explanationLang: 'hi',
        isMaximized: true,
        onToggleMaximize: vi.fn(),
      })
    );
    expect(htmlHi).toContain('सामान्य');
    expect(htmlHi).toContain('aria-pressed="true"');
  });

  it('omits Maximize/Restore button when onToggleMaximize is not provided', () => {
    const base = createBaseLearningProps();
    const html = renderToStaticMarkup(React.createElement(LearningPanel, base));
    expect(html).not.toContain('Maximize Learn and Understand Panel');
    expect(html).not.toContain('Restore Learn and Understand Panel');
  });

  it('renders TopNav Settings trigger with accessible closed state by default', () => {
    const cfg = getLanguageConfig('cpp');
    const frames = cfg.trace('int main() { return 0; }').frames;

    const html = renderToStaticMarkup(
      React.createElement(TopNav, {
        language: 'cpp',
        onSelectLanguage: vi.fn(),
        presets: cfg.presets,
        selectedPresetId: cfg.presets[0]?.id ?? '',
        onSelectPreset: vi.fn(),
        onReset: vi.fn(),
        onExportSnapshot: vi.fn(),
        currentFrame: frames[0],
        totalFrames: frames.length,
        exportSuccess: false,
        explanationLang: 'en',
        onChangeExplanationLang: vi.fn(),
        showLearningPanel: true,
        onToggleLearningPanel: vi.fn(),
        learningDock: 'right',
        onChangeLearningDock: vi.fn(),
        aiAssistEnabled: true,
        onChangeAiAssistEnabled: vi.fn(),
      })
    );

    expect(html).toContain('aria-label="Open Settings"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="dialog"');
  });
});
