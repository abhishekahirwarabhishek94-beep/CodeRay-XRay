import React, { useMemo, useState } from 'react';
import { FileText, Gauge, ShieldAlert, Sparkles, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ExplanationLanguage, LanguageId, VisualizerFrame } from '../../engine/types';
import {
  analyzeCodeSummary,
  analyzeComplexity,
  generateQualityTips,
} from '../../engine/analysis/codeInsights';
import { explainDiagnostics } from '../../engine/analysis/errorExplainer';
import { InsightsErrorsAiResult, SummaryBigOAiResult } from '../../services/geminiAnalysis';
import { useGeminiFeature } from '../../services/useGeminiFeature';
import { GeminiTutorBox } from './GeminiTutorBox';

interface InsightsAndErrorsViewProps {
  code: string;
  language: LanguageId;
  frames: VisualizerFrame[];
  currentFrame: VisualizerFrame;
  explanationLang: ExplanationLanguage;
  aiAssistEnabled?: boolean;
  aiConsentAccepted?: boolean;
  onAcceptAiConsent?: () => void;
}

type InsightsSubTab = 'all' | 'summary' | 'errors' | 'complexity' | 'tips';

function areInsightsPropsEqual(
  prev: InsightsAndErrorsViewProps,
  next: InsightsAndErrorsViewProps
): boolean {
  if (
    prev.code !== next.code ||
    prev.language !== next.language ||
    prev.frames !== next.frames ||
    prev.explanationLang !== next.explanationLang ||
    prev.aiAssistEnabled !== next.aiAssistEnabled ||
    prev.aiConsentAccepted !== next.aiConsentAccepted
  ) {
    return false;
  }
  const prevDiags = prev.currentFrame.diagnostics;
  const nextDiags = next.currentFrame.diagnostics;
  if (prevDiags === nextDiags) return true;
  return prevDiags.length === 0 && nextDiags.length === 0;
}

export const InsightsAndErrorsView: React.FC<InsightsAndErrorsViewProps> = React.memo(({
  code,
  language,
  frames,
  currentFrame,
  explanationLang,
  aiAssistEnabled = false,
  aiConsentAccepted = false,
  onAcceptAiConsent,
}) => {
  const [subTab, setSubTab] = useState<InsightsSubTab>('all');
  const hasParseError = useMemo(
    () => currentFrame.diagnostics.some((d) => d.code === 'SYNTAX_ERROR'),
    [currentFrame.diagnostics]
  );
  const summary = useMemo(() => analyzeCodeSummary(code, language, frames), [code, language, frames]);
  const complexity = useMemo(
    () => analyzeComplexity(code, language, hasParseError),
    [code, language, hasParseError]
  );
  const tips = useMemo(() => generateQualityTips(code, language, frames), [code, language, frames]);
  const errorExplanations = useMemo(
    () => explainDiagnostics(currentFrame.diagnostics, code, language),
    [currentFrame.diagnostics, code, language]
  );
  const isHi = explanationLang === 'hi';

  const definiteTips = useMemo(() => tips.filter((t) => t.kind === 'definite-issue'), [tips]);
  const optionalTips = useMemo(() => tips.filter((t) => t.kind === 'optional-improvement'), [tips]);

  const geminiSummaryBigO = useGeminiFeature<SummaryBigOAiResult>({
    mode: 'summary-bigo',
    language,
    explanationLang,
    consentAccepted: aiAssistEnabled && aiConsentAccepted,
    code,
    staticTimeComplexityHint: complexity.timeComplexity,
  });

  const boundedDiagnostics = useMemo(
    () =>
      currentFrame.diagnostics.slice(0, 8).map((d) => ({
        code: d.code,
        severity: d.severity,
        line: d.line,
        message: d.message,
      })),
    [currentFrame.diagnostics]
  );

  const geminiInsightsErrors = useGeminiFeature<InsightsErrorsAiResult>({
    mode: 'insights-errors',
    language,
    explanationLang,
    consentAccepted: aiAssistEnabled && aiConsentAccepted,
    code,
    diagnostics: boundedDiagnostics,
    haltedReasonHint: currentFrame.halted ? currentFrame.explanation : undefined,
  });

  const showSummary = subTab === 'all' || subTab === 'summary';
  const showErrors = subTab === 'all' || subTab === 'errors';
  const showComplexity = subTab === 'all' || subTab === 'complexity';
  const showTips = subTab === 'all' || subTab === 'tips';

  const confidenceBadge =
    complexity.confidence === 'exact'
      ? { label: 'Exact', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' }
      : complexity.confidence === 'approximate'
        ? { label: 'Approximate', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' }
        : { label: 'Unknown', cls: 'bg-red-500/15 text-red-300 border-red-500/40' };

  return (
    <div className="flex flex-col gap-2.5 h-full min-h-0">
      {/* Sub-tabs */}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: isHi ? 'सभी (All)' : 'All Overview' },
            { id: 'summary', label: isHi ? 'सारांश (Summary)' : 'Code Summary' },
            { id: 'errors', label: `${isHi ? 'त्रुटियाँ' : 'Errors'} (${errorExplanations.length})` },
            { id: 'complexity', label: `Big-O (${complexity.confidence})` },
            { id: 'tips', label: `${isHi ? 'सुझाव' : 'Quality Tips'} (${tips.length})` },
          ] as { id: InsightsSubTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors ${
              subTab === t.id
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border-[#1E293B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        className={`flex-1 min-h-0 overflow-auto pr-1 grid gap-3 ${
          subTab === 'all' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {/* Left Column: Code Summary + Error Explainer */}
        {(showSummary || showErrors) && (
          <div className="space-y-3">
            {showSummary && (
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

                <div className="rounded border border-[#1E293B] bg-[#0F1624] p-2 text-[11px]">
                  <div className="font-mono text-slate-400 text-[10px] uppercase mb-1">
                    {isHi ? 'पहचाने गए कॉन्सेप्ट' : 'Concepts Used'}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {summary.conceptsUsed.length > 0 ? (
                      summary.conceptsUsed.map((c) => (
                        <span
                          key={c}
                          className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 font-mono text-[10px]"
                        >
                          {c}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500">Basic statements</span>
                    )}
                  </div>
                </div>

                <div className="rounded border border-[#1E293B] bg-[#0F1624] p-2 text-[11px] font-mono">
                  <div className="text-slate-400 text-[10px] uppercase mb-1">Outputs</div>
                  <div className="text-emerald-300 whitespace-pre-wrap">{summary.outputs.join('\n')}</div>
                </div>
              </div>
            )}

            {showErrors && (
              <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-red-300">
                    <ShieldAlert className="w-4 h-4" />
                    {isHi ? 'त्रुटि व्याख्याकार (Error Explainer)' : 'Error Explainer'}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {errorExplanations.length} detected · read-only
                  </span>
                </div>

                {errorExplanations.length === 0 ? (
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/15 p-3 text-xs text-emerald-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {isHi
                        ? 'इस चरण तक कोई सिंटैक्स, रनटाइम, लॉजिकल या असमर्थित त्रुटि नहीं मिली।'
                        : 'No syntax, runtime, logical, or unsupported construct issues detected up to this step.'}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {errorExplanations.map((err) => {
                      const isUnsupported = err.category === 'unsupported';
                      return (
                        <div
                          key={err.diagnosticId}
                          className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                            isUnsupported
                              ? 'border-amber-500/50 bg-amber-950/20'
                              : 'border-red-500/40 bg-red-950/20'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono">
                            <span className={`font-bold ${isUnsupported ? 'text-amber-300' : 'text-red-300'}`}>
                              {err.title}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] uppercase ${
                                isUnsupported
                                  ? 'bg-amber-500/20 text-amber-200'
                                  : 'bg-red-500/20 text-red-200'
                              }`}
                            >
                              {err.category} · L{err.line}
                            </span>
                          </div>
                          <p className="text-slate-200">
                            <strong className={isUnsupported ? 'text-amber-300' : 'text-red-300'}>What:</strong>{' '}
                            {err.whatWentWrong[explanationLang]}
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
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Right Column: Complexity Analyzer + Code Quality Tips */}
        {(showComplexity || showTips) && (
          <div className="space-y-3">
            {showComplexity && (
              <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-purple-300">
                    <Gauge className="w-4 h-4" />
                    {isHi ? 'जटिलता विश्लेषण (Complexity Analyzer)' : 'Complexity Analyzer (Big-O)'}
                  </span>
                  <span className={`font-mono text-[10px] px-2 py-0.5 rounded border font-bold ${confidenceBadge.cls}`}>
                    {confidenceBadge.label}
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
            )}

            {(showSummary || showComplexity) && (
              <GeminiTutorBox
                title={isHi ? 'Gemini सारांश और Big-O विश्लेषण' : 'Gemini AI Summary & Big-O'}
                buttonLabel={isHi ? 'Gemini Summary & Big-O' : 'Analyze Summary & Big-O'}
                explanationLang={explanationLang}
                aiAssistEnabled={aiAssistEnabled}
                aiConsentAccepted={aiConsentAccepted}
                onEnableWithConsent={onAcceptAiConsent}
                status={geminiSummaryBigO.status}
                errorMessage={geminiSummaryBigO.errorMessage}
                retryAfterSeconds={geminiSummaryBigO.retryAfterSeconds}
                modelName={geminiSummaryBigO.modelName}
                cached={geminiSummaryBigO.cached}
                onRequest={geminiSummaryBigO.trigger}
                onCancel={geminiSummaryBigO.cancel}
              >
                {geminiSummaryBigO.data && (
                  <div className="rounded-lg border border-indigo-500/25 bg-[#0F1624] p-2.5 text-xs space-y-2 text-slate-200">
                    <p>{geminiSummaryBigO.data.conciseSummary}</p>
                    <div className="grid grid-cols-2 gap-2 font-mono">
                      <div className="rounded border border-cyan-500/30 bg-[#0B0F19] p-2">
                        <div className="text-[10px] text-slate-400 uppercase">AI Time Big-O</div>
                        <div className="text-sm font-bold text-cyan-300">
                          {geminiSummaryBigO.data.timeComplexity}
                        </div>
                      </div>
                      <div className="rounded border border-emerald-500/30 bg-[#0B0F19] p-2">
                        <div className="text-[10px] text-slate-400 uppercase">AI Space Big-O</div>
                        <div className="text-sm font-bold text-emerald-300">
                          {geminiSummaryBigO.data.spaceComplexity}
                        </div>
                      </div>
                    </div>
                    {geminiSummaryBigO.data.complexityReasoning.length > 0 && (
                      <ul className="space-y-1 text-slate-300 list-disc list-inside">
                        {geminiSummaryBigO.data.complexityReasoning.map((r, idx) => (
                          <li key={idx}>{r}</li>
                        ))}
                      </ul>
                    )}
                    <p className="text-amber-200">
                      <strong className="text-amber-300">
                        {isHi ? 'सुधार सुझाव:' : 'Optimization Hint:'}
                      </strong>{' '}
                      {geminiSummaryBigO.data.optimizationHint}
                    </p>
                  </div>
                )}
              </GeminiTutorBox>
            )}

            {showTips && (
              <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
                    <Sparkles className="w-4 h-4" />
                    {isHi ? 'कोड गुणवत्ता सुझाव (Quality Tips)' : 'Code Quality Tips (Read-Only)'}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {definiteTips.length} definite · {optionalTips.length} optional
                  </span>
                </div>

                <div className="space-y-2">
                  {tips.map((tip) => {
                    const isDefinite = tip.kind === 'definite-issue';
                    return (
                      <div
                        key={tip.id}
                        className={`rounded-lg border p-2.5 text-xs space-y-1 ${
                          isDefinite
                            ? 'border-red-500/50 bg-red-950/20'
                            : 'border-[#1E293B] bg-[#0F1624]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-mono">
                          <span className="font-semibold text-slate-100 inline-flex items-center gap-1.5">
                            {isDefinite && <AlertTriangle className="w-3.5 h-3.5 text-red-400" />}
                            {tip.title}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-bold ${
                                isDefinite
                                  ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                  : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                              }`}
                            >
                              {isDefinite
                                ? isHi
                                  ? 'निश्चित समस्या'
                                  : 'Definite Problem'
                                : isHi
                                  ? 'वैकल्पिक सुझाव'
                                  : 'Optional Tip'}
                            </span>
                            <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                              {tip.category}
                            </span>
                          </div>
                        </div>
                        <p className="text-slate-300">{tip.suggestion[explanationLang]}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Local Rule-Based Coaching Summary */}
                <div className="mt-2 rounded-lg border border-[#1E293B] bg-[#0F1624] p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="font-semibold text-sky-300">
                      {isHi
                        ? 'स्थानीय रूल-आधारित सारांश (100% ऑफ़लाइन)'
                        : 'Local Rule-Based Coaching Summary (Always Available Offline)'}
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    {isHi
                      ? `त्वरित सारांश: ${summary.purpose.hi} अनुमानित जटिलता ${complexity.timeComplexity} (${complexity.confidence}) है। ${
                          errorExplanations.length > 0
                            ? `पहले लाइन ${errorExplanations[0].line} की समस्या सुधारें: ${errorExplanations[0].howToFix.hi}`
                            : 'सभी मुख्य चरण सही चल रहे हैं — अलग-अलग इनपुट के साथ ड्राई रन आज़माएँ।'
                        }`
                      : `Takeaway: ${summary.purpose.en} Estimated time complexity is ${complexity.timeComplexity} (${complexity.confidence}). ${
                          errorExplanations.length > 0
                            ? `Focus first on Line ${errorExplanations[0].line}: ${errorExplanations[0].howToFix.en}`
                            : 'Execution completed cleanly — test edge cases with Step / Variable Watch.'
                        }`}
                  </p>
                </div>
              </div>
            )}

            {(showErrors || showTips) && (
              <GeminiTutorBox
                title={isHi ? 'Gemini AI त्रुटि और कोड सुझाव' : 'Gemini AI Insights & Errors'}
                buttonLabel={isHi ? 'Gemini से त्रुटि जाँचें' : 'Diagnose Insights & Errors'}
                explanationLang={explanationLang}
                aiAssistEnabled={aiAssistEnabled}
                aiConsentAccepted={aiConsentAccepted}
                onEnableWithConsent={onAcceptAiConsent}
                status={geminiInsightsErrors.status}
                errorMessage={geminiInsightsErrors.errorMessage}
                retryAfterSeconds={geminiInsightsErrors.retryAfterSeconds}
                modelName={geminiInsightsErrors.modelName}
                cached={geminiInsightsErrors.cached}
                onRequest={geminiInsightsErrors.trigger}
                onCancel={geminiInsightsErrors.cancel}
              >
                {geminiInsightsErrors.data && (
                  <div className="rounded-lg border border-indigo-500/25 bg-[#0F1624] p-2.5 text-xs space-y-2 text-slate-200">
                    <p>{geminiInsightsErrors.data.overallAssessment}</p>
                    {geminiInsightsErrors.data.prioritizedFixes.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-mono text-[10px] uppercase text-red-300 font-semibold">
                          {isHi ? 'प्राथमिक सुधार' : 'Prioritized Fixes'}
                        </div>
                        {geminiInsightsErrors.data.prioritizedFixes.map((fix, idx) => (
                          <div
                            key={`${fix.line}-${idx}`}
                            className="rounded border border-red-500/35 bg-red-950/15 p-2 space-y-1"
                          >
                            <div className="font-mono font-semibold text-red-200 flex items-center justify-between">
                              <span>{fix.title}</span>
                              <span className="text-[10px] text-red-300">L{fix.line}</span>
                            </div>
                            <p className="text-slate-300">{fix.rootCause}</p>
                            <p className="text-emerald-200">
                              <strong className="text-emerald-300">Fix:</strong> {fix.howToFix}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                    {geminiInsightsErrors.data.qualityImprovements.length > 0 && (
                      <div className="space-y-1">
                        <div className="font-mono text-[10px] uppercase text-emerald-300 font-semibold">
                          {isHi ? 'गुणवत्ता सुधार' : 'Quality Improvements'}
                        </div>
                        <ul className="space-y-1 text-slate-300 list-disc list-inside">
                          {geminiInsightsErrors.data.qualityImprovements.map((q, idx) => (
                            <li key={idx}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </GeminiTutorBox>
            )}
          </div>
        )}
      </div>
    </div>
  );
}, areInsightsPropsEqual);
