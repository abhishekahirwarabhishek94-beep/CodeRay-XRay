import React, { useMemo } from 'react';
import { GitCommitHorizontal } from 'lucide-react';
import { ExplanationLanguage, FlowchartNode, LanguageId } from '../../engine/types';
import { buildFlowchart } from '../../engine/analysis/flowchartBuilder';

interface FlowchartViewProps {
  code: string;
  language: LanguageId;
  activeLine: number;
  explanationLang?: ExplanationLanguage;
  onJumpToLine?: (line: number) => void;
}

export const FlowchartView: React.FC<FlowchartViewProps> = React.memo(({
  code,
  language,
  activeLine,
  explanationLang = 'en',
  onJumpToLine,
}) => {
  const isHi = explanationLang === 'hi';
  const graph = useMemo(() => buildFlowchart(code, language), [code, language]);
  const svgHeight = Math.max(260, graph.nodes.length * 76 + 40);
  const nodeMap = useMemo(
    () => new Map<string, FlowchartNode>(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes]
  );
  const activeNode = graph.nodes.find(
    (n) => n.line === activeLine && n.kind !== 'start' && n.kind !== 'end'
  );

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
      <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
          <GitCommitHorizontal className="w-4 h-4" />
          {isHi
            ? `फ़्लोचार्ट जनरेटर (सिंक्ड: लाइन ${activeLine})`
            : `Flowchart Generator (Synced: Line ${activeLine})`}
          {activeNode && (
            <span className="ml-1 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 text-[10px] border border-cyan-400/30">
              {activeNode.kind.toUpperCase()}
            </span>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-400">
          <span className="text-emerald-300">{isHi ? '● शुरुआत/अंत' : '● Start/End'}</span>
          <span className="text-amber-300">{isHi ? '◆ निर्णय' : '◆ Decision'}</span>
          <span className="text-orange-300">{isHi ? '⬡ लूप' : '⬡ Loop'}</span>
          <span className="text-cyan-300">{isHi ? '▭ प्रक्रिया' : '▭ Process'}</span>
          <span className="text-purple-300">{isHi ? '▱ इनपुट/आउटपुट' : '▱ Input/Output'}</span>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-xray-grid flex justify-center p-4">
        <svg width={460} height={svgHeight} className="overflow-visible">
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
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#FB923C" />
            </marker>
          </defs>

          {/* Edges */}
          {graph.edges.map((edge) => {
            const from = nodeMap.get(edge.from);
            const to = nodeMap.get(edge.to);
            if (!from || !to) return null;

            if (edge.isLoopBack) {
              const x = from.x + 130;
              const y = from.y + 22;
              return (
                <g key={edge.id}>
                  <path
                    d={`M ${x} ${y - 6} C ${x + 56} ${y - 26}, ${x + 56} ${y + 26}, ${x} ${y + 8}`}
                    fill="none"
                    stroke="#FB923C"
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    markerEnd="url(#fc-arrow-loop)"
                  />
                  <text
                    x={x + 44}
                    y={y + 3}
                    fill="#FDBA74"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isHi ? 'दोहराएं' : 'Repeat'}
                  </text>
                </g>
              );
            }

            const x1 = from.x;
            const y1 = from.y + 44;
            const x2 = to.x;
            const y2 = to.y;
            return (
              <g key={edge.id}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2 - 2}
                  stroke="#475569"
                  strokeWidth={1.75}
                  markerEnd="url(#fc-arrow)"
                />
                {edge.label && (
                  <text
                    x={x1 + 8}
                    y={(y1 + y2) / 2 + 3}
                    fill="#94A3B8"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {edge.label}
                  </text>
                )}
              </g>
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
                  : node.kind === 'loop'
                    ? '#FB923C'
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
                    points={`${node.x},${node.y - 4} ${node.x + 132},${node.y + 22} ${node.x},${node.y + 48} ${node.x - 132},${node.y + 22}`}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isActive ? 2.5 : 1.75}
                  />
                ) : node.kind === 'loop' ? (
                  <polygon
                    points={`${node.x - 116},${node.y} ${node.x + 116},${node.y} ${node.x + 134},${node.y + 22} ${node.x + 116},${node.y + 44} ${node.x - 116},${node.y + 44} ${node.x - 134},${node.y + 22}`}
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
});
