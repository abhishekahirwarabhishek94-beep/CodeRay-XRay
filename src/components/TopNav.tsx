import React, { useEffect, useRef, useState } from 'react';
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
  Settings,
  BookOpen,
  X,
  ShieldCheck,
  Bot,
} from 'lucide-react';
import {
  ExplanationLanguage,
  LanguageId,
  PresetSnippet,
  VisualizerFrame,
} from '../engine/types';
import { getLanguageConfig, LANGUAGES } from '../engine';
import { AboutSection } from './AboutSection';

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
  explanationLang: ExplanationLanguage;
  onChangeExplanationLang: (lang: ExplanationLanguage) => void;
  showLearningPanel: boolean;
  onToggleLearningPanel: () => void;
  learningDock: 'right' | 'bottom';
  onChangeLearningDock: (dock: 'right' | 'bottom') => void;
  aiAssistEnabled: boolean;
  onChangeAiAssistEnabled: (enabled: boolean) => void;
  aiConsentAccepted?: boolean;
  onAcceptAiConsent?: () => void;
  onRevokeAiConsent?: () => void;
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
  explanationLang,
  onChangeExplanationLang,
  showLearningPanel,
  onToggleLearningPanel,
  learningDock,
  onChangeLearningDock,
  aiAssistEnabled,
  onChangeAiAssistEnabled,
  aiConsentAccepted = false,
  onAcceptAiConsent,
  onRevokeAiConsent,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setSettingsOpen(false);
      }
    };
    const onOutsidePointer = (e: MouseEvent | PointerEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        settingsPopoverRef.current?.contains(target) ||
        settingsButtonRef.current?.contains(target)
      ) {
        return;
      }
      setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onOutsidePointer);
    document.addEventListener('mousedown', onOutsidePointer);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onOutsidePointer);
      document.removeEventListener('mousedown', onOutsidePointer);
    };
  }, [settingsOpen]);

  const langCfg = getLanguageConfig(language);
  const hasFatal = currentFrame.halted;
  const hasLeaks = currentFrame.heapBlocks.some((b) => b.status === 'LEAKED');
  const hasDangling = currentFrame.arrows.some((a) => a.kind === 'dangling');
  const isDomMode = language === 'htmlcss';

  return (
    <header className="relative shrink-0 border-b border-[#1E293B] bg-[#0F1624]/95 backdrop-blur-md px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 z-30">
      {/* Left: Brand Logo + Language Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0 max-w-full">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-400/40 shadow-[0_0_15px_rgba(56,189,248,0.18)]">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <ScanLine className="w-3.5 h-3.5 text-emerald-400 absolute -bottom-1 -right-1 bg-[#0B0F19] rounded-sm p-[1px]" />
          </div>
          <div className="flex flex-col">
            <h1 className="text-base font-bold tracking-tight text-slate-100 font-mono leading-tight whitespace-nowrap">
              CodeRay <span className="text-cyan-400">XRay</span>
            </h1>
            <p className="text-[11px] text-slate-400 hidden 2xl:block leading-tight whitespace-nowrap">
              Universal Execution, Memory &amp; DOM Sandbox
            </p>
          </div>
        </div>

        {/* Language Switcher Tabs */}
        <nav
          aria-label="Language Mode Selector"
          className="flex items-center p-1 rounded-lg bg-[#0B0F19] border border-[#1E293B] gap-0.5 max-w-full overflow-x-auto"
        >
          {LANGUAGES.map((lang) => {
            const active = lang.id === language;
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => onSelectLanguage(lang.id)}
                className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md font-mono text-xs font-medium transition-all ${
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
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[180px] justify-start xl:justify-center">
        <div className="relative w-full min-w-[165px] max-w-[270px] flex-1">
          <select
            aria-label="Select Preset Example"
            value={selectedPresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="select-reset w-full bg-[#0B0F19] hover:bg-[#111827] text-slate-100 text-xs font-medium pl-3 pr-8 py-1.5 rounded-lg border border-[#1E293B] focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/40 transition-colors cursor-pointer truncate"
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
          <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
        </div>

        {/* Runtime Mode Honesty Badge */}
        <span
          title={
            langCfg.runtimeKind === 'live-sandboxed-dom'
              ? 'Live Browser Sandboxed DOM: real HTML/CSS rendered inside an isolated iframe'
              : 'Deterministic Subset Interpreter: 100% client-side simulated trace'
          }
          className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-[11px] border whitespace-nowrap shrink-0 ${
            langCfg.runtimeKind === 'live-sandboxed-dom'
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-300'
              : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">{langCfg.runtimeBadge}</span>
          <span className="2xl:hidden">
            {langCfg.runtimeKind === 'live-sandboxed-dom' ? 'Sandboxed DOM' : 'Simulated Tracer'}
          </span>
        </span>

        {/* Step / Live Status Pill */}
        {isDomMode ? (
          <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 font-mono text-xs text-emerald-300 whitespace-nowrap shrink-0">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Live Auto-Render</span>
          </div>
        ) : (
          <div className="hidden lg:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0F19] border border-[#1E293B] font-mono text-xs whitespace-nowrap shrink-0">
            <span className="text-slate-400">
              Step <span className="text-cyan-300 font-semibold">{currentFrame.stepIndex + 1}</span>/
              {Math.max(1, totalFrames)}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-300">
              L<span className="text-slate-100 font-semibold">{currentFrame.line}</span>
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
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleLearningPanel}
          title="Toggle Learn & Understand Toolkit"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
            showLearningPanel
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
              : 'bg-[#111827] hover:bg-slate-800 text-slate-200 border-[#1E293B]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Learn &amp; Understand</span>
        </button>

        <button
          type="button"
          onClick={onReset}
          title="Reset execution"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#111827] hover:bg-slate-800 text-slate-200 border border-[#1E293B] hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="hidden xl:inline">Reset</span>
        </button>

        <button
          type="button"
          onClick={onExportSnapshot}
          title="Export current execution snapshot as JSON"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 hover:border-cyan-400/60 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xl:inline">{exportSuccess ? 'Exported!' : 'Export'}</span>
        </button>

        <button
          ref={settingsButtonRef}
          type="button"
          onClick={() => setSettingsOpen((prev) => !prev)}
          title="Settings & Runtime Info"
          aria-label="Open Settings"
          aria-expanded={settingsOpen}
          className={`inline-flex items-center justify-center p-1.5 rounded-lg text-xs border transition-colors shrink-0 ${
            settingsOpen
              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
              : 'bg-[#111827] hover:bg-slate-800 text-slate-300 border-[#1E293B]'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Settings Popover */}
      {settingsOpen && (
        <div
          ref={settingsPopoverRef}
          role="dialog"
          aria-label="Sandbox Settings"
          className="absolute right-2 sm:right-4 top-full mt-2 w-[min(25rem,calc(100vw-1rem))] rounded-xl border border-[#1E293B] bg-[#0F1624] shadow-2xl p-4 z-50 space-y-3.5 max-h-[min(38rem,calc(100vh-9.5rem))] overflow-y-auto"
        >
          <div className="flex items-center justify-between border-b border-[#1E293B] pb-2">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-cyan-300">
              Sandbox Settings
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="text-slate-400 hover:text-slate-200 p-0.5 rounded"
              aria-label="Close Settings"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Explanation Language */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Explanation Language
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed={explanationLang === 'en'}
                onClick={() => onChangeExplanationLang('en')}
                className={`py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  explanationLang === 'en'
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                    : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border-[#1E293B]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                aria-pressed={explanationLang === 'hi'}
                onClick={() => onChangeExplanationLang('hi')}
                className={`py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  explanationLang === 'hi'
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                    : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border-[#1E293B]'
                }`}
              >
                हिन्दी (Hindi)
              </button>
            </div>
          </div>

          {/* Learning Panel Dock */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Learning Panel Position
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed={learningDock === 'bottom'}
                onClick={() => onChangeLearningDock('bottom')}
                className={`py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  learningDock === 'bottom'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                    : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border-[#1E293B]'
                }`}
              >
                Bottom Drawer
              </button>
              <button
                type="button"
                aria-pressed={learningDock === 'right'}
                onClick={() => onChangeLearningDock('right')}
                className={`py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  learningDock === 'right'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                    : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border-[#1E293B]'
                }`}
              >
                Right Dock
              </button>
            </div>
          </div>

          {/* Optional Gemini AI Assistance (Opt-In + Consent, Zero Frontend Keys) */}
          <div className="space-y-2 rounded-lg border border-[#1E293B] bg-[#0B0F19] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Bot className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
                  Optional AI Assistance
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={aiAssistEnabled}
                onClick={() => {
                  if (!aiAssistEnabled && !aiConsentAccepted && onAcceptAiConsent) {
                    onAcceptAiConsent();
                  } else {
                    onChangeAiAssistEnabled(!aiAssistEnabled);
                  }
                }}
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold border transition-colors ${
                  aiAssistEnabled && aiConsentAccepted
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {aiAssistEnabled && aiConsentAccepted
                  ? 'Gemini Ready'
                  : aiAssistEnabled
                    ? 'Needs Consent'
                    : 'Offline Only'}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Disabled by default with zero frontend API keys. When enabled and consented, on-demand AI requests send your snippet to Google Gemini Free Tier (Google may use free-tier prompts for product improvement/human review—do not send PII or secrets). Local deterministic analysis always works offline.
            </p>
            {aiConsentAccepted && (
              <div className="flex items-center justify-between pt-0.5 text-[10px] font-mono">
                <span className="text-emerald-300">Consent recorded</span>
                {onRevokeAiConsent && (
                  <button
                    type="button"
                    onClick={onRevokeAiConsent}
                    className="text-amber-300 hover:text-amber-200 underline"
                  >
                    Revoke Consent
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Runtime & Engine Transparency */}
          <div className="rounded-lg border border-[#1E293B] bg-[#0B0F19] p-2.5 space-y-2 text-[11px]">
            <div className="font-mono font-semibold text-slate-200 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Runtime &amp; Engine Transparency
            </div>
            <div className="space-y-1.5">
              <div className="rounded border border-cyan-500/25 bg-cyan-500/5 px-2 py-1.5">
                <span className="inline-block font-mono text-[10px] font-bold text-cyan-300 uppercase">
                  Deterministic Subset Interpreter
                </span>
                <p className="text-slate-400 leading-snug mt-0.5">
                  Simulated 100% client-side tracer for C/C++, Python, Java &amp; JS (no backend compiler or OS execution).
                </p>
              </div>
              <div className="rounded border border-emerald-500/25 bg-emerald-500/5 px-2 py-1.5">
                <span className="inline-block font-mono text-[10px] font-bold text-emerald-300 uppercase">
                  Static Analysis
                </span>
                <p className="text-slate-400 leading-snug mt-0.5">
                  Code Summary, Big-O estimation, Flowchart, Quiz &amp; Diagnostics derived deterministically from AST and trace frames.
                </p>
              </div>
              <div className="rounded border border-amber-500/25 bg-amber-500/5 px-2 py-1.5">
                <span className="inline-block font-mono text-[10px] font-bold text-amber-300 uppercase">
                  Live Browser Sandboxed DOM
                </span>
                <p className="text-slate-400 leading-snug mt-0.5">
                  Real HTML/CSS rendering inside an isolated <code className="text-amber-200">sandbox=&quot;allow-scripts&quot;</code> iframe (no <code className="text-amber-200">allow-same-origin</code>).
                </p>
              </div>
            </div>
          </div>

          <AboutSection />
        </div>
      )}
    </header>
  );
};
