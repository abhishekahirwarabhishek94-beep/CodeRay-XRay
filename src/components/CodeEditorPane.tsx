import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  FastForward,
  RotateCcw,
  Terminal,
  ShieldAlert,
  Gauge,
  AlertTriangle,
  OctagonAlert,
  Info,
  Sparkles,
  Keyboard,
  CornerDownLeft,
  Trash2,
} from 'lucide-react';
import { Diagnostic, LanguageId, VisualizerFrame } from '../engine/types';
import { getLanguageConfig } from '../engine';
import { renderHighlightedLine } from './syntaxHighlight';

interface CodeEditorPaneProps {
  language: LanguageId;
  code: string;
  onChangeCode: (nextCode: string) => void;
  stdin?: string;
  onChangeStdin?: (nextStdin: string) => void;
  onSubmitInteractiveInput?: (entry: string) => void;
  currentFrame: VisualizerFrame;
  stepIndex: number;
  totalFrames: number;
  isPlaying: boolean;
  playSpeedMs: number;
  onChangeSpeedMs: (ms: number) => void;
  onStepForward: () => void;
  onStepBackward: () => void;
  onRunAll: () => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onJumpToLine?: (line: number) => void;
  parseError?: Diagnostic;
  isTracePending?: boolean;
}

const STDOUT_LABEL: Record<LanguageId, string> = {
  cpp: 'Standard Output (cout / printf)',
  python: 'Standard Output (print)',
  java: 'Standard Output (System.out)',
  javascript: 'Console Output (console.log)',
  htmlcss: 'DOM & Style Status',
};

export const CodeEditorPane: React.FC<CodeEditorPaneProps> = React.memo(({
  language,
  code,
  onChangeCode,
  stdin = '',
  onChangeStdin,
  onSubmitInteractiveInput,
  currentFrame,
  stepIndex,
  totalFrames,
  isPlaying,
  playSpeedMs,
  onChangeSpeedMs,
  onStepForward,
  onStepBackward,
  onRunAll,
  onTogglePlay,
  onReset,
  onJumpToLine,
  parseError,
  isTracePending = false,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [bottomTab, setBottomTab] = useState<'both' | 'cout' | 'stdin' | 'diagnostics'>('both');
  const [inlinePromptVal, setInlinePromptVal] = useState<string>('');

  const langCfg = getLanguageConfig(language);
  const isDomMode = language === 'htmlcss';
  const lines = useMemo(() => code.split(/\r?\n/), [code]);
  const highlightedLines = useMemo(
    () => lines.map((lineText) => renderHighlightedLine(lineText, language)),
    [lines, language]
  );
  const activeLine = isDomMode ? -1 : currentFrame.line;
  const atStart = stepIndex <= 0;
  const atEnd = stepIndex >= totalFrames - 1;

  const lineDiagMap = useMemo(() => {
    const map = new Map<number, Diagnostic>();
    for (const d of currentFrame.diagnostics) {
      const prev = map.get(d.line);
      if (!prev || d.severity === 'fatal' || d.severity === 'error') {
        map.set(d.line, d);
      }
    }
    return map;
  }, [currentFrame.diagnostics]);

  const handleScroll = () => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const indent = language === 'htmlcss' ? '  ' : '    ';
      const updated = code.slice(0, start) + indent + code.slice(end);
      onChangeCode(updated);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + indent.length;
          textareaRef.current.selectionEnd = start + indent.length;
        }
      });
    }
  };

  const diagCount = currentFrame.diagnostics.length;
  const hasErrorOrFatal = currentFrame.diagnostics.some(
    (d) => d.severity === 'fatal' || d.severity === 'error'
  );

  return (
    <section className="flex flex-col h-full bg-[#0B0F19] border-r border-[#1E293B] overflow-hidden">
      {/* Playback Control Toolbar OR Live Auto-Render Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0F1624] flex flex-wrap items-center justify-between gap-2">
        {isDomMode ? (
          <div className="flex items-center justify-between w-full">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-mono font-semibold">
              <Sparkles className="w-3.5 h-3.5 animate-pulse" />
              <span>Live Auto-Render</span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              Edits sync immediately to DOM &amp; Preview
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onStepBackward}
                disabled={atStart}
                title="Step Backward (Prev Line)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#111827] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 border border-[#1E293B] transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5 text-slate-300" />
                <span className="hidden xl:inline">Prev</span>
              </button>

              <button
                type="button"
                onClick={onStepForward}
                disabled={atEnd && !isTracePending}
                title="Step Forward (Next Line)"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-40 disabled:pointer-events-none text-cyan-300 border border-cyan-400/40 transition-colors"
              >
                <span>Step</span>
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={atEnd && !isPlaying && !isTracePending}
                title={isPlaying ? 'Pause Auto-Play' : 'Auto-Play Execution'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  isPlaying
                    ? 'bg-amber-500/15 text-amber-300 border-amber-400/40 hover:bg-amber-500/25'
                    : 'bg-[#111827] text-emerald-300 border-[#1E293B] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={onRunAll}
                disabled={atEnd && !isTracePending}
                title="Run All to End / Fault"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#111827] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 border border-[#1E293B] transition-colors"
              >
                <FastForward className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden xl:inline">Run All</span>
              </button>

              <button
                type="button"
                onClick={onReset}
                title="Reset to Start"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-[#111827] hover:bg-slate-800 text-slate-300 border border-[#1E293B] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
              <Gauge className="w-3.5 h-3.5 text-cyan-400" />
              <input
                type="range"
                aria-label="Auto-play speed"
                min={150}
                max={1600}
                step={50}
                value={1750 - playSpeedMs}
                onChange={(e) => onChangeSpeedMs(1750 - Number(e.target.value))}
                className="w-20 accent-cyan-400 cursor-pointer"
              />
              <span className="w-12 text-right text-slate-300">{(1000 / playSpeedMs).toFixed(1)}/s</span>
            </div>
          </>
        )}
      </div>

      {/* Code Editor Header */}
      <div className="shrink-0 px-3 py-1.5 bg-[#0B0F19] border-b border-[#1E293B] flex items-center justify-between text-[11px] font-mono text-slate-400">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#38BDF8]" />
          <span className="text-slate-300 font-semibold">{langCfg.fileName}</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-500">{langCfg.label} sandbox</span>
          {isTracePending && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 text-[10px]">
              Syncing...
            </span>
          )}
        </div>
        {!isDomMode && (
          <span className="text-slate-500">
            Line <span className="text-cyan-300">{activeLine}</span> / {lines.length}
          </span>
        )}
      </div>

      {/* Interactive Code Editor Body */}
      <div className="relative flex-1 min-h-[140px] sm:min-h-[200px] flex overflow-hidden bg-[#0B0F19]">
        <div
          ref={gutterRef}
          className="w-12 shrink-0 bg-[#0D1320] border-r border-[#1E293B] py-3 select-none overflow-hidden text-right font-mono text-[12px] leading-[22px]"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const isActive = lineNum === activeLine;
            const diag = lineDiagMap.get(lineNum);
            return (
              <div
                key={lineNum}
                className={`px-2 flex items-center justify-end gap-1 h-[22px] ${
                  isActive
                    ? currentFrame.halted
                      ? 'text-red-400 font-bold bg-red-500/15'
                      : 'text-cyan-300 font-bold bg-cyan-500/15'
                    : 'text-slate-600'
                }`}
              >
                {diag ? (
                  <span
                    title={diag.message}
                    className={`w-1.5 h-1.5 rounded-full ${
                      diag.severity === 'fatal' || diag.severity === 'error'
                        ? 'bg-red-500'
                        : 'bg-amber-400'
                    }`}
                  />
                ) : isActive ? (
                  <span className="text-[10px] leading-none">▶</span>
                ) : null}
                <span>{lineNum}</span>
              </div>
            );
          })}
        </div>

        <div className="relative flex-1 overflow-hidden">
          <div
            ref={highlightRef}
            aria-hidden="true"
            className="absolute inset-0 overflow-hidden pointer-events-none py-3"
          >
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const isActive = lineNum === activeLine;
              const isHaltedLine = isActive && currentFrame.halted;
              return (
                <div
                  key={lineNum}
                  className={`code-editor-layer px-3 h-[22px] min-w-max ${
                    isHaltedLine
                      ? 'bg-red-500/20 border-l-4 border-red-500'
                      : isActive
                        ? 'bg-cyan-500/20 border-l-4 border-cyan-400'
                        : 'border-l-4 border-transparent'
                  }`}
                >
                  {highlightedLines[idx]}
                </div>
              );
            })}
          </div>

          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => onChangeCode(e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label={`${langCfg.label} Source Code Editor`}
            className="code-editor-layer absolute inset-0 w-full h-full resize-none bg-transparent text-transparent caret-cyan-300 px-3 py-3 pl-[calc(0.75rem+4px)] focus:outline-none overflow-auto selection:bg-cyan-500/30"
          />
          {code.trim().length === 0 && (
            <div className="pointer-events-none absolute top-3 left-4 text-xs font-mono text-slate-600">
              Write {langCfg.label} code here or choose a curated preset above...
            </div>
          )}
        </div>
      </div>

      {/* Bottom Mini-Panel: Standard Output, Input (stdin) & Diagnostic Log */}
      <div className="shrink-0 h-44 sm:h-48 border-t border-[#1E293B] bg-[#0F1624] flex flex-col">
        <div className="shrink-0 px-2 sm:px-3 py-1 border-b border-[#1E293B] flex items-center justify-between bg-[#0D1320] gap-2 overflow-x-auto">
          <div role="tablist" aria-label="Telemetry View" className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === 'both'}
              onClick={() => setBottomTab('both')}
              className={`whitespace-nowrap px-1.5 sm:px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                bottomTab === 'both'
                  ? 'bg-slate-800 text-slate-100 border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Split View
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === 'cout'}
              onClick={() => setBottomTab('cout')}
              className={`whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                bottomTab === 'cout'
                  ? 'bg-slate-800 text-emerald-300 border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3 h-3" />
              Output
              {!isDomMode && currentFrame.waitingForInput && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === 'stdin'}
              onClick={() => setBottomTab('stdin')}
              className={`whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                bottomTab === 'stdin'
                  ? 'bg-slate-800 text-cyan-300 border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Keyboard className="w-3 h-3" />
              Input (stdin)
              {stdin.trim().length > 0 && (
                <span className="px-1.5 py-0 rounded-full text-[9px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                  {stdin.trim().split(/\s+/).length}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === 'diagnostics'}
              onClick={() => setBottomTab('diagnostics')}
              className={`whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                bottomTab === 'diagnostics'
                  ? 'bg-slate-800 text-amber-300 border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="w-3 h-3" />
              Diagnostics
              {diagCount > 0 && (
                <span
                  className={`px-1.5 py-0 rounded-full text-[10px] font-mono font-bold ${
                    hasErrorOrFatal
                      ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  }`}
                >
                  {diagCount}
                </span>
              )}
            </button>
          </div>
          <span className="hidden sm:inline text-[10px] font-mono text-slate-500 uppercase tracking-wider shrink-0">
            Runtime Telemetry
          </span>
        </div>

        <div
          className={`flex-1 min-h-0 grid ${
            bottomTab === 'both'
              ? 'grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]'
              : 'grid-cols-1'
          }`}
        >
          {(bottomTab === 'both' || bottomTab === 'cout') && (
            <div className="flex flex-col min-h-0 bg-[#090D16]">
              <div className="px-2.5 py-1 border-b border-[#1E293B]/60 flex items-center justify-between gap-2 text-[11px] font-mono text-emerald-400">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Terminal className="w-3 h-3 shrink-0" />
                  <span className="truncate">{STDOUT_LABEL[language]}</span>
                </div>
                {!isDomMode && (
                  <button
                    type="button"
                    onClick={() => setBottomTab('stdin')}
                    className="shrink-0 text-[10px] px-1.5 py-0 rounded border border-[#1E293B] bg-[#0F1624] text-cyan-300 hover:border-cyan-500/40"
                  >
                    {stdin.trim().length > 0 ? 'stdin ✓' : '+ stdin'}
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-auto p-2.5 font-mono text-xs text-slate-200 whitespace-pre-wrap space-y-2">
                {isDomMode ? (
                  <span className="text-emerald-300/90">
                    Live preview synchronized ({lines.length} lines of HTML/CSS).
                  </span>
                ) : (
                  <>
                    <div>
                      {currentFrame.stdoutText ? (
                        currentFrame.stdoutText
                      ) : !currentFrame.waitingForInput ? (
                        <span className="text-slate-600 italic">No output printed yet...</span>
                      ) : null}
                    </div>
                    {currentFrame.waitingForInput && onSubmitInteractiveInput && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = inlinePromptVal;
                          if (trimmed.length === 0) return;
                          onSubmitInteractiveInput(trimmed);
                          setInlinePromptVal('');
                        }}
                        className="rounded-md border border-amber-500/40 bg-amber-950/20 p-2 space-y-1.5 whitespace-normal"
                      >
                        <div className="text-[11px] text-amber-300 font-mono flex items-center justify-between gap-2">
                          <span>
                            Paused at Line {currentFrame.waitingForInput.line} — awaiting{' '}
                            <strong>{currentFrame.waitingForInput.promptLabel}</strong> (
                            {currentFrame.waitingForInput.expectedType})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-cyan-400 font-bold select-none">&gt;</span>
                          <input
                            type="text"
                            value={inlinePromptVal}
                            onChange={(e) => setInlinePromptVal(e.target.value)}
                            placeholder="Type input value & press Enter..."
                            aria-label="Interactive stdin input"
                            className="flex-1 min-w-0 bg-[#0B0F19] border border-[#1E293B] focus:border-cyan-400/60 rounded px-2 py-1 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-[11px] font-mono shrink-0"
                          >
                            <CornerDownLeft className="w-3 h-3" />
                            <span>Send</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {bottomTab === 'stdin' && (
            <div className="flex flex-col min-h-0 bg-[#090D16]">
              <div className="px-2.5 py-1 border-b border-[#1E293B]/60 flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1.5 text-cyan-300">
                  <Keyboard className="w-3 h-3" />
                  <span>Standard Input Buffer (stdin)</span>
                </span>
                {onChangeStdin && stdin.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeStdin('')}
                    className="inline-flex items-center gap-1 px-1.5 py-0 rounded text-[10px] text-slate-400 hover:text-red-300 border border-[#1E293B] bg-[#0F1624]"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                    Clear
                  </button>
                )}
              </div>
              {isDomMode ? (
                <div className="flex-1 flex items-center justify-center p-3 text-xs font-mono text-slate-500">
                  HTML/CSS uses live DOM rendering; stdin applies to C/C++, Python, Java &amp; JavaScript.
                </div>
              ) : (
                <textarea
                  value={stdin}
                  onChange={(e) => onChangeStdin?.(e.target.value)}
                  spellCheck={false}
                  placeholder="Enter program inputs separated by spaces or newlines (e.g.&#10;5&#10;10 20 30)"
                  aria-label="Program Standard Input (stdin)"
                  className="flex-1 w-full resize-none bg-[#090D16] text-slate-100 font-mono text-xs p-2.5 focus:outline-none placeholder:text-slate-600"
                />
              )}
            </div>
          )}

          {(bottomTab === 'both' || bottomTab === 'diagnostics') && (
            <div className="flex flex-col min-h-0 bg-[#0B0F19]">
              <div className="px-2.5 py-1 border-b border-[#1E293B]/60 flex items-center justify-between text-[11px] font-mono">
                <span className="inline-flex items-center gap-1.5 text-cyan-300">
                  <ShieldAlert className="w-3 h-3" />
                  <span>Diagnostic Log</span>
                </span>
              </div>
              <div className="flex-1 overflow-auto p-2 space-y-1.5">
                {parseError ? (
                  <div className="p-2 rounded border border-red-500/40 bg-red-950/30 text-xs text-red-200 flex items-start gap-2">
                    <OctagonAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-red-300 font-mono">{parseError.title}</div>
                      <div className="text-red-200/90 mt-0.5">{parseError.message}</div>
                    </div>
                  </div>
                ) : currentFrame.diagnostics.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
                    0 runtime errors or warnings
                  </div>
                ) : (
                  currentFrame.diagnostics.map((d) => {
                    const isFatal = d.severity === 'fatal' || d.severity === 'error';
                    return (
                      <button
                        type="button"
                        key={d.id}
                        onClick={() => onJumpToLine?.(d.line)}
                        className={`w-full text-left p-2 rounded border text-[11px] transition-colors flex items-start gap-2 ${
                          isFatal
                            ? 'border-red-500/40 bg-red-950/25 hover:bg-red-950/40 text-red-200'
                            : d.severity === 'warning'
                              ? 'border-amber-500/40 bg-amber-950/20 hover:bg-amber-950/35 text-amber-200'
                              : 'border-cyan-500/30 bg-cyan-950/20 text-cyan-200'
                        }`}
                      >
                        {isFatal ? (
                          <OctagonAlert className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                        ) : d.severity === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 font-mono">
                            <span className="font-semibold truncate">{d.title}</span>
                            <span className="shrink-0 text-[10px] opacity-80">Line {d.line}</span>
                          </div>
                          <p className="opacity-90 leading-snug mt-0.5">{d.message}</p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
