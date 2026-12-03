import React, { useCallback, useLayoutEffect, useState } from 'react';
import { PointerArrow } from '../engine/types';

interface PointerArrowsOverlayProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  arrows: PointerArrow[];
  hoveredVarId: string | null;
}

interface ComputedPath {
  arrow: PointerArrow;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  pathD: string;
  midX: number;
  midY: number;
  isNull: boolean;
  isUnresolvedDangling: boolean;
}

const COLOR_MAP: Record<PointerArrow['kind'], string> = {
  stack: '#38BDF8',
  heap: '#10B981',
  object: '#10B981',
  dangling: '#EF4444',
  null: '#64748B',
  reference: '#7DD3FC',
};

export const PointerArrowsOverlay: React.FC<PointerArrowsOverlayProps> = React.memo(({
  containerRef,
  scrollContainerRef,
  arrows,
  hoveredVarId,
}) => {
  const [paths, setPaths] = useState<ComputedPath[]>([]);
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const recompute = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const cRect = container.getBoundingClientRect();
    const nextWidth = Math.max(container.scrollWidth, cRect.width);
    const nextHeight = Math.max(container.scrollHeight, cRect.height);
    setSvgSize((prev) =>
      prev.width === nextWidth && prev.height === nextHeight
        ? prev
        : { width: nextWidth, height: nextHeight }
    );

    const computed: ComputedPath[] = [];
    let stackArcCounter = 0;

    for (const arrow of arrows) {
      const fromEl = container.querySelector<HTMLElement>(
        `[data-arrow-from="${CSS.escape(arrow.fromVarId)}"]`
      );
      if (!fromEl) continue;

      const fRect = fromEl.getBoundingClientRect();
      const x1 = fRect.left - cRect.left + fRect.width / 2;
      const y1 = fRect.top - cRect.top + fRect.height / 2;

      if (arrow.kind === 'null') {
        computed.push({
          arrow,
          x1,
          y1,
          x2: x1 + 22,
          y2: y1,
          pathD: `M ${x1} ${y1} L ${x1 + 22} ${y1}`,
          midX: x1 + 22,
          midY: y1,
          isNull: true,
          isUnresolvedDangling: false,
        });
        continue;
      }

      const toEl = arrow.toTargetId
        ? container.querySelector<HTMLElement>(
            `[data-arrow-to="${CSS.escape(arrow.toTargetId)}"]`
          )
        : null;

      if (!toEl) {
        const x2 = x1 + 42;
        computed.push({
          arrow,
          x1,
          y1,
          x2,
          y2: y1,
          pathD: `M ${x1} ${y1} L ${x2} ${y1}`,
          midX: x2,
          midY: y1,
          isNull: false,
          isUnresolvedDangling: true,
        });
        continue;
      }

      const tRect = toEl.getBoundingClientRect();
      const x2 = tRect.left - cRect.left + tRect.width / 2;
      const y2 = tRect.top - cRect.top + tRect.height / 2;
      const toSide = toEl.dataset.arrowSide;
      const isStackedRightGutter =
        toSide !== 'right' &&
        Math.abs(y2 - y1) > 16 &&
        x2 >= cRect.width * 0.55 &&
        x1 >= cRect.width * 0.35;

      if (toSide === 'right' || isStackedRightGutter) {
        const arcDepth = 42 + (stackArcCounter % 4) * 18;
        stackArcCounter++;
        const cx =
          toSide === 'right'
            ? Math.max(x1, x2) + arcDepth
            : Math.min(cRect.width - 4, Math.max(x1, x2) + 14 + (stackArcCounter % 3) * 6);
        const pathD = `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
        const midX = 0.125 * x1 + 0.75 * cx + 0.125 * x2;
        const midY = (y1 + y2) / 2;
        computed.push({
          arrow,
          x1,
          y1,
          x2,
          y2,
          pathD,
          midX,
          midY,
          isNull: false,
          isUnresolvedDangling: false,
        });
      } else {
        const dx = Math.max(46, Math.abs(x2 - x1) * 0.45);
        const cx1 = x1 + dx;
        const cx2 = x2 - dx;
        const pathD = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
        const midX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
        const midY = (y1 + y2) / 2;
        computed.push({
          arrow,
          x1,
          y1,
          x2,
          y2,
          pathD,
          midX,
          midY,
          isNull: false,
          isUnresolvedDangling: false,
        });
      }
    }

    setPaths(computed);
  }, [arrows, containerRef]);

  useLayoutEffect(() => {
    let rafHandle: number | null = null;
    const scheduleRecompute = () => {
      if (rafHandle !== null) cancelAnimationFrame(rafHandle);
      rafHandle = requestAnimationFrame(() => {
        rafHandle = null;
        recompute();
      });
    };

    recompute();
    scheduleRecompute();

    const container = containerRef.current;
    const scrollEl = scrollContainerRef.current;
    const resizeObserver = new ResizeObserver(scheduleRecompute);
    const mutationObserver = new MutationObserver(scheduleRecompute);

    if (container) {
      resizeObserver.observe(container);
      Array.from(container.children).forEach((child) => {
        resizeObserver.observe(child);
      });
      mutationObserver.observe(container, { childList: true, subtree: true });
    }
    if (scrollEl) {
      resizeObserver.observe(scrollEl);
      scrollEl.addEventListener('scroll', scheduleRecompute, { passive: true });
    }
    window.addEventListener('resize', scheduleRecompute);

    return () => {
      if (rafHandle !== null) cancelAnimationFrame(rafHandle);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      if (scrollEl) {
        scrollEl.removeEventListener('scroll', scheduleRecompute);
      }
      window.removeEventListener('resize', scheduleRecompute);
    };
  }, [recompute, containerRef, scrollContainerRef]);

  return (
    <svg
      width={svgSize.width}
      height={svgSize.height}
      className="pointer-events-none absolute top-0 left-0 z-20 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        {(['stack', 'heap', 'object', 'dangling', 'reference'] as const).map((kind) => (
          <marker
            key={kind}
            id={`arrowhead-${kind}`}
            markerWidth="9"
            markerHeight="9"
            refX="7"
            refY="4.5"
            orient="auto"
          >
            <path d="M 0 1 L 8 4.5 L 0 8 z" fill={COLOR_MAP[kind]} />
          </marker>
        ))}
        <filter id="arrow-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {paths.map(({ arrow, x1, y1, x2, y2, pathD, midX, midY, isNull, isUnresolvedDangling }) => {
        const stroke = COLOR_MAP[arrow.kind];
        const isHighlighted =
          hoveredVarId !== null &&
          (arrow.fromVarId === hoveredVarId || arrow.toTargetId === hoveredVarId);
        const isDimmed = hoveredVarId !== null && !isHighlighted;

        if (isNull) {
          return (
            <g
              key={arrow.id}
              opacity={isDimmed ? 0.25 : 1}
              className="transition-opacity duration-150"
            >
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={stroke}
                strokeWidth={isHighlighted ? 2.5 : 1.75}
              />
              <line x1={x2} y1={y2 - 7} x2={x2} y2={y2 + 7} stroke="#38BDF8" strokeWidth={2} />
              <line x1={x2 + 4} y1={y2 - 5} x2={x2 + 4} y2={y2 + 5} stroke="#38BDF8" strokeWidth={1.75} />
              <line x1={x2 + 8} y1={y2 - 2.5} x2={x2 + 8} y2={y2 + 2.5} stroke="#38BDF8" strokeWidth={1.5} />
            </g>
          );
        }

        if (isUnresolvedDangling) {
          return (
            <g
              key={arrow.id}
              opacity={isDimmed ? 0.25 : 1}
              className="transition-opacity duration-150"
            >
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="#EF4444"
                strokeWidth={2}
                strokeDasharray="5 4"
                className="animate-dash-flow"
              />
              <g transform={`translate(${x2}, ${y2})`}>
                <rect x={2} y={-10} width={68} height={20} rx={4} fill="#450A0A" stroke="#EF4444" strokeWidth={1} />
                <text
                  x={36}
                  y={3.5}
                  textAnchor="middle"
                  fill="#FCA5A5"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  ⚠ DANGLING
                </text>
              </g>
            </g>
          );
        }

        const isDangling = arrow.kind === 'dangling';
        const isRef = arrow.kind === 'reference';

        return (
          <g
            key={arrow.id}
            opacity={isDimmed ? 0.2 : 1}
            className="transition-opacity duration-150"
          >
            <path
              d={pathD}
              fill="none"
              stroke={stroke}
              strokeWidth={isHighlighted ? 5 : 3.5}
              strokeOpacity={isHighlighted ? 0.28 : 0.12}
            />
            <path
              d={pathD}
              fill="none"
              stroke={stroke}
              strokeWidth={isHighlighted ? 2.6 : 2}
              strokeDasharray={isDangling ? '6 4' : isRef ? '3 3' : undefined}
              markerEnd={`url(#arrowhead-${arrow.kind})`}
              filter={isHighlighted ? 'url(#arrow-glow)' : undefined}
              className={isDangling ? 'animate-dash-flow' : undefined}
            />
            <circle cx={x1} cy={y1} r={3.2} fill={stroke} />

            {isDangling && (
              <g transform={`translate(${midX}, ${midY})`}>
                <rect x={-40} y={-10} width={80} height={20} rx={4} fill="#450A0A" stroke="#EF4444" strokeWidth={1} />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  fill="#FCA5A5"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  ⚠ DANGLING
                </text>
              </g>
            )}

            {isRef && (
              <g transform={`translate(${midX}, ${midY})`}>
                <rect x={-20} y={-9} width={40} height={18} rx={4} fill="#0C4A6E" stroke="#38BDF8" strokeWidth={1} />
                <text
                  x={0}
                  y={3}
                  textAnchor="middle"
                  fill="#BAE6FD"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                >
                  alias
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
});
