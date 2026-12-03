import React, { Suspense, lazy, useState } from 'react';
import {
  BookOpen,
  History,
  GitCommitHorizontal,
  Gauge,
  Trophy,
  GitCompare,
  Languages,
  ChevronDown,
  ShieldCheck,
} from 'lucide-react';
import {
  ExplanationLanguage,
  LanguageId,
  VisualizerFrame,
} from '../../engine/types';

const DryRunTimeline = lazy(() =>
  import('./DryRunTimeline').then((m) => ({ default: m.DryRunTimeline }))
);
const LineAndConceptView = lazy(() =>
  import('./LineAndConceptView').then((m) => ({ default: m.LineAndConceptView }))
);
const FlowchartView = lazy(() =>
  import('./FlowchartView').then((m) => ({ default: m.FlowchartView }))
);
const InsightsAndErrorsView = lazy(() =>
  import('./InsightsAndErrorsView').then((m) => ({ default: m.InsightsAndErrorsView }))
);
const PracticeView = lazy(() =>
  import('./PracticeView').then((m) => ({ default: m.PracticeView }))
);
const CompareCodeView = lazy(() =>
  import('./CompareCodeView').then((m) => ({ default: m.CompareCodeView }))
);

type LearningTabId =
  | 'dry-run'
  | 'explain'
  | 'flowchart'
  | 'insights'
  | 'practice'
  | 'compare';

interface LearningPanelProps {
  code: string;
  language: LanguageId;
  frames: VisualizerFrame[];
  currentFrame: VisualizerFrame;
  stepIndex: number;
  onSelectStep: (idx: number) => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onJumpToLine: (line: number) => void;
  onRunAll: () => void;
  explanationLang: ExplanationLanguage;
  onChangeExplanationLang: (lang: ExplanationLanguage) => void;
  onClose: () => void;
}

const TABS: { id: LearningTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'dry-run', label: 'Dry Run & Watch', icon: <History className="w-3.5 h-3.5" /> },
  { id: 'explain', label: 'Explain', icon: <BookOpen className="w-3.5 h-3.5" /> },
  { id: 'flowchart', label: 'Flowchart', icon: <GitCommitHorizontal className="w-3.5 h-3.5" /> },
  { id: 'insights', label: 'Summary & Big-O', icon: <Gauge className="w-3.5 h-3.5" /> },
  { id: 'practice', label: 'Quiz & Predict', icon: <Trophy className="w-3.5 h-3.5" /> },
  { id: 'compare', label: 'Compare & Glossary', icon: <GitCompare className="w-3.5 h-3.5" /> },
];

export const LearningPanel: React.FC<LearningPanelProps> = ({
  code,
  language,
  frames,
  currentFrame,
  stepIndex,
  onSelectStep,
  onStepBackward,
  onStepForward,
  onReset,
  onJumpToLine,
  onRunAll,
  explanationLang,
  onChangeExplanationLang,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LearningTabId>('dry-run');

  return (
    <section
      aria-label="Learn and Understand Toolkit"
      className="flex flex-col h-full bg-[#0F1624] border-t lg:border-t-0 border-[#1E293B] overflow-hidden"
    >
      {/* Header & Tabs */}
      <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Learning Toolkit Tabs"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="font-mono text-xs font-bold text-emerald-300 mr-1.5 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" />
            Learn &amp; Understand
          </span>

          {TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors border ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                    : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border-[#1E293B]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span
            title="Deterministic client-side AST and execution-trace analysis (zero API keys)"
            className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/30"
          >
            <ShieldCheck className="w-3 h-3" />
            Static Analysis
          </span>

          <button
            type="button"
            onClick={() => onChangeExplanationLang(explanationLang === 'en' ? 'hi' : 'en')}
            title="Switch Explanation Language (English / Hindi)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-mono text-[11px] bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{explanationLang === 'en' ? 'EN / हिन्दी' : 'हिन्दी / EN'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse Learn and Understand Panel"
            title="Collapse Learning Panel"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-[#1E293B]"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Collapse</span>
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 p-3 overflow-hidden" role="tabpanel">
        <Suspense
          fallback={
            <div className="h-full flex items-center justify-center font-mono text-xs text-slate-400">
              Loading module...
            </div>
          }
        >
          {activeTab === 'dry-run' && (
            <DryRunTimeline
              frames={frames}
              stepIndex={stepIndex}
              onSelectStep={onSelectStep}
              onStepBackward={onStepBackward}
              onStepForward={onStepForward}
              onReset={onReset}
              explanationLang={explanationLang}
            />
          )}
          {activeTab === 'explain' && (
            <LineAndConceptView
              code={code}
              language={language}
              frames={frames}
              stepIndex={stepIndex}
              currentFrame={currentFrame}
              explanationLang={explanationLang}
              onJumpToLine={onJumpToLine}
            />
          )}
          {activeTab === 'flowchart' && (
            <FlowchartView
              code={code}
              language={language}
              activeLine={currentFrame.line}
              onJumpToLine={onJumpToLine}
            />
          )}
          {activeTab === 'insights' && (
            <InsightsAndErrorsView
              code={code}
              language={language}
              frames={frames}
              currentFrame={currentFrame}
              explanationLang={explanationLang}
            />
          )}
          {activeTab === 'practice' && (
            <PracticeView
              code={code}
              language={language}
              frames={frames}
              explanationLang={explanationLang}
              onRunAll={onRunAll}
            />
          )}
          {activeTab === 'compare' && (
            <CompareCodeView
              editorCode={code}
              language={language}
              explanationLang={explanationLang}
            />
          )}
        </Suspense>
      </div>
    </section>
  );
};
