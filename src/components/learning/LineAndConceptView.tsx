import React, { useEffect, useMemo, useState } from 'react';
import { Lightbulb, Compass, Cpu, CheckCircle2, ArrowRightCircle, AlertTriangle, RotateCcw } from 'lucide-react';
import { ExplanationLanguage, LanguageId, VisualizerFrame } from '../../engine/types';
import { explainCodeLines, getBeginnerAnalogies } from '../../engine/analysis/lineExplainer';
import { buildMiniLearningPath, detectConcepts } from '../../engine/analysis/codeInsights';
import { buildVariableWatch } from '../../engine/analysis/variableWatch';
import { ExplainAiResult } from '../../services/geminiAnalysis';
import { useGeminiFeature } from '../../services/useGeminiFeature';
import { GeminiTutorBox } from './GeminiTutorBox';

interface LineAndConceptViewProps {
  code: string;
  language: LanguageId;
  frames: VisualizerFrame[];
  stepIndex: number;
  currentFrame: VisualizerFrame;
  explanationLang: ExplanationLanguage;
  aiAssistEnabled?: boolean;
  aiConsentAccepted?: boolean;
  onAcceptAiConsent?: () => void;
  onJumpToLine?: (line: number) => void;
}

const PATH_STORAGE_KEY = 'coderay_learning_path_v1';

function loadCompletedTopics(): string[] {
  try {
    const raw = window.localStorage.getItem(PATH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export const LineAndConceptView: React.FC<LineAndConceptViewProps> = React.memo(({
  code,
  language,
  frames,
  stepIndex,
  currentFrame,
  explanationLang,
  aiAssistEnabled = false,
  aiConsentAccepted = false,
  onAcceptAiConsent,
  onJumpToLine,
}) => {
  const [completedTopics, setCompletedTopics] = useState<string[]>(() => loadCompletedTopics());

  useEffect(() => {
    try {
      window.localStorage.setItem(PATH_STORAGE_KEY, JSON.stringify(completedTopics));
    } catch {
      // ignore storage failure
    }
  }, [completedTopics]);

  const activeLine = currentFrame.line;
  const lineExplanations = useMemo(() => explainCodeLines(code, language), [code, language]);
  const analogies = useMemo(() => getBeginnerAnalogies(code, language), [code, language]);
  const concepts = useMemo(() => detectConcepts(code, language), [code, language]);
  const learningPath = useMemo(
    () => buildMiniLearningPath(concepts, completedTopics),
    [concepts, completedTopics]
  );
  const completedCount = learningPath.filter((s) => s.status === 'completed-in-code').length;
  const watched = useMemo(() => buildVariableWatch(frames, stepIndex), [frames, stepIndex]);
  const changedVars = watched.filter((w) => w.changed || w.isNew);
  const unsupportedLines = lineExplanations.filter((l) => l.isUnsupported);
  const isHi = explanationLang === 'hi';

  const activeExp =
    lineExplanations.find((l) => l.line === activeLine) ?? lineExplanations[0];

  const updatedVarsContext = useMemo(
    () =>
      changedVars
        .slice(0, 8)
        .map((v) =>
          v.previousValue !== null && v.previousValue !== v.currentValue
            ? `${v.name}: ${v.previousValue} -> ${v.currentValue}`
            : `${v.name} = ${v.currentValue}`
        ),
    [changedVars]
  );

  const geminiExplain = useGeminiFeature<ExplainAiResult>({
    mode: 'explain',
    language,
    explanationLang,
    consentAccepted: aiAssistEnabled && aiConsentAccepted,
    code,
    activeLine,
    activeLineCode: activeExp?.code ?? '',
    updatedVariables: updatedVarsContext,
  });

  const toggleTopicComplete = (id: string) => {
    setCompletedTopics((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 h-full min-h-0">
      {/* Left: Line-by-Line Explanation */}
      <div className="flex flex-col min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
        <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between">
          <span className="font-mono text-xs font-semibold text-cyan-300">
            {isHi ? 'लाइन-दर-लाइन व्याख्या (Hindi)' : 'Line-by-Line Explanation (English)'}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {isHi ? `सक्रिय लाइन: ${activeLine}` : `Synced: Line ${activeLine} · Step ${stepIndex + 1}`}
          </span>
        </div>

        <div className="flex-1 overflow-auto p-2.5 space-y-2.5">
          {unsupportedLines.length > 0 && (
            <div className="rounded-lg border border-amber-500/50 bg-amber-950/25 p-2.5 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-mono font-bold text-amber-300">
                  {isHi ? 'असमर्थित सिंटैक्स चेतावनी' : 'Unsupported Construct Notice'}
                </div>
                <p className="mt-0.5">
                  {isHi
                    ? `लाइन ${unsupportedLines.map((u) => u.line).join(', ')} पर ऐसा सिंटैक्स है जो इस क्लाइंट-साइड सबसेट ट्रेसर में समर्थित नहीं है।`
                    : `Line(s) ${unsupportedLines.map((u) => u.line).join(', ')} use constructs outside this client-side subset tracer.`}
                </p>
              </div>
            </div>
          )}

          {activeExp && (
            <div
              className={`rounded-lg border p-3 space-y-1.5 ${
                activeExp.isUnsupported
                  ? 'border-amber-500/60 bg-amber-950/20'
                  : 'border-cyan-400/50 bg-cyan-950/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-xs">
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold">
                  Line {activeExp.line} · Dry Run Step {stepIndex + 1}
                </span>
                <code className="text-slate-200 truncate">{activeExp.code.trim() || '(blank)'}</code>
              </div>
              <div className="text-xs space-y-1 text-slate-200">
                <p>
                  <strong className="text-cyan-300">{isHi ? 'क्या करता है:' : 'What:'}</strong>{' '}
                  {activeExp.what[explanationLang]}
                </p>
                <p>
                  <strong className="text-emerald-300">{isHi ? 'क्यों ज़रूरी है:' : 'Why:'}</strong>{' '}
                  {activeExp.why[explanationLang]}
                </p>
                <p>
                  <strong className="text-sky-300">{isHi ? 'कैसे काम करता है:' : 'How:'}</strong>{' '}
                  {activeExp.how[explanationLang]}
                </p>
                <p>
                  <strong className="text-amber-300">{isHi ? 'क्या बदलता है:' : 'After Execution:'}</strong>{' '}
                  {activeExp.whatChanges[explanationLang]}
                </p>
                {language !== 'htmlcss' && (
                  <div className="mt-1.5 pt-1.5 border-t border-cyan-500/20 font-mono text-[11px] text-cyan-200">
                    <div>
                      <span className="text-slate-400">Trace:</span> {currentFrame.explanation}
                    </div>
                    {changedVars.length > 0 && (
                      <div className="mt-0.5 text-emerald-300">
                        Updated:{' '}
                        {changedVars
                          .map((v) =>
                            v.previousValue !== null && v.previousValue !== v.currentValue
                              ? `${v.name}: ${v.previousValue} → ${v.currentValue}`
                              : `${v.name} = ${v.currentValue}`
                          )
                          .join(', ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            {lineExplanations
              .filter((item) => item.code.trim().length > 0)
              .map((item) => {
                const isAct = item.line === activeLine;
                return (
                  <button
                    key={item.line}
                    type="button"
                    onClick={() => onJumpToLine?.(item.line)}
                    className={`w-full text-left rounded-lg border p-2 transition-colors ${
                      item.isUnsupported
                        ? 'border-amber-500/40 bg-amber-950/15 hover:bg-amber-950/25'
                        : isAct
                          ? 'border-cyan-400/60 bg-[#111C2D]'
                          : 'border-[#1E293B] bg-[#0F1624]/60 hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className={item.isUnsupported ? 'text-amber-300 font-bold' : 'text-cyan-300 font-bold'}>
                        L{item.line}
                      </span>
                      <code className="flex-1 text-slate-200 truncate">{item.code.trim()}</code>
                      {item.isUnsupported && (
                        <span className="px-1.5 py-0 rounded bg-amber-500/20 text-amber-300 text-[9px] uppercase">
                          Unsupported
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">{item.what[explanationLang]}</p>
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Right: Gemini Explain Tutor + Explain Like a Beginner + Concept Detector + Mini Learning Path */}
      <div className="flex flex-col min-h-0 overflow-auto space-y-3 pr-1">
        <GeminiTutorBox
          title={isHi ? `Gemini AI व्याख्या (Line ${activeLine})` : `Gemini AI Explain (Line ${activeLine})`}
          buttonLabel={isHi ? 'Gemini से समझें' : 'Explain with Gemini'}
          explanationLang={explanationLang}
          aiAssistEnabled={aiAssistEnabled}
          aiConsentAccepted={aiConsentAccepted}
          onEnableWithConsent={onAcceptAiConsent}
          status={geminiExplain.status}
          errorMessage={geminiExplain.errorMessage}
          retryAfterSeconds={geminiExplain.retryAfterSeconds}
          modelName={geminiExplain.modelName}
          cached={geminiExplain.cached}
          onRequest={geminiExplain.trigger}
          onCancel={geminiExplain.cancel}
        >
          {geminiExplain.data && (
            <div className="rounded-lg border border-indigo-500/25 bg-[#0F1624] p-2.5 text-xs space-y-1.5 text-slate-200">
              <p>
                <strong className="text-indigo-300">{isHi ? 'सार:' : 'Line Intuition:'}</strong>{' '}
                {geminiExplain.data.lineSummary}
              </p>
              <p>
                <strong className="text-emerald-300">{isHi ? 'क्यों:' : 'Why It Matters:'}</strong>{' '}
                {geminiExplain.data.whyItMatters}
              </p>
              <p>
                <strong className="text-amber-300">{isHi ? 'आसान उदाहरण:' : 'Analogy:'}</strong>{' '}
                {geminiExplain.data.beginnerAnalogy}
              </p>
              <p>
                <strong className="text-cyan-300">{isHi ? 'निष्पादन प्रभाव:' : 'Execution Effect:'}</strong>{' '}
                {geminiExplain.data.executionTakeaway}
              </p>
              <p className="text-slate-300">
                <strong className="text-purple-300">{isHi ? 'टिप:' : 'Memory / Flow Tip:'}</strong>{' '}
                {geminiExplain.data.memoryOrFlowTip}
              </p>
            </div>
          )}
        </GeminiTutorBox>

        {/* Explain Like a Beginner */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-300">
            <Lightbulb className="w-4 h-4" />
            <span>{isHi ? 'आसान भाषा और उदाहरण (Explain Like a Beginner)' : 'Explain Like a Beginner'}</span>
          </div>
          <div className="space-y-2">
            {analogies.map((a) => (
              <div
                key={a.id}
                className="rounded-lg border border-amber-500/25 bg-amber-950/10 p-2.5 text-xs space-y-1.5"
              >
                <div className="font-semibold text-amber-200">{a.title[explanationLang]}</div>
                <p className="text-slate-300 leading-relaxed">{a.analogy[explanationLang]}</p>
                {a.exampleInCode && (
                  <pre className="rounded border border-[#1E293B] bg-[#090D16] px-2.5 py-1.5 font-mono text-[11px] text-emerald-300 overflow-x-auto">
                    {a.exampleInCode}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Concept Detector */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
            <Cpu className="w-4 h-4" />
            <span>{isHi ? 'कोड में प्रयुक्त कॉन्सेप्ट (Concept Detector)' : 'Concept Detector'}</span>
          </div>
          {concepts.length === 0 ? (
            <p className="text-xs text-slate-500 font-mono">No recognizable concepts detected yet.</p>
          ) : (
            <div className="space-y-1.5">
              {concepts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-[#1E293B] bg-[#0F1624] px-2.5 py-1.5 text-xs flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="font-mono font-semibold text-slate-100">{c.name}</div>
                    <div className="text-slate-400 text-[11px]">{c.description[explanationLang]}</div>
                  </div>
                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                      c.level === 'Beginner'
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                        : c.level === 'Intermediate'
                          ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                          : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                    }`}
                  >
                    {c.level}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Mini Learning Path with Local Progress Tracking */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-sky-300">
              <Compass className="w-4 h-4" />
              <span>{isHi ? 'मिनी लर्निंग पाथ (Learning Path)' : 'Mini Learning Path'}</span>
            </span>
            <div className="flex items-center gap-2 font-mono text-[10px]">
              <span className="text-emerald-300">
                {completedCount}/{learningPath.length} mastered
              </span>
              <button
                type="button"
                onClick={() => setCompletedTopics([])}
                title="Reset learning path progress"
                className="p-1 rounded border border-[#1E293B] bg-[#0F1624] text-slate-400 hover:text-slate-200"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-1.5 rounded-full bg-[#0F1624] overflow-hidden border border-[#1E293B]">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${Math.round((completedCount / Math.max(1, learningPath.length)) * 100)}%` }}
            />
          </div>

          <div className="space-y-1.5">
            {learningPath.map((step) => {
              const isDone = step.status === 'completed-in-code';
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleTopicComplete(step.id)}
                  className={`w-full text-left rounded-lg border px-2.5 py-2 text-xs flex items-start gap-2 transition-colors ${
                    step.status === 'recommended-next'
                      ? 'border-cyan-400/60 bg-cyan-950/25 hover:bg-cyan-950/35'
                      : isDone
                        ? 'border-emerald-500/35 bg-emerald-950/15 hover:bg-emerald-950/25'
                        : 'border-[#1E293B] bg-[#0F1624]/40 opacity-80 hover:opacity-100'
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <ArrowRightCircle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        step.status === 'recommended-next' ? 'text-cyan-400' : 'text-slate-500'
                      }`}
                    />
                  )}
                  <div className="flex-1">
                    <div className="font-semibold text-slate-100 flex items-center gap-2 flex-wrap">
                      <span>{step.topic}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {step.level}
                      </span>
                      {step.status === 'recommended-next' && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">
                          NEXT
                        </span>
                      )}
                    </div>
                    <p className="text-slate-400 mt-0.5">{step.reason[explanationLang]}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});
