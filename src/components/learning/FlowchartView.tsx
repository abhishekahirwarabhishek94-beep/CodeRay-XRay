import React from 'react';
import { GitCommitHorizontal } from 'lucide-react';
import { FlowchartNode, LanguageId } from '../../engine/types';
import { buildFlowchart } from '../../engine/analysis/flowchartBuilder';

interface FlowchartViewProps {
  code: string;
  language: LanguageId;
  activeLine: number;
  onJumpToLine?: (line: number) => void;
}

export const FlowchartView: React.FC<FlowchartViewProps> = ({
  code,
  language,
  activeLine,
  onJumpToLine,
}) => {
  const graph = buildFlowchart(code, language);
  const svgHeight = Math.max(260, graph.nodes.length * 76 + 40);
  const nodeMap = new Map<string, FlowchartNode>(graph.nodes.map((n) => [n.id, n]));

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
      <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
          <GitCommitHorizontal className="w-4 h-4" />
          Execution Flowchart (Synced with Dry Run)
        </span>
        <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400">
          <span className="text-emerald-300">● Start/End</span>
          <span className="text-amber-300">◆ Decision</span>
          <span className="text-cyan-300">▭ Process</span>
          <span className="text-purple-300">▱ Input/Output</span>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-xray-grid flex justify-center p-4">
        <svg width={440} height={svgHeight} className="overflow-visible">
          <defs>
            <marker
              id="fc-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#475569" />
            </marker>
            <marker
              id="fc-arrow-loop"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#F59E0B" />
            </marker>
          </defs>

          {/* Edges */}
          {graph.edges.map((edge) => {
            const from = nodeMap.get(edge.from);
            const to = nodeMap.get(edge.to);
            if (!from || !to) return null;

            if (edge.isLoopBack) {
              const x = from.x + 125;
              const y = from.y + 22;
              return (
                <g key={edge.id}>
                  <path
                    d={`M ${x} ${y - 6} C ${x + 54} ${y - 24}, ${x + 54} ${y + 24}, ${x} ${y + 8}`}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    markerEnd="url(#fc-arrow-loop)"
                  />
                  <text
                    x={x + 42}
                    y={y + 3}
                    fill="#FCD34D"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Repeat
                  </text>
                </g>
              );
            }

            const x1 = from.x;
            const y1 = from.y + 44;
            const x2 = to.x;
            const y2 = to.y;
            return (
              <line
                key={edge.id}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2 - 2}
                stroke="#475569"
                strokeWidth={1.75}
                markerEnd="url(#fc-arrow)"
              />
            );
          })}

          {/* Nodes */}
          {graph.nodes.map((node) => {
            const isActive = node.line === activeLine && node.kind !== 'start' && node.kind !== 'end';
            const fill = isActive ? '#0C4A6E' : '#0F1624';
            const stroke = isActive
              ? '#38BDF8'
              : node.kind === 'start' || node.kind === 'end'
                ? '#10B981'
                : node.kind === 'decision'
                  ? '#F59E0B'
                  : node.kind === 'output' || node.kind === 'input'
                    ? '#A855F7'
                    : '#334155';

            return (
              <g
                key={node.id}
                onClick={() => onJumpToLine?.(node.line)}
                className="cursor-pointer"
              >
                {node.kind === 'decision' ? (
                  <polygon
                    points={`${node.x},${node.y - 4} ${node.x + 128},${node.y + 22} ${node.x},${node.y + 48} ${node.x - 128},${node.y + 22}`}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isActive ? 2.5 : 1.75}
                  />
                ) : node.kind === 'output' || node.kind === 'input' ? (
                  <polygon
                    points={`${node.x - 120},${node.y} ${node.x + 132},${node.y} ${node.x + 116},${node.y + 44} ${node.x - 136},${node.y + 44}`}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isActive ? 2.5 : 1.75}
                  />
                ) : (
                  <rect
                    x={node.x - 125}
                    y={node.y}
                    width={250}
                    height={44}
                    rx={node.kind === 'start' || node.kind === 'end' ? 22 : 8}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isActive ? 2.5 : 1.75}
                  />
                )}

                <text
                  x={node.x}
                  y={node.y + 26}
                  textAnchor="middle"
                  fill={isActive ? '#E0F2FE' : '#E2E8F0'}
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight={isActive ? '700' : '500'}
                >
                  {node.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
