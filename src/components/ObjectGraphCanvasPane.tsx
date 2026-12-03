import React, { useMemo, useRef, useState } from 'react';
import {
  Layers,
  Boxes,
  OctagonAlert,
  Sparkles,
  ArrowDown,
  CheckCircle2,
  Link2,
} from 'lucide-react';
import {
  HeapObjectSnapshot,
  LanguageId,
  StackVariable,
  VisualizerFrame,
} from '../engine/types';
import {
  computeContainerPreviewPlan,
  DEFAULT_CONTAINER_PREVIEW_LIMIT,
} from '../utils/containerPreview';
import { PointerArrowsOverlay } from './PointerArrowsOverlay';

interface ObjectGraphCanvasPaneProps {
  currentFrame: VisualizerFrame;
  prevFrame?: VisualizerFrame;
}

const LANG_RUNTIME_LABELS: Record<Exclude<LanguageId, 'cpp' | 'htmlcss'>, { stack: string; heap: string }> = {
  python: { stack: 'Call Stack / Frames', heap: 'Python Object Heap' },
  java: { stack: 'JVM Stack Frames', heap: 'JVM Object Heap' },
  javascript: { stack: 'Call Stack / Lex Env', heap: 'JS Object & Closure Heap' },
};

export const ObjectGraphCanvasPane: React.FC<ObjectGraphCanvasPaneProps> = React.memo(({
  currentFrame,
  prevFrame,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const prevHeapMap = useMemo(() => {
    const prevObjs = prevFrame?.heapObjects;
    if (!prevObjs || prevObjs.length === 0) return undefined;
    return new Map<string, HeapObjectSnapshot>(prevObjs.map((o) => [o.id, o]));
  }, [prevFrame?.heapObjects]);

  const hintText = currentFrame.explanation || currentFrame.statementText;

  const langKey = (currentFrame.language === 'python' || currentFrame.language === 'java' || currentFrame.language === 'javascript'
    ? currentFrame.language
    : 'python') as Exclude<LanguageId, 'cpp' | 'htmlcss'>;
  const labels = LANG_RUNTIME_LABELS[langKey];
  const fatalDiag = currentFrame.diagnostics.find((d) => d.severity === 'fatal');
  const heapObjects = currentFrame.heapObjects ?? [];

  return (
    <section className="flex flex-col h-full bg-[#0B0F19] overflow-hidden">
      {/* Step Explanation & Fatal Banner */}
      <div className="shrink-0 border-b border-[#1E293B] bg-[#0F1624] px-4 py-2.5 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 inline-flex items-center justify-center px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 font-mono text-[11px] font-semibold text-cyan-300 shrink-0">
              Line {currentFrame.line}
            </span>
            <p className="text-xs sm:text-sm text-slate-200 leading-snug">
              {currentFrame.explanation}
            </p>
          </div>
          {currentFrame.programFinished && !currentFrame.halted && (
            <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <CheckCircle2 className="w-3 h-3" />
              Finished
            </span>
          )}
        </div>

        {fatalDiag && (
          <div className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-red-950/50 border border-red-500/70 text-red-100">
            <OctagonAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <span className="font-mono font-bold text-red-300 uppercase tracking-wide mr-2">
                {fatalDiag.title}:
              </span>
              <span>{fatalDiag.message}</span>
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="shrink-0 px-4 py-1.5 border-b border-[#1E293B] bg-[#0B0F19] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <div className="flex items-center gap-4">
          <span className="font-semibold text-slate-300 uppercase tracking-wider text-[10px]">
            Object &amp; Reference Graph
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#10B981] inline-block" />
            Object Reference
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="text-cyan-400 font-bold">⏚</span>
            null
          </span>
        </div>
        <span className="text-[10px] text-slate-400 inline-flex items-center gap-2">
          <span className="hidden lg:inline px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
            Simulated Tracer
          </span>
          <span className="hidden sm:inline text-slate-500">
            Shared arrows indicate aliased heap references
          </span>
        </span>
      </div>

      {/* Scrollable Viewport */}
      <div ref={scrollContainerRef} className="relative flex-1 overflow-auto bg-xray-grid">
        <div ref={canvasWrapperRef} className="relative min-h-full pl-4 pr-9 py-5 md:p-6">
          <PointerArrowsOverlay
            containerRef={canvasWrapperRef}
            scrollContainerRef={scrollContainerRef}
            arrows={currentFrame.arrows}
            hoveredVarId={hoveredId}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 xl:gap-20 items-start relative z-10">
            {/* LEFT COLUMN: CALL STACK / FRAMES */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0F1624]/90 border border-cyan-500/30">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-cyan-400" />
                  <span className="font-mono text-xs font-bold tracking-wider uppercase text-cyan-300">
                    {labels.stack}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                  <ArrowDown className="w-3 h-3 text-cyan-400" />
                  {currentFrame.stackFrames.length} frame{currentFrame.stackFrames.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex flex-col gap-3.5">
                {currentFrame.stackFrames.map((frame, idx) => (
                  <div
                    key={frame.id}
                    className="rounded-xl border border-[#1E293B] bg-[#0F1624]/85 backdrop-blur-sm shadow-lg"
                  >
                    <div className="px-3.5 py-2 border-b border-[#1E293B] bg-[#111827]/90 rounded-t-xl flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
                        <span className="font-mono text-xs font-semibold text-slate-100 truncate">
                          {frame.name}
                        </span>
                      </div>
                      {idx === currentFrame.stackFrames.length - 1 && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
                          Active
                        </span>
                      )}
                    </div>

                    <div className="p-3 space-y-2">
                      {frame.variables.length === 0 ? (
                        <div className="py-3 text-center text-xs font-mono text-slate-500 italic">
                          Frame empty — step forward to bind variables
                        </div>
                      ) : (
                        frame.variables.map((v) => (
                          <FrameVarCard
                            key={v.id}
                            variable={v}
                            isHovered={hoveredId === v.id}
                            onHover={setHoveredId}
                          />
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* RIGHT COLUMN: OBJECT HEAP */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0F1624]/90 border border-emerald-500/30">
                <div className="flex items-center gap-2 min-w-0">
                  <Boxes className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-mono text-xs font-bold tracking-wider uppercase text-emerald-300 truncate">
                    {labels.heap}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {heapObjects.length} live object{heapObjects.length === 1 ? '' : 's'}
                </span>
              </div>

              {heapObjects.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-[#1E293B] bg-[#0F1624]/40 text-center space-y-1.5">
                  <p className="text-xs font-mono text-slate-400">No live heap objects yet</p>
                  <p className="text-[11px] text-slate-500">
                    Lists, dicts, arrays, class instances, strings, and closures appear here when allocated.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {heapObjects.map((obj) => (
                    <HeapObjectCard
                      key={obj.id}
                      obj={obj}
                      prevObj={prevHeapMap?.get(obj.id)}
                      hintText={hintText}
                      isHovered={hoveredId === obj.id}
                      onHover={setHoveredId}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

const FrameVarCard: React.FC<{
  variable: StackVariable;
  isHovered: boolean;
  onHover: (id: string | null) => void;
}> = ({ variable, isHovered, onHover }) => {
  const isNull = variable.pointerTargetStatus === 'null';
  const hasArrow = variable.isPointer;

  return (
    <div
      onMouseEnter={() => onHover(variable.id)}
      onMouseLeave={() => onHover(null)}
      className={`relative rounded-lg border px-3 py-2 flex items-center justify-between gap-2 transition-all duration-150 ${
        variable.justUpdated
          ? 'border-cyan-400 bg-cyan-950/25 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
          : isHovered
            ? 'border-cyan-400/70 bg-[#131D31]'
            : 'border-[#1E293B] bg-[#0B0F19]/90 hover:border-slate-700'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-mono text-xs sm:text-sm font-bold text-slate-100 truncate">
          {variable.name}
        </span>
        <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
          {variable.type}
        </span>
        {variable.justUpdated && <Sparkles className="w-3 h-3 text-cyan-400 shrink-0" />}
      </div>

      <div
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono text-xs font-semibold ${
          isNull
            ? 'border-slate-700 bg-slate-900 text-slate-400'
            : hasArrow
              ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300'
              : 'border-[#1E293B] bg-[#0F172A] text-slate-100'
        }`}
      >
        <span>{variable.value}</span>
        {isNull && <span className="text-cyan-400 font-bold">⏚</span>}
        {hasArrow && (
          <span
            data-arrow-from={variable.id}
            className={`w-2 h-2 rounded-full border ${
              isNull ? 'bg-slate-500 border-slate-300' : 'bg-emerald-400 border-emerald-100'
            }`}
          />
        )}
      </div>
    </div>
  );
};

const HeapObjectCard: React.FC<{
  obj: HeapObjectSnapshot;
  prevObj?: HeapObjectSnapshot;
  hintText?: string;
  isHovered: boolean;
  onHover: (id: string | null) => void;
}> = ({ obj, prevObj, hintText, isHovered, onHover }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const isClosure = obj.kind === 'closure';
  const isString = obj.kind === 'string';
  const isGridKind = obj.kind === 'list' || obj.kind === 'tuple' || obj.kind === 'array';
  const canTogglePreview = obj.entries.length > DEFAULT_CONTAINER_PREVIEW_LIMIT;

  const plan = computeContainerPreviewPlan({
    totalItems: obj.entries.length,
    isExpanded,
    prevItemsCount: prevObj?.entries.length,
    getValueAt: (i) => obj.entries[i]?.value ?? '',
    getPrevValueAt: prevObj ? (i) => prevObj.entries[i]?.value ?? '' : undefined,
    hintText,
    justUpdated: obj.justUpdated,
  });

  const shownEntries =
    plan.visibleCount < obj.entries.length
      ? obj.entries.slice(0, plan.visibleCount)
      : obj.entries;

  return (
    <div
      onMouseEnter={() => onHover(obj.id)}
      onMouseLeave={() => onHover(null)}
      className={`relative rounded-xl border p-3 transition-all duration-150 ${
        obj.justUpdated
          ? 'border-emerald-400 bg-emerald-950/20 shadow-[0_0_16px_rgba(16,185,129,0.22)]'
          : isHovered
            ? 'border-emerald-400/80 bg-[#111C2D]'
            : isClosure
              ? 'border-purple-500/45 bg-[#121329]/90 hover:border-purple-400/70'
              : 'border-emerald-500/40 bg-[#0F1624]/90 hover:border-emerald-400/70'
      }`}
    >
      {/* Target anchor (right gutter on stacked mobile, left edge on desktop) */}
      <span
        data-arrow-to={obj.id}
        data-arrow-side="left"
        className={`absolute right-[-5px] md:right-auto md:left-[-5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border ${
          isClosure
            ? 'bg-purple-400 border-purple-100'
            : 'bg-emerald-400 border-emerald-100'
        }`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold border ${
              isClosure
                ? 'bg-purple-500/15 text-purple-300 border-purple-500/40'
                : isString
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            }`}
          >
            {obj.typeName}
          </span>
          <span className="font-mono text-[11px] text-slate-300">{obj.label}</span>
          {obj.isMutable !== undefined && (
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[9px] uppercase border ${
                obj.isMutable
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-sky-500/10 text-sky-300 border-sky-500/30'
              }`}
            >
              {obj.isMutable ? 'Mutable' : 'Immutable'}
            </span>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold border ${
            obj.refCount > 1
              ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
              : 'bg-slate-800 text-slate-300 border-slate-700'
          }`}
          title="Live incoming references"
        >
          <Link2 className="w-3 h-3" />
          refs: {obj.refCount}
        </span>
      </div>

      {isGridKind ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
          {shownEntries.length === 0 ? (
            <div className="col-span-full py-2 text-center font-mono text-xs text-slate-500 italic">
              [ empty ]
            </div>
          ) : (
            shownEntries.map((entry) => (
              <div
                key={entry.key}
                className="rounded border border-emerald-500/30 bg-[#0B0F19] px-2 py-1.5 text-center font-mono"
              >
                <div className="text-[9px] text-slate-500">{entry.key}</div>
                <div className="text-xs font-semibold text-emerald-200 truncate">
                  {entry.value}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-1">
          {shownEntries.length === 0 ? (
            <div className="py-2 text-center font-mono text-xs text-slate-500 italic">
              {'{ empty }'}
            </div>
          ) : (
            shownEntries.map((entry) => (
              <div
                key={entry.key}
                className="flex items-center justify-between gap-3 rounded border border-[#1E293B] bg-[#0B0F19] px-2.5 py-1.5 font-mono text-xs"
              >
                <span className="text-slate-400 truncate">{entry.key}</span>
                <span className="text-emerald-200 font-semibold truncate">{entry.value}</span>
              </div>
            ))
          )}
        </div>
      )}

      {plan.overflowUpdatedIndices.length > 0 && (
        <div className="mt-2 rounded-lg border border-cyan-500/40 bg-cyan-950/20 p-2 space-y-1.5">
          <div className="flex items-center justify-between font-mono text-[10px] text-cyan-300">
            <span>Updated outside preview</span>
            {plan.extraUpdatedCount > 0 && (
              <span className="text-cyan-400/80">+{plan.extraUpdatedCount} more</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {plan.overflowUpdatedIndices.map((idx) => {
              const entry = obj.entries[idx];
              if (!entry) return null;
              return (
                <div
                  key={entry.key}
                  className="rounded border border-cyan-400/50 bg-[#0B0F19] px-2 py-1 font-mono text-[11px] flex items-center gap-1.5"
                >
                  <span className="text-cyan-300">{entry.key}</span>
                  <span className="text-emerald-200 font-semibold">{entry.value}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {canTogglePreview && (
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="mt-2 w-full py-1 px-2.5 rounded-md border border-[#1E293B] bg-[#0B0F19] hover:border-cyan-500/50 hover:text-cyan-300 text-slate-300 font-mono text-[11px] transition-colors"
        >
          {isExpanded
            ? `Collapse preview (show first ${DEFAULT_CONTAINER_PREVIEW_LIMIT} of ${plan.total})`
            : `Show all ${plan.total} items (${plan.hiddenCount} hidden)`}
        </button>
      )}
    </div>
  );
};
