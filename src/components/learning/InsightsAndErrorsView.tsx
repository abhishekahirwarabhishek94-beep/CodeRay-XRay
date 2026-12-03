import React from 'react';
import { FileText, Gauge, ShieldAlert, Sparkles } from 'lucide-react';
import { ExplanationLanguage, LanguageId, VisualizerFrame } from '../../engine/types';
import {
  analyzeCodeSummary,
  analyzeComplexity,
  generateQualityTips,
} from '../../engine/analysis/codeInsights';
import { explainDiagnostics } from '../../engine/analysis/errorExplainer';

interface InsightsAndErrorsViewProps {
  code: string;
  language: LanguageId;
  frames: VisualizerFrame[];
  currentFrame: VisualizerFrame;
  explanationLang: ExplanationLanguage;
}

export const InsightsAndErrorsView: React.FC<InsightsAndErrorsViewProps> = ({
  code,
  language,
  frames,
  currentFrame,
  explanationLang,
}) => {
  const summary = analyzeCodeSummary(code, language, frames);
  const complexity = analyzeComplexity(code, language);
  const tips = generateQualityTips(code, language);
  const errorExplanations = explainDiagnostics(currentFrame.diagnostics, code, language);
  const isHi = explanationLang === 'hi';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 h-full min-h-0 overflow-auto pr-1">
      {/* Left Column: Code Summary + Error Explainer */}
      <div className="space-y-3">
        {/* Code Summary */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
              <FileText className="w-4 h-4" />
              {isHi ? 'कोड सारांश (Code Summary)' : 'Code Summary'}
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
              Static + Trace
            </span>
          </div>

          <p className="text-xs text-slate-200 leading-relaxed">
            {summary.purpose[explanationLang]}
          </p>

          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
            <div className="rounded border border-[#1E293B] bg-[#0F1624] p-2">
              <div className="text-slate-400 text-[10px] uppercase">Functions / Blocks</div>
              <div className="text-cyan-300 mt-0.5">{summary.mainFunctions.join(', ')}</div>
            </div>
            <div className="rounded border border-[#1E293B] bg-[#0F1624] p-2">
              <div className="text-slate-400 text-[10px] uppercase">Inputs</div>
              <div className="text-slate-200 mt-0.5">{summary.inputs.join(', ')}</div>
            </div>
          </div>

          <div className="rounded border border-[#1E293B] bg-[#0F1624] p-2 text-[11px]">
            <div className="font-mono text-slate-400 text-[10px] uppercase mb-1">
              {isHi ? 'मुख्य तर्क (Key Logic)' : 'Important Logic'}
            </div>
            <ul className="space-y-1 text-slate-300 list-disc list-inside">
              {summary.importantLogic.map((item, i) => (
                <li key={i}>{item[explanationLang]}</li>
              ))}
            </ul>
          </div>

          <div className="rounded border border-[#1E293B] bg-[#0F1624] p-2 text-[11px] font-mono">
            <div className="text-slate-400 text-[10px] uppercase mb-1">Expected Outputs</div>
            <div className="text-emerald-300 whitespace-pre-wrap">{summary.outputs.join('\n')}</div>
          </div>
        </div>

        {/* Error Explainer */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-red-300">
              <ShieldAlert className="w-4 h-4" />
              {isHi ? 'त्रुटि व्याख्याकार (Error Explainer)' : 'Error Explainer'}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {errorExplanations.length} issue{errorExplanations.length === 1 ? '' : 's'}
            </span>
          </div>

          {errorExplanations.length === 0 ? (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/15 p-3 text-xs text-emerald-200">
              {isHi
                ? 'इस चरण तक कोई सिंटैक्स, रनटाइम या मेमोरी त्रुटि नहीं मिली।'
                : 'No syntax, runtime, or memory errors detected up to this execution step.'}
            </div>
          ) : (
            <div className="space-y-2">
              {errorExplanations.map((err) => (
                <div
                  key={err.diagnosticId}
                  className="rounded-lg border border-red-500/40 bg-red-950/20 p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-bold text-red-300">{err.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-200 text-[10px] uppercase">
                      {err.category} · L{err.line}
                    </span>
                  </div>
                  <p className="text-slate-200">
                    <strong className="text-red-300">What:</strong> {err.whatWentWrong[explanationLang]}
                  </p>
                  <p className="text-slate-400 font-mono text-[11px]">
                    <strong>Where:</strong> {err.whereOccurred}
                  </p>
                  <p className="text-slate-300">
                    <strong className="text-amber-300">Why:</strong> {err.whyHappened[explanationLang]}
                  </p>
                  <p className="text-emerald-200">
                    <strong className="text-emerald-300">How to fix:</strong> {err.howToFix[explanationLang]}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Complexity Analyzer + Code Quality Tips */}
      <div className="space-y-3">
        {/* Complexity Analyzer */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-purple-300">
              <Gauge className="w-4 h-4" />
              {isHi ? 'जटिलता विश्लेषण (Complexity Analyzer)' : 'Complexity Analyzer (Big-O)'}
            </span>
            <span
              className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                complexity.confidence === 'exact-bounded'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
              }`}
            >
              {complexity.confidence === 'exact-bounded' ? 'Static Bounded' : 'Approximate Estimate'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 font-mono">
            <div className="rounded-lg border border-cyan-500/30 bg-[#0F1624] p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">Time Complexity</div>
              <div className="text-base font-bold text-cyan-300 mt-0.5">
                {complexity.timeComplexity}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-[#0F1624] p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">Space Complexity</div>
              <div className="text-base font-bold text-emerald-300 mt-0.5">
                {complexity.spaceComplexity}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 font-mono text-[11px] text-slate-300">
            <span className="px-2 py-0.5 rounded bg-[#0F1624] border border-[#1E293B]">
              Loops: {complexity.loopCount}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#0F1624] border border-[#1E293B]">
              Max Nesting: {complexity.maxLoopDepth}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#0F1624] border border-[#1E293B]">
              Recursion: {complexity.hasRecursion ? 'Yes' : 'No'}
            </span>
          </div>

          <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
            {complexity.reasoning.map((r, i) => (
              <li key={i}>{r[explanationLang]}</li>
            ))}
          </ul>

          <div className="rounded border border-amber-500/25 bg-amber-950/15 px-2.5 py-1.5 text-[11px] text-amber-200">
            {complexity.disclaimer[explanationLang]}
          </div>
        </div>

        {/* Code Quality Tips */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
              <Sparkles className="w-4 h-4" />
              {isHi ? 'कोड गुणवत्ता सुझाव (Quality Tips)' : 'Code Quality Tips (Read-Only)'}
            </span>
          </div>

          <div className="space-y-2">
            {tips.map((tip) => (
              <div
                key={tip.id}
                className="rounded-lg border border-[#1E293B] bg-[#0F1624] p-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between font-mono">
                  <span className="font-semibold text-slate-100">{tip.title}</span>
                  <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                    {tip.category}
                  </span>
                </div>
                <p className="text-slate-300">{tip.suggestion[explanationLang]}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
