import React from 'react';
import {
  Cpu,
  Download,
  RotateCcw,
  ScanLine,
  ChevronDown,
  AlertTriangle,
  CheckCircle2,
  OctagonAlert,
  Sparkles,
} from 'lucide-react';
import { LanguageId, PresetSnippet, VisualizerFrame } from '../engine/types';
import { LANGUAGES } from '../engine';

interface TopNavProps {
  language: LanguageId;
  onSelectLanguage: (lang: LanguageId) => void;
  presets: PresetSnippet[];
  selectedPresetId: string;
  onSelectPreset: (id: string) => void;
  onReset: () => void;
  onExportSnapshot: () => void;
  currentFrame: VisualizerFrame;
  totalFrames: number;
  exportSuccess: boolean;
}

export const TopNav: React.FC<TopNavProps> = ({
  language,
  onSelectLanguage,
  presets,
  selectedPresetId,
  onSelectPreset,
  onReset,
  onExportSnapshot,
  currentFrame,
  totalFrames,
  exportSuccess,
}) => {
  const hasFatal = currentFrame.halted;
  const hasLeaks = currentFrame.heapBlocks.some((b) => b.status === 'LEAKED');
  const hasDangling = currentFrame.arrows.some((a) => a.kind === 'dangling');
  const isDomMode = language === 'htmlcss';

  return (
    <header className="shrink-0 border-b border-[#1E293B] bg-[#0F1624]/95 backdrop-blur-md px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-3 z-30">
      {/* Left: Brand Logo + Language Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <div className="flex items-center gap-2.5">
          <div className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-400/40 shadow-[0_0_15px_rgba(56,189,248,0.18)]">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <ScanLine className="w-3.5 h-3.5 text-emerald-400 absolute -bottom-1 -right-1 bg-[#0B0F19] rounded-sm p-[1px]" />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-100 font-mono">
                CodeRay <span className="text-cyan-400">X-Ray</span>
              </h1>
            </div>
            <p className="text-[11px] text-slate-400 hidden xl:block">
              Universal Execution, Memory &amp; DOM Sandbox
            </p>
          </div>
        </div>

        {/* Language Switcher Tabs */}
        <nav
          aria-label="Language Mode Selector"
          className="flex items-center p-1 rounded-lg bg-[#0B0F19] border border-[#1E293B] gap-0.5"
        >
          {LANGUAGES.map((lang) => {
            const active = lang.id === language;
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => onSelectLanguage(lang.id)}
                className={`px-2.5 py-1 rounded-md font-mono text-xs font-medium transition-all ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50 shadow-[0_0_10px_rgba(56,189,248,0.18)]'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <span className="hidden md:inline">{lang.label}</span>
                <span className="md:hidden">{lang.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Center: Preset Selector & Status Pill */}
      <div className="flex items-center gap-2.5 flex-1 justify-end sm:justify-center min-w-[200px]">
        <div className="relative flex-1 max-w-xs">
          <select
            aria-label="Select Preset Example"
            value={selectedPresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="w-full appearance-none bg-[#0B0F19] hover:bg-[#111827] text-slate-100 text-xs font-medium pl-3 pr-8 py-1.5 rounded-lg border border-[#1E293B] focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/40 transition-colors cursor-pointer"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#0F1624] text-slate-100">
                {p.title}
              </option>
            ))}
            {selectedPresetId === 'custom' && (
              <option value="custom" className="bg-[#0F1624] text-cyan-300">
                Custom Sandbox Code
              </option>
            )}
          </select>
          <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
        </div>

        {/* Status Pill */}
        {isDomMode ? (
          <div className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 font-mono text-xs text-emerald-300">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Live Auto-Render</span>
          </div>
        ) : (
          <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0F19] border border-[#1E293B] font-mono text-xs">
            <span className="text-slate-400">
              Step{' '}
              <span className="text-cyan-300 font-semibold">{currentFrame.stepIndex + 1}</span>/
              {Math.max(1, totalFrames)}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-300">
              Line <span className="text-slate-100 font-semibold">{currentFrame.line}</span>
            </span>
            <span className="text-slate-600">·</span>
            {hasFatal ? (
              <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                <OctagonAlert className="w-3.5 h-3.5" />
                FAULT
              </span>
            ) : hasLeaks || hasDangling ? (
              <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" />
                {hasLeaks ? 'LEAK' : 'DANGLING'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                OK
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onReset}
          title="Reset execution"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#111827] hover:bg-slate-800 text-slate-200 border border-[#1E293B] hover:border-slate-600 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden sm:inline">Reset</span>
        </button>

        <button
          type="button"
          onClick={onExportSnapshot}
          title="Export current execution snapshot as JSON"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 hover:border-cyan-400/60 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {exportSuccess ? 'Exported!' : 'Export Snapshot'}
          </span>
        </button>
      </div>
    </header>
  );
};
