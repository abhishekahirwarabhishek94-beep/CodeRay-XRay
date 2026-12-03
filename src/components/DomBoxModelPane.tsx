import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  GitFork,
  Box,
  ChevronRight,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import { BoxModelMetrics, Diagnostic, DomNodeSnapshot } from '../engine/types';
import { buildSandboxedHtmlSrcDoc, parseSandboxMessage } from '../engine/htmlCss/parser';

interface DomBoxModelPaneProps {
  code: string;
  domTree: DomNodeSnapshot | null | undefined;
  diagnostics?: Diagnostic[];
}

const DEFAULT_METRICS: BoxModelMetrics = {
  xrayId: 'root',
  tagName: 'body',
  selectorLabel: 'body',
  width: 0,
  height: 0,
  margin: { top: 0, right: 0, bottom: 0, left: 0 },
  border: { top: 0, right: 0, bottom: 0, left: 0 },
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  display: 'block',
  position: 'static',
  boxSizing: 'border-box',
};

export const DomBoxModelPane: React.FC<DomBoxModelPaneProps> = React.memo(({
  code,
  domTree,
  diagnostics = [],
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [selectedId, setSelectedId] = useState<string>('root.0');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [metrics, setMetrics] = useState<BoxModelMetrics>(DEFAULT_METRICS);
  const [showAllWarnings, setShowAllWarnings] = useState(false);

  const srcDoc = useMemo(() => buildSandboxedHtmlSrcDoc(code), [code]);
  const activeInspectId = hoveredId ?? selectedId;

  // Listen for live computed Box Model metrics & clicks strictly from our sandboxed iframe
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      const parsed = parseSandboxMessage(e.data);
      if (!parsed) return;
      if (parsed.type === 'XRAY_METRICS') {
        setMetrics(parsed.metrics);
      } else if (parsed.type === 'XRAY_NODE_CLICKED') {
        setSelectedId(parsed.xrayId);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Post highlight/inspect command to iframe whenever activeInspectId changes or iframe loads
  const sendInspectToIframe = (xrayId: string | null) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: 'XRAY_INSPECT', xrayId }, '*');
  };

  useEffect(() => {
    sendInspectToIframe(activeInspectId);
  }, [activeInspectId]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section className="flex flex-col h-full bg-[#0B0F19] overflow-hidden">
      {/* Banner */}
      <div className="shrink-0 border-b border-[#1E293B] bg-[#0F1624] px-4 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-200">
          <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Live DOM &amp; CSS Box Model X-Ray — hover or click any DOM node (or element in preview) to inspect layout boxes.
          </span>
        </div>
        <span className="hidden sm:inline-flex items-center gap-2 font-mono text-[10px] text-slate-400 shrink-0">
          <span className="text-amber-400">■ Margin</span>
          <span className="text-yellow-400">■ Border</span>
          <span className="text-emerald-400">■ Padding</span>
          <span className="text-cyan-400">■ Content</span>
        </span>
      </div>

      {diagnostics.length > 0 && (
        <div className="shrink-0 border-b border-amber-500/35 bg-amber-950/30 px-4 py-1.5 text-[11px] text-amber-200 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-mono font-semibold text-amber-300 shrink-0">
                DOM Notice ({diagnostics.length}):
              </span>
              <span className="truncate">
                Line {diagnostics[0].line}: {diagnostics[0].message}
              </span>
            </div>
            {diagnostics.length > 1 && (
              <button
                type="button"
                onClick={() => setShowAllWarnings((prev) => !prev)}
                className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              >
                {showAllWarnings ? 'Hide extra' : `+${diagnostics.length - 1} more`}
              </button>
            )}
          </div>
          {showAllWarnings && diagnostics.length > 1 && (
            <ul className="pl-5 list-disc space-y-0.5 text-[11px] text-amber-100/90 max-h-24 overflow-y-auto">
              {diagnostics.slice(1).map((diag) => (
                <li key={diag.id}>
                  <span className="font-mono text-amber-300">Line {diag.line}:</span> {diag.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Split View: Top Live Preview (46%), Bottom DOM Tree + CSS Box Model (54%) */}
      <div className="flex-1 min-h-0 flex flex-col divide-y divide-[#1E293B] overflow-hidden">
        {/* Top: Live Sandboxed Preview */}
        <div className="h-[46%] min-h-[155px] flex flex-col bg-[#0B0F19]">
          <div className="shrink-0 px-3 py-1.5 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between text-[11px] font-mono">
            <span className="inline-flex items-center gap-1.5 text-cyan-300 font-semibold">
              <Eye className="w-3.5 h-3.5" />
              Live Sandboxed Preview (iframe)
            </span>
            <span className="text-slate-500">sandbox=&quot;allow-scripts&quot;</span>
          </div>
          <div className="flex-1 min-h-0 bg-[#0B0F19]">
            <iframe
              ref={iframeRef}
              title="HTML/CSS Live Sandboxed Preview"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              onLoad={() => sendInspectToIframe(activeInspectId)}
              className="w-full h-full border-0 bg-[#0B0F19]"
            />
          </div>
        </div>

        {/* Bottom: DOM Tree (left) + CSS Box Model Inspector (right) */}
        <div className="h-[54%] min-h-[210px] grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1E293B] overflow-hidden bg-[#0B0F19]">
          {/* Interactive Collapsible DOM Tree */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            <div className="shrink-0 px-3 py-1.5 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <GitFork className="w-3.5 h-3.5" />
                Interactive DOM Tree
              </span>
              <span className="text-slate-500">Click node to lock</span>
            </div>
            <div className="flex-1 overflow-auto p-2.5 font-mono text-xs">
              {domTree && (domTree.children.length > 0 || domTree.textPreview) ? (
                <DomTreeNode
                  node={domTree}
                  depth={0}
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  collapsedIds={collapsedIds}
                  onSelect={(id) => setSelectedId(id)}
                  onHover={(id) => setHoveredId(id)}
                  onToggleCollapse={toggleCollapse}
                />
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-1">
                  <span className="text-slate-400 font-semibold">No DOM elements parsed yet</span>
                  <span className="text-[11px] text-slate-500">
                    Add HTML tags such as &lt;div&gt; or &lt;section&gt; to inspect the live tree.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* CSS Box Model Inspector */}
          <div className="flex flex-col min-h-0 overflow-hidden bg-[#0F1624]/60">
            <div className="shrink-0 px-3 py-1.5 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-cyan-300 font-semibold">
                <Box className="w-3.5 h-3.5" />
                CSS Box Model Inspector
              </span>
              <span className="text-cyan-200 truncate max-w-[160px]">{metrics.selectorLabel}</span>
            </div>

            <div className="flex-1 overflow-auto p-1.5 flex flex-col items-center">
              <div className="w-full max-w-[330px] my-auto flex flex-col items-center gap-1">
                {/* Nested Visual Box Model Diagram */}
                <div className="w-full rounded-lg border border-dashed border-amber-500/70 bg-amber-500/10 p-1 font-mono text-[10px] leading-tight">
                  <div className="flex items-center justify-between text-amber-300 mb-0.5">
                    <span className="uppercase tracking-wider font-bold">margin</span>
                    <span>{metrics.margin.top}</span>
                    <span className="opacity-0">m</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-amber-300 w-5 text-center">{metrics.margin.left}</span>

                    {/* Border Box (Yellow) */}
                    <div className="flex-1 rounded border border-yellow-400/75 bg-yellow-500/10 p-1">
                      <div className="flex items-center justify-between text-yellow-300 mb-0.5">
                        <span className="uppercase tracking-wider font-bold">border</span>
                        <span>{metrics.border.top}</span>
                        <span className="opacity-0">b</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-yellow-300 w-5 text-center">{metrics.border.left}</span>

                        {/* Padding Box (Green) */}
                        <div className="flex-1 rounded border border-emerald-500/75 bg-emerald-500/10 p-1">
                          <div className="flex items-center justify-between text-emerald-300 mb-0.5">
                            <span className="uppercase tracking-wider font-bold">padding</span>
                            <span>{metrics.padding.top}</span>
                            <span className="opacity-0">p</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-emerald-300 w-5 text-center">{metrics.padding.left}</span>

                            {/* Content Box (Cyan) */}
                            <div className="flex-1 rounded border border-cyan-400 bg-cyan-500/20 py-1 px-1.5 text-center">
                              <div className="text-cyan-200 font-bold text-[11px]">
                                {metrics.width} × {metrics.height}
                              </div>
                              <div className="text-[9px] text-cyan-300/80 uppercase">content</div>
                            </div>

                            <span className="text-emerald-300 w-5 text-center">{metrics.padding.right}</span>
                          </div>
                          <div className="text-center text-emerald-300 mt-0.5">{metrics.padding.bottom}</div>
                        </div>

                        <span className="text-yellow-300 w-5 text-center">{metrics.border.right}</span>
                      </div>
                      <div className="text-center text-yellow-300 mt-0.5">{metrics.border.bottom}</div>
                    </div>

                    <span className="text-amber-300 w-5 text-center">{metrics.margin.right}</span>
                  </div>
                  <div className="text-center text-amber-300 mt-0.5">{metrics.margin.bottom}</div>
                </div>

                {/* Computed Layout Badges */}
                <div className="flex flex-wrap items-center justify-center gap-1 font-mono text-[9.5px]">
                  <span className="px-1.5 py-0.5 rounded bg-[#0B0F19] border border-[#1E293B] text-slate-300 whitespace-nowrap">
                    display: <span className="text-cyan-300">{metrics.display}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#0B0F19] border border-[#1E293B] text-slate-300 whitespace-nowrap">
                    position: <span className="text-emerald-300">{metrics.position}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#0B0F19] border border-[#1E293B] text-slate-300 whitespace-nowrap">
                    box-sizing: <span className="text-amber-300">{metrics.boxSizing}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

interface DomTreeNodeProps {
  node: DomNodeSnapshot;
  depth: number;
  selectedId: string;
  hoveredId: string | null;
  collapsedIds: Set<string>;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onToggleCollapse: (id: string) => void;
}

const DomTreeNode: React.FC<DomTreeNodeProps> = ({
  node,
  depth,
  selectedId,
  hoveredId,
  collapsedIds,
  onSelect,
  onHover,
  onToggleCollapse,
}) => {
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsedIds.has(node.xrayId);
  const isSelected = selectedId === node.xrayId;
  const isHovered = hoveredId === node.xrayId;

  return (
    <div>
      <div
        onClick={() => onSelect(node.xrayId)}
        onMouseEnter={() => onHover(node.xrayId)}
        onMouseLeave={() => onHover(null)}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        className={`flex items-center gap-1.5 py-1 pr-2 rounded cursor-pointer transition-colors ${
          isSelected
            ? 'bg-cyan-500/20 border-l-2 border-cyan-400 text-slate-100'
            : isHovered
              ? 'bg-slate-800/70 text-slate-100'
              : 'text-slate-300 hover:bg-slate-800/40'
        }`}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(node.xrayId);
            }}
            className="p-0.5 rounded hover:bg-slate-700/70 text-slate-400"
            aria-label={isCollapsed ? 'Expand DOM node' : 'Collapse DOM node'}
          >
            {isCollapsed ? (
              <ChevronRight className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        ) : (
          <span className="w-4 inline-block" />
        )}

        <span className="text-sky-400">&lt;{node.tagName}</span>
        {node.idAttr && <span className="text-amber-300">#{node.idAttr}</span>}
        {node.classList.length > 0 && (
          <span className="text-emerald-400">.{node.classList.slice(0, 2).join('.')}</span>
        )}
        <span className="text-sky-400">&gt;</span>
        {node.textPreview && (
          <span className="text-slate-500 truncate ml-1 text-[11px]">
            &quot;{node.textPreview}&quot;
          </span>
        )}
      </div>

      {hasChildren && !isCollapsed && (
        <div>
          {node.children.map((child) => (
            <DomTreeNode
              key={child.xrayId}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              hoveredId={hoveredId}
              collapsedIds={collapsedIds}
              onSelect={onSelect}
              onHover={onHover}
              onToggleCollapse={onToggleCollapse}
            />
          ))}
        </div>
      )}
    </div>
  );
};
