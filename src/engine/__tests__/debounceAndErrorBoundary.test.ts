import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLanguageConfig } from '../index';
import {
  createDebouncedTraceController,
  getModeForLanguage,
  TRACE_DEBOUNCE_MS,
} from '../../utils/debouncedTrace';
import { ErrorBoundary } from '../../components/ErrorBoundary';

describe('Part 5.2: Debounced Tracing & ErrorBoundary Recovery', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces rapid edits by ~180ms and never runs trace on every keystroke', () => {
    vi.useFakeTimers();
    const runner = vi.fn((lang, src) => getLanguageConfig(lang).trace(src));
    const commits: string[] = [];
    const ctrl = createDebouncedTraceController(runner, (snap) => {
      commits.push(`${snap.language}:${snap.code}`);
    });

    expect(TRACE_DEBOUNCE_MS).toBe(180);

    ctrl.schedule('cpp', 'int main() { int a = 1; }');
    vi.advanceTimersByTime(60);
    ctrl.schedule('cpp', 'int main() { int a = 12; }');
    vi.advanceTimersByTime(60);
    ctrl.schedule('cpp', 'int main() { int a = 123; }');

    // Before 180ms settles after final keystroke, zero traces have executed
    expect(runner).not.toHaveBeenCalled();
    expect(ctrl.hasPending()).toBe(true);

    vi.advanceTimersByTime(179);
    expect(runner).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner).toHaveBeenCalledWith('cpp', 'int main() { int a = 123; }');
    expect(commits).toEqual(['cpp:int main() { int a = 123; }']);
    expect(ctrl.hasPending()).toBe(false);
    ctrl.dispose();
  });

  it('keeps language switch & preset load immediate and prevents stale timer commits', () => {
    vi.useFakeTimers();
    const runner = vi.fn((lang, src) => getLanguageConfig(lang).trace(src));
    const committedLangs: string[] = [];
    const ctrl = createDebouncedTraceController(runner, (snap) => {
      committedLangs.push(snap.language);
    });

    // Queue a pending C++ keystroke edit
    ctrl.schedule('cpp', 'int main() { int x = 9; }');
    expect(ctrl.hasPending()).toBe(true);

    // Switch immediately to Python preset before 180ms expires
    const pyPreset = getLanguageConfig('python').presets[0].code;
    const immediateSnap = ctrl.runImmediate('python', pyPreset);
    expect(immediateSnap.language).toBe('python');
    expect(runner).toHaveBeenCalledTimes(1);
    expect(ctrl.hasPending()).toBe(false);

    // Advance past 180ms: old queued C++ trace MUST NOT run or overwrite Python
    vi.advanceTimersByTime(300);
    expect(runner).toHaveBeenCalledTimes(1);
    expect(committedLangs).toEqual(['python']);
    expect(ctrl.getLatestCommitted()?.language).toBe('python');
    ctrl.dispose();
  });

  it('flushes pending trace synchronously on demand without double execution', () => {
    vi.useFakeTimers();
    const runner = vi.fn((lang, src) => getLanguageConfig(lang).trace(src));
    const ctrl = createDebouncedTraceController(runner, () => {});

    ctrl.schedule('javascript', 'const n = 42;\nconsole.log(n);');
    expect(runner).not.toHaveBeenCalled();

    const flushed = ctrl.flush();
    expect(flushed).not.toBeNull();
    expect(flushed!.result.frames.at(-1)?.stdoutText).toBe('42\n');
    expect(runner).toHaveBeenCalledTimes(1);
    expect(ctrl.hasPending()).toBe(false);

    // Advancing timers afterwards must not re-run the already-flushed trace
    vi.advanceTimersByTime(500);
    expect(runner).toHaveBeenCalledTimes(1);
    ctrl.dispose();
  });

  it('maps each language to its expected VisualizerMode', () => {
    expect(getModeForLanguage('cpp')).toBe('raw-memory');
    expect(getModeForLanguage('htmlcss')).toBe('dom-xray');
    expect(getModeForLanguage('python')).toBe('object-graph');
    expect(getModeForLanguage('java')).toBe('object-graph');
    expect(getModeForLanguage('javascript')).toBe('object-graph');
  });

  it('captures errors in ErrorBoundary, preserves error details, and recovers via reset and resetKeys', () => {
    const boom = new Error('Simulated visualizer crash');
    const derived = ErrorBoundary.getDerivedStateFromError(boom);
    expect(derived.hasError).toBe(true);
    expect(derived.error).toBe(boom);

    const onReset = vi.fn();
    const boundary = new ErrorBoundary({
      name: 'X-Ray Visualizer',
      resetLabel: 'Reset Visualizer',
      onReset,
      resetKeys: ['cpp', 'preset-1'],
      children: React.createElement('div', null, 'Healthy Content'),
    });

    // Normal render passes children through
    const okMarkup = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(okMarkup).toContain('Healthy Content');

    // Simulate error caught state + componentDidCatch
    const devErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    boundary.state = derived;
    const setStateSpy = vi.spyOn(boundary, 'setState').mockImplementation((partial) => {
      const next =
        typeof partial === 'function' ? partial(boundary.state, boundary.props) : partial;
      boundary.state = { ...boundary.state, ...next };
    });

    boundary.componentDidCatch(boom, { componentStack: '\n    at FailingPane' } as React.ErrorInfo);
    expect(boundary.state.componentStack).toContain('FailingPane');

    // Fallback UI surfaces exact error message and recovery button
    const errMarkup = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(errMarkup).toContain('X-Ray Visualizer encountered an error');
    expect(errMarkup).toContain('Simulated visualizer crash');
    expect(errMarkup).toContain('Reset Visualizer');

    // Clicking reset clears error state and invokes onReset
    boundary.handleReset();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(boundary.state.hasError).toBe(false);
    expect(boundary.state.error).toBeNull();

    // Verify resetKeys change also auto-recovers an errored boundary
    boundary.state = { hasError: true, error: boom, componentStack: null };
    (boundary as unknown as { props: { resetKeys: unknown[] } }).props = {
      ...boundary.props,
      resetKeys: ['python', 'preset-2'],
    };
    boundary.componentDidUpdate({
      ...boundary.props,
      resetKeys: ['cpp', 'preset-1'],
    });
    expect(boundary.state.hasError).toBe(false);

    setStateSpy.mockRestore();
    devErrSpy.mockRestore();
  });
});
