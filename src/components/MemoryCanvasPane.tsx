import React, { useMemo, useRef, useState } from 'react';
import {
  Layers,
  HardDrive,
  AlertTriangle,
  OctagonAlert,
  Sparkles,
  ArrowDown,
  ArrowUp,
  Skull,
  CheckCircle2,
} from 'lucide-react';
import { ExecutionFrame, HeapBlock, StackVariable } from '../engine/types';
import {
  computeContainerPreviewPlan,
  DEFAULT_CONTAINER_PREVIEW_LIMIT,
} from '../utils/containerPreview';
import { PointerArrowsOverlay } from './PointerArrowsOverlay';

interface MemoryCanvasPaneProps {
  currentFrame: ExecutionFrame;
  prevFrame?: ExecutionFrame;
}

export const MemoryCanvasPane: React.FC<MemoryCanvasPaneProps> = ({
  currentFrame,
  prevFrame,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const [hoveredVarId, setHoveredVarId] = useState<string | null>(null);

  const prevBlockMap = useMemo(() => {
    const prevBlocks = prevFrame?.heapBlocks;
    if (!prevBlocks || prevBlocks.length === 0) return undefined;
    return new Map<string, HeapBlock>(prevBlocks.map((b) => [b.id, b]));
  }, [prevFrame?.heapBlocks]);

  const fatalDiag = currentFrame.diagnostics.find((d) => d.severity === 'fatal');
  const leakDiags = currentFrame.diagnostics.filter((d) => d.code === 'MEMORY_LEAK');
  const activeDanglingArrows = currentFrame.arrows.filter((a) => a.kind === 'dangling');

  const allocatedCount = currentFrame.heapBlocks.filter((b) => b.status === 'ALLOCATED').length;
  const leakedCount = currentFrame.heapBlocks.filter((b) => b.status === 'LEAKED').length;
  const freedCount = currentFrame.heapBlocks.filter((b) => b.status === 'FREED').length;

  return (
    <section className="flex flex-col h-full bg-[#0B0F19] overflow-hidden">
      {/* Step Explanation & Active Bug Alert Banner */}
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
          {currentFrame.programFinished && !currentFrame.halted && leakDiags.length === 0 && (
            <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <CheckCircle2 className="w-3 h-3" />
              Clean Exit
            </span>
          )}
        </div>

        {/* Fatal Segmentation Fault / Double Free Banner */}
        {fatalDiag && (
          <div className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-red-950/50 border border-red-500/70 text-red-100 shadow-[0_0_20px_rgba(239,68,68,0.2)]">
            <OctagonAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <span className="font-mono font-bold text-red-300 uppercase tracking-wide mr-2">
                {fatalDiag.title}:
              </span>
              <span>
                {fatalDiag.message.toLowerCase().startsWith(fatalDiag.title.toLowerCase())
                  ? fatalDiag.message.slice(fatalDiag.title.length).replace(/^:\s*/, '')
                  : fatalDiag.message}
              </span>
            </div>
          </div>
        )}

        {/* Memory Leak Alert Banner */}
        {leakedCount > 0 && (
          <div className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-red-950/35 border border-red-500/50 text-red-100">
            <Skull className="w-4 h-4 text-red-400 shrink-0 mt-0.5 animate-pulse" />
            <div className="text-xs">
              <span className="font-mono font-bold text-red-300 uppercase tracking-wide mr-2">
                Memory Leak ({leakedCount}):
              </span>
              <span>
                {leakDiags[leakDiags.length - 1]?.message ??
                  'Allocated heap memory has no active stack pointer referencing it.'}
              </span>
            </div>
          </div>
        )}

        {/* Live Dangling Pointer Banner */}
        {activeDanglingArrows.length > 0 && !fatalDiag && (
          <div className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-amber-950/30 border border-amber-500/50 text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <span className="font-mono font-bold text-amber-300 uppercase tracking-wide mr-2">
                Dangling Pointer:
              </span>
              <span>
                {activeDanglingArrows.map((a) => a.fromVarName).join(', ')} still hold
                {activeDanglingArrows.length === 1 ? 's' : ''} a freed address. Set to{' '}
                <code className="font-mono text-cyan-300 bg-slate-900 px-1 rounded">nullptr</code>{' '}
                before dereferencing!
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Legend Bar */}
      <div className="shrink-0 px-4 py-1.5 border-b border-[#1E293B] bg-[#0B0F19] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <div className="flex items-center gap-4">
          <span className="font-semibold text-slate-300 uppercase tracking-wider text-[10px]">
            Memory X-Ray Canvas
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#38BDF8] inline-block" />
            Stack Ptr
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#10B981] inline-block" />
            Heap Ptr
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 border-t-2 border-dashed border-[#EF4444] inline-block" />
            Dangling
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="text-cyan-400 font-bold">⏚</span>
            nullptr
          </span>
        </div>
        <span className="text-[10px] text-slate-400 inline-flex items-center gap-2">
          <span className="hidden lg:inline px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
            Simulated Tracer
          </span>
          <span className="hidden sm:inline text-slate-500">
            Hover any pointer or block to highlight connections
          </span>
        </span>
      </div>

      {/* Scrollable Memory X-Ray Viewport */}
      <div ref={scrollContainerRef} className="relative flex-1 overflow-auto bg-xray-grid">
        <div ref={canvasWrapperRef} className="relative min-h-full pl-4 pr-9 py-5 md:p-6">
          {/* Dynamic SVG Arrow Overlay */}
          <PointerArrowsOverlay
            containerRef={canvasWrapperRef}
            scrollContainerRef={scrollContainerRef}
            arrows={currentFrame.arrows}
            hoveredVarId={hoveredVarId}
          />

          {/* Side-by-Side Stack & Heap Columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 xl:gap-20 items-start relative z-10">
            {/* LEFT COLUMN: STACK MEMORY */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0F1624]/90 border border-cyan-500/30">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-cyan-400" />
                  <span className="font-mono text-xs font-bold tracking-wider uppercase text-cyan-300">
                    Stack Memory
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                  <ArrowDown className="w-3 h-3 text-cyan-400" />
                  grows downward
                </span>
              </div>

              {currentFrame.stackFrames.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-[#1E293B] bg-[#0F1624]/40 text-center text-xs font-mono text-slate-500">
                  No active stack frames
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {currentFrame.stackFrames.map((frame, frameIdx) => (
                    <div
                      key={frame.id}
                      className="rounded-xl border border-[#1E293B] bg-[#0F1624]/85 backdrop-blur-sm overflow-visible shadow-lg"
                    >
                      <div className="px-3.5 py-2 border-b border-[#1E293B] bg-[#111827]/90 rounded-t-xl flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-cyan-400" />
                          <span className="font-mono text-xs font-semibold text-slate-100">
                            {frame.name}
                          </span>
                          {frameIdx === currentFrame.stackFrames.length - 1 && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                              Active Frame
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">
                          {frame.variables.length} var{frame.variables.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div className="p-3 space-y-2.5">
                        {frame.variables.length === 0 ? (
                          <div className="py-4 text-center text-xs font-mono text-slate-500 italic">
                            Frame empty — step forward to allocate variables
                          </div>
                        ) : (
                          frame.variables.map((v) => (
                            <StackVariableCard
                              key={v.id}
                              variable={v}
                              isHovered={hoveredVarId === v.id}
                              onHover={setHoveredVarId}
                            />
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: HEAP MEMORY */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0F1624]/90 border border-emerald-500/30">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-emerald-400" />
                  <span className="font-mono text-xs font-bold tracking-wider uppercase text-emerald-300">
                    Heap Memory
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
                  {allocatedCount > 0 && (
                    <span className="text-emerald-400">{allocatedCount} alloc</span>
                  )}
                  {freedCount > 0 && <span className="text-slate-400">{freedCount} freed</span>}
                  {leakedCount > 0 && (
                    <span className="text-red-400 font-bold">{leakedCount} leaked</span>
                  )}
                  <span className="inline-flex items-center gap-0.5 text-slate-500">
                    <ArrowUp className="w-3 h-3 text-emerald-400" />
                    dynamic
                  </span>
                </div>
              </div>

              {currentFrame.heapBlocks.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-[#1E293B] bg-[#0F1624]/40 text-center space-y-1.5">
                  <p className="text-xs font-mono text-slate-400">Heap is currently empty</p>
                  <p className="text-[11px] text-slate-500">
                    Use <code className="font-mono text-emerald-400">new</code> to dynamically allocate heap blocks.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {currentFrame.heapBlocks.map((block) => (
                    <HeapBlockCard
                      key={block.id}
                      block={block}
                      prevBlock={prevBlockMap?.get(block.id)}
                      hintText={currentFrame.statementText}
                      isHovered={hoveredVarId === block.id}
                      onHover={setHoveredVarId}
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
};

interface StackVariableCardProps {
  variable: StackVariable;
  isHovered: boolean;
  onHover: (id: string | null) => void;
}

const StackVariableCard: React.FC<StackVariableCardProps> = ({
  variable,
  isHovered,
  onHover,
}) => {
  const isDangling = variable.pointerTargetStatus === 'dangling';
  const isNull = variable.pointerTargetStatus === 'null';

  return (
    <div
      onMouseEnter={() => onHover(variable.id)}
      onMouseLeave={() => onHover(null)}
      className={`relative rounded-lg border p-2.5 transition-all duration-150 ${
        isDangling
          ? 'border-red-500/70 bg-red-950/20 shadow-[0_0_12px_rgba(239,68,68,0.18)]'
          : variable.justUpdated
            ? 'border-cyan-400 bg-cyan-950/25 shadow-[0_0_14px_rgba(56,189,248,0.22)]'
            : isHovered
              ? 'border-cyan-400/70 bg-[#131D31]'
              : 'border-[#1E293B] bg-[#0B0F19]/90 hover:border-slate-700'
      }`}
    >
      {/* Right-side target anchor for intra-stack pointers & references */}
      <span
        data-arrow-to={variable.id}
        data-arrow-side="right"
        className="absolute right-[-4px] top-3 w-2 h-2 rounded-full bg-transparent pointer-events-none"
      />

      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-sm font-bold text-slate-100 truncate">
            {variable.name}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold border ${
              variable.isPointer
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : variable.isReference
                  ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                  : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
            }`}
          >
            {variable.type}
          </span>
          {variable.justUpdated && (
            <Sparkles className="w-3 h-3 text-cyan-400 shrink-0" />
          )}
        </div>

        <span className="font-mono text-[11px] text-slate-400 shrink-0">
          {variable.isReference ? `alias ${variable.address}` : variable.address}
        </span>
      </div>

      {/* Value Row */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
          {variable.isReference ? 'Target Value' : 'Value'}
        </span>

        <div
          className={`relative flex items-center gap-2 px-2.5 py-1 rounded border font-mono text-xs font-semibold ${
            isDangling
              ? 'border-red-500/60 bg-red-950/40 text-red-300'
              : !variable.initialized
                ? 'border-amber-500/40 bg-amber-950/20 text-amber-300'
                : variable.isPointer
                  ? isNull
                    ? 'border-slate-700 bg-slate-900 text-slate-400'
                    : 'border-cyan-500/40 bg-[#0F172A] text-cyan-300'
                  : 'border-[#1E293B] bg-[#0F172A] text-slate-100'
          }`}
        >
          <span>{variable.value}</span>
          {isNull && (
            <span title="nullptr (Ground)" className="text-cyan-400 font-bold">
              ⏚
            </span>
          )}
          {/* Arrow source anchor on right edge of pointer/reference value box */}
          {(variable.isPointer || variable.isReference) && variable.initialized && (
            <span
              data-arrow-from={variable.id}
              className={`w-2 h-2 rounded-full border ${
                isDangling
                  ? 'bg-red-500 border-red-300'
                  : isNull
                    ? 'bg-slate-500 border-slate-300'
                    : 'bg-cyan-400 border-cyan-100'
              }`}
            />
          )}
        </div>
      </div>
    </div>
  );
};

interface HeapBlockCardProps {
  block: HeapBlock;
  prevBlock?: HeapBlock;
  hintText?: string;
  isHovered: boolean;
  onHover: (id: string | null) => void;
}

const HeapBlockCard: React.FC<HeapBlockCardProps> = ({
  block,
  prevBlock,
  hintText,
  isHovered,
  onHover,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const isAllocated = block.status === 'ALLOCATED';
  const isFreed = block.status === 'FREED';
  const isLeaked = block.status === 'LEAKED';
  const canTogglePreview =
    block.isArray && block.values.length > DEFAULT_CONTAINER_PREVIEW_LIMIT;

  const plan = block.isArray
    ? computeContainerPreviewPlan({
        totalItems: block.values.length,
        isExpanded,
        prevItemsCount: prevBlock?.values.length,
        getValueAt: (i) => block.values[i] ?? '',
        getPrevValueAt: prevBlock ? (i) => prevBlock.values[i] ?? '' : undefined,
        hintText,
        justUpdated: block.justUpdated,
      })
    : null;

  const shownValues =
    plan && plan.visibleCount < block.values.length
      ? block.values.slice(0, plan.visibleCount)
      : block.values;

  return (
    <div
      onMouseEnter={() => onHover(block.id)}
      onMouseLeave={() => onHover(null)}
      className={`relative rounded-xl border p-3 transition-all duration-150 ${
        isLeaked
          ? 'animate-leak-pulse border-red-500 bg-red-950/25'
          : isFreed
            ? 'border-dashed border-slate-600 bg-slate-900/45 opacity-75'
            : block.justUpdated
              ? 'border-emerald-400 bg-emerald-950/20 shadow-[0_0_16px_rgba(16,185,129,0.22)]'
              : isHovered
                ? 'border-emerald-400/80 bg-[#111C2D]'
                : 'border-emerald-500/45 bg-[#0F1624]/90 hover:border-emerald-400/70'
      }`}
    >
      {/* Target anchor for incoming Stack -> Heap arrows (right gutter on stacked mobile, left edge on desktop) */}
      <span
        data-arrow-to={block.id}
        data-arrow-side="left"
        className={`absolute right-[-5px] md:right-auto md:left-[-5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border ${
          isFreed
            ? 'bg-red-500/80 border-red-300'
            : isLeaked
              ? 'bg-red-500 border-red-200'
              : 'bg-emerald-400 border-emerald-100'
        }`}
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs font-bold text-slate-100">{block.address}</span>
          <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-slate-800/90 text-slate-300 border border-slate-700">
            {block.type} · {block.byteSize}B
          </span>
        </div>

        {/* Status Badge */}
        {isAllocated && (
          <span className="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
            ALLOCATED
          </span>
        )}
        {isFreed && (
          <span className="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold tracking-wider bg-slate-800 text-slate-400 border border-slate-600">
            FREED @ L{block.freedAtLine}
          </span>
        )}
        {isLeaked && (
          <span className="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold tracking-wider bg-red-500/20 text-red-300 border border-red-500/60">
            LEAKED @ L{block.leakedAtLine}
          </span>
        )}
      </div>

      {/* Value Cells */}
      {block.isArray ? (
        <>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
            {shownValues.map((val, idx) => (
              <div
                key={idx}
                className={`rounded border px-2 py-1.5 text-center font-mono ${
                  isFreed
                    ? 'border-slate-700/70 bg-slate-900/50 text-slate-500 line-through'
                    : isLeaked
                      ? 'border-red-500/40 bg-red-950/30 text-red-200'
                      : 'border-emerald-500/30 bg-[#0B0F19] text-emerald-200'
                }`}
              >
                <div className="text-[9px] text-slate-500">[{idx}]</div>
                <div className="text-xs font-semibold truncate">{val}</div>
              </div>
            ))}
          </div>

          {plan && plan.overflowUpdatedIndices.length > 0 && (
            <div className="mt-2 rounded-lg border border-cyan-500/40 bg-cyan-950/20 p-2 space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[10px] text-cyan-300">
                <span>Updated outside preview</span>
                {plan.extraUpdatedCount > 0 && (
                  <span className="text-cyan-400/80">+{plan.extraUpdatedCount} more</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {plan.overflowUpdatedIndices.map((idx) => (
                  <div
                    key={idx}
                    className="rounded border border-cyan-400/50 bg-[#0B0F19] px-2 py-1 font-mono text-[11px] flex items-center gap-1.5"
                  >
                    <span className="text-cyan-300">[{idx}]</span>
                    <span className="text-emerald-200 font-semibold">{block.values[idx]}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {canTogglePreview && plan && (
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
        </>
      ) : (
        <div
          className={`rounded-lg border px-3 py-2 flex items-center justify-between font-mono ${
            isFreed
              ? 'border-slate-700/70 bg-slate-900/50 text-slate-500 line-through'
              : isLeaked
                ? 'border-red-500/40 bg-red-950/30 text-red-200'
                : 'border-emerald-500/30 bg-[#0B0F19] text-emerald-200'
          }`}
        >
          <span className="text-[10px] uppercase tracking-wider text-slate-500">
            {isFreed ? 'Deallocated' : 'Value'}
          </span>
          <span className="text-sm font-bold">{block.values[0]}</span>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-500">
        <span>
          {block.allocKind === 'malloc'
            ? 'Allocated via malloc()'
            : block.allocKind === 'calloc'
              ? 'Allocated via calloc()'
              : `Allocated via new${block.isArray ? '[]' : ''}`}
        </span>
        <span>Line {block.allocatedAtLine}</span>
      </div>
    </div>
  );
};
