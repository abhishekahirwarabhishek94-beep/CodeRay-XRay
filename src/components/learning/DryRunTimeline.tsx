import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  Eye,
  ArrowRight,
  OctagonAlert,
  Sparkles,
  SkipBack,
  SkipForward,
  RotateCcw,
  CheckCircle2,
  PlayCircle,
} from 'lucide-react';
import { ExplanationLanguage, VisualizerFrame } from '../../engine/types';
import { buildVariableWatch } from '../../engine/analysis/variableWatch';
import {
  computeStepScrollTop,
  computeVirtualWindow,
  DEFAULT_TIMELINE_VIEWPORT_HEIGHT,
  TIMELINE_ROW_HEIGHT,
  TIMELINE_ROW_STRIDE,
} from '../../utils/virtualWindow';

interface DryRunTimelineProps {
  frames: VisualizerFrame[];
  stepIndex: number;
  onSelectStep: (idx: number) => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onReset: () => void;
  explanationLang: ExplanationLanguage;
}

export const DryRunTimeline: React.FC<DryRunTimelineProps> = React.memo(({
  frames,
  stepIndex,
  onSelectStep,
  onStepBackward,
  onStepForward,
  onReset,
  explanationLang,
}) => {
  const watched = useMemo(() => buildVariableWatch(frames, stepIndex), [frames, stepIndex]);
  const currentFrame = frames[stepIndex];
  const isHi = explanationLang === 'hi';
  const atStart = stepIndex <= 0;
  const atEnd = stepIndex >= frames.length - 1;

  const listContainerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState<number>(
    () => computeStepScrollTop(stepIndex, frames.length, 0, DEFAULT_TIMELINE_VIEWPORT_HEIGHT) ?? 0
  );
  const [viewportHeight, setViewportHeight] = useState<number>(DEFAULT_TIMELINE_VIEWPORT_HEIGHT);

  useLayoutEffect(() => {
    const el = listContainerRef.current;
    if (!el) return;

    const measure = () => {
      if (el.clientHeight > 0) {
        setViewportHeight(el.clientHeight);
      }
    };
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = listContainerRef.current;
    if (!el) return;
    const h = el.clientHeight > 0 ? el.clientHeight : viewportHeight;
    const nextTop = computeStepScrollTop(stepIndex, frames.length, el.scrollTop, h);
    if (nextTop !== null) {
      el.scrollTop = nextTop;
      setScrollTop(nextTop);
    }
  }, [stepIndex, frames.length, viewportHeight]);

  const handleListScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const virtualWindow = useMemo(
    () =>
      computeVirtualWindow({
        totalItems: frames.length,
        scrollTop,
        viewportHeight,
      }),
    [frames.length, scrollTop, viewportHeight]
  );

  const visibleFrames = useMemo(() => {
    if (virtualWindow.endIndex < virtualWindow.startIndex) return [];
    const slice: { frame: VisualizerFrame; idx: number }[] = [];
    for (let i = virtualWindow.startIndex; i <= virtualWindow.endIndex; i++) {
      slice.push({ frame: frames[i], idx: i });
    }
    return slice;
  }, [frames, virtualWindow.startIndex, virtualWindow.endIndex]);

  const handleHistoryKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (frames.length === 0) return;
      let targetIdx: number | null = null;
      if (e.key === 'ArrowDown') targetIdx = Math.min(frames.length - 1, stepIndex + 1);
      else if (e.key === 'ArrowUp') targetIdx = Math.max(0, stepIndex - 1);
      else if (e.key === 'Home') targetIdx = 0;
      else if (e.key === 'End') targetIdx = frames.length - 1;

      if (targetIdx !== null && targetIdx !== stepIndex) {
        e.preventDefault();
        onSelectStep(targetIdx);
        requestAnimationFrame(() => {
          const btn = listContainerRef.current?.querySelector<HTMLButtonElement>(
            `[data-step-index="${targetIdx}"]`
          );
          btn?.focus();
        });
      }
    },
    [frames.length, stepIndex, onSelectStep]
  );

  const stateLabel = currentFrame?.halted
    ? isHi
      ? 'रुका (FAULT)'
      : 'HALTED'
    : currentFrame?.programFinished
      ? isHi
        ? 'पूर्ण (FINISHED)'
        : 'FINISHED'
      : stepIndex === 0
        ? isHi
          ? 'तैयार (READY)'
          : 'READY'
        : isHi
          ? 'सक्रिय (RUNNING)'
          : 'TRACING';

  return (
    <div className="flex flex-col gap-2.5 h-full min-h-0">
      {/* Synchronized Dry Run Control & Status Bar */}
      <div className="shrink-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onStepBackward}
            disabled={atStart}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#111827] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 border border-[#1E293B]"
          >
            <SkipBack className="w-3.5 h-3.5" />
            <span>{isHi ? 'पिछला' : 'Prev'}</span>
          </button>
          <button
            type="button"
            onClick={onStepForward}
            disabled={atEnd}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-40 disabled:pointer-events-none text-cyan-300 border border-cyan-400/40"
          >
            <span>{isHi ? 'अगला चरण' : 'Next'}</span>
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#111827] hover:bg-slate-800 text-slate-300 border border-[#1E293B]"
          >
            <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
            <span>{isHi ? 'रीसेट' : 'Reset'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="text-slate-400">
            Step <span className="text-cyan-300 font-bold">{stepIndex + 1}</span>/{frames.length}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-200">
            Line <span className="text-cyan-300 font-bold">{currentFrame?.line ?? 1}</span>
          </span>
          <span className="text-slate-600">·</span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              currentFrame?.halted
                ? 'bg-red-500/20 text-red-300 border-red-500/50'
                : currentFrame?.programFinished
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
            }`}
          >
            {currentFrame?.halted ? (
              <OctagonAlert className="w-3 h-3" />
            ) : currentFrame?.programFinished ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <PlayCircle className="w-3 h-3" />
            )}
            {stateLabel}
          </span>
        </div>
      </div>

      {/* Main Split: Execution History + Variable Watch */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 flex-1 min-h-0">
        {/* Execution History Timeline */}
        <div className="flex flex-col min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
          <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
              <History className="w-3.5 h-3.5" />
              {isHi ? 'ड्राई रन इतिहास (Execution History)' : 'Dry Run Execution History'}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {isHi ? 'किसी भी चरण पर क्लिक करें' : 'Click any step to inspect'}
            </span>
          </div>

          <div
            ref={listContainerRef}
            onScroll={handleListScroll}
            onKeyDown={handleHistoryKeyDown}
            role="listbox"
            aria-label={isHi ? 'ड्राई रन निष्पादन इतिहास' : 'Dry Run Execution History'}
            className="flex-1 overflow-auto p-2 focus:outline-none"
          >
            {frames.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500 p-4 text-center">
                {isHi ? 'अभी कोई चरण उपलब्ध नहीं है।' : 'No execution steps recorded yet.'}
              </div>
            ) : (
              <div
                style={{ height: virtualWindow.totalHeight, position: 'relative' }}
                className="w-full"
              >
                {visibleFrames.map(({ frame, idx }) => {
                  const isActive = idx === stepIndex;
                  const isPast = idx < stepIndex;
                  return (
                    <button
                      key={frame.stepIndex}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      data-step-index={idx}
                      title={frame.explanation}
                      onClick={() => onSelectStep(idx)}
                      style={{
                        position: 'absolute',
                        top: idx * TIMELINE_ROW_STRIDE,
                        left: 0,
                        right: 0,
                        height: TIMELINE_ROW_HEIGHT,
                      }}
                      className={`w-full text-left px-2.5 rounded-lg border text-xs transition-colors flex items-center gap-2 ${
                        isActive
                          ? frame.halted
                            ? 'border-red-500/70 bg-red-950/30 text-red-100'
                            : 'border-cyan-400/70 bg-cyan-500/15 text-slate-100'
                          : isPast
                            ? 'border-[#1E293B] bg-[#0F1624]/60 text-slate-300 hover:bg-slate-800/60'
                            : 'border-[#1E293B]/60 bg-[#0B0F19] text-slate-400 hover:bg-slate-800/40'
                      }`}
                    >
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                          frame.halted
                            ? 'bg-red-500/20 text-red-300'
                            : isActive
                              ? 'bg-cyan-500/25 text-cyan-300'
                              : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        #{idx + 1} · L{frame.line}
                      </span>
                      <span className="flex-1 truncate leading-snug">{frame.explanation}</span>
                      {frame.halted && <OctagonAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Variable Watch */}
        <div className="flex flex-col min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
          <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
              <Eye className="w-3.5 h-3.5" />
              {isHi ? 'वेरिएबल वॉच (Variable Watch)' : 'Variable Watch (Live Diff)'}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {watched.length} {isHi ? 'वेरिएबल' : 'tracked'}
            </span>
          </div>

          <div className="flex-1 overflow-auto p-2">
            {currentFrame?.mode === 'dom-xray' ? (
              <div className="h-full flex items-center justify-center text-xs font-mono text-slate-400 p-4 text-center">
                {isHi
                  ? 'HTML/CSS मोड में वेरिएबल नहीं होते — ऊपर Interactive DOM Tree और CSS Box Model देखें।'
                  : 'HTML/CSS mode renders live DOM nodes instead of runtime variables. Inspect elements in the DOM Tree above.'}
              </div>
            ) : watched.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500 p-4 text-center">
                {isHi
                  ? 'अभी कोई सक्रिय वेरिएबल नहीं है। आगे बढ़ने के लिए Next दबाएँ।'
                  : 'No active variables at this step. Step forward to inspect variable changes.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse font-mono text-[11px]">
                <thead>
                  <tr className="border-b border-[#1E293B] text-slate-400 text-[10px] uppercase">
                    <th className="py-1.5 px-2">Var</th>
                    <th className="py-1.5 px-2">Type</th>
                    <th className="py-1.5 px-2">Prev → Current</th>
                    <th className="py-1.5 px-2">Scope / Memory</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {watched.map((w) => (
                    <tr
                      key={w.id}
                      className={
                        w.changed
                          ? 'bg-cyan-500/12 text-slate-100'
                          : 'text-slate-300 hover:bg-slate-900/40'
                      }
                    >
                      <td className="py-1.5 px-2 font-bold">
                        <span className="inline-flex items-center gap-1">
                          {w.name}
                          {w.changed && <Sparkles className="w-3 h-3 text-cyan-400" />}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 text-sky-300">{w.type}</td>
                      <td className="py-1.5 px-2">
                        {w.previousValue !== null && w.previousValue !== w.currentValue ? (
                          <span className="inline-flex items-center gap-1 flex-wrap">
                            <span className="text-slate-500 line-through">{w.previousValue}</span>
                            <ArrowRight className="w-3 h-3 text-cyan-400" />
                            <span className="text-emerald-300 font-bold">{w.currentValue}</span>
                          </span>
                        ) : (
                          <span className={w.isNew ? 'text-emerald-300 font-bold' : 'text-slate-200'}>
                            {w.currentValue}
                            {w.isNew && (
                              <span className="ml-1.5 px-1 py-0 rounded bg-emerald-500/20 text-emerald-300 text-[9px]">
                                NEW
                              </span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-slate-400 text-[10px]">
                        <div>{w.scope}</div>
                        <div className="text-slate-500 break-all">{w.memoryInfo}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
