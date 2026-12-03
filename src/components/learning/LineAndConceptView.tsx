import React from 'react';
import { Lightbulb, Compass, Cpu, CheckCircle2, ArrowRightCircle } from 'lucide-react';
import { ExplanationLanguage, LanguageId } from '../../engine/types';
import { explainCodeLines, getBeginnerAnalogies } from '../../engine/analysis/lineExplainer';
import { buildMiniLearningPath, detectConcepts } from '../../engine/analysis/codeInsights';

interface LineAndConceptViewProps {
  code: string;
  language: LanguageId;
  activeLine: number;
  explanationLang: ExplanationLanguage;
  onJumpToLine?: (line: number) => void;
}

export const LineAndConceptView: React.FC<LineAndConceptViewProps> = ({
  code,
  language,
  activeLine,
  explanationLang,
  onJumpToLine,
}) => {
  const lineExplanations = explainCodeLines(code, language);
  const analogies = getBeginnerAnalogies(code, language);
  const concepts = detectConcepts(code, language);
  const learningPath = buildMiniLearningPath(concepts);
  const isHi = explanationLang === 'hi';

  const activeExp =
    lineExplanations.find((l) => l.line === activeLine) ?? lineExplanations[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 h-full min-h-0">
      {/* Left: Line-by-Line Explanation */}
      <div className="flex flex-col min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
        <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between">
          <span className="font-mono text-xs font-semibold text-cyan-300">
            {isHi ? 'लाइन-दर-लाइन व्याख्या (Hindi)' : 'Line-by-Line Explanation (English)'}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {isHi ? `सक्रिय लाइन: ${activeLine}` : `Active: Line ${activeLine}`}
          </span>
        </div>

        <div className="flex-1 overflow-auto p-2.5 space-y-2.5">
          {/* Active Line Spotlight Card */}
          {activeExp && (
            <div className="rounded-lg border border-cyan-400/50 bg-cyan-950/20 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 font-mono text-xs">
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold">
                  Line {activeExp.line} Focus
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
                  <strong className="text-amber-300">{isHi ? 'क्या बदलता है:' : 'Changes:'}</strong>{' '}
                  {activeExp.whatChanges[explanationLang]}
                </p>
              </div>
            </div>
          )}

          {/* All Lines Accordion-style List */}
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
                      isAct
                        ? 'border-cyan-400/60 bg-[#111C2D]'
                        : 'border-[#1E293B] bg-[#0F1624]/60 hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-cyan-300 font-bold">L{item.line}</span>
                      <code className="flex-1 text-slate-200 truncate">{item.code.trim()}</code>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">{item.what[explanationLang]}</p>
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Right: Explain Like a Beginner + Concept Detector + Mini Learning Path */}
      <div className="flex flex-col min-h-0 overflow-auto space-y-3 pr-1">
        {/* Explain Like a Beginner */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-300">
            <Lightbulb className="w-4 h-4" />
            <span>{isHi ? 'आसान भाषा और उदाहरण (Beginner Analogies)' : 'Explain Like a Beginner'}</span>
          </div>
          <div className="space-y-2">
            {analogies.map((a) => (
              <div
                key={a.id}
                className="rounded-lg border border-amber-500/25 bg-amber-950/10 p-2.5 text-xs space-y-1"
              >
                <div className="font-semibold text-amber-200">{a.title[explanationLang]}</div>
                <p className="text-slate-300 leading-relaxed">{a.analogy[explanationLang]}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Concept Detector */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
            <Cpu className="w-4 h-4" />
            <span>{isHi ? 'कोड में प्रयुक्त कॉन्सेप्ट (Detected Concepts)' : 'Concept Detector'}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {concepts.map((c) => (
              <span
                key={c.id}
                title={c.description[explanationLang]}
                className={`px-2 py-1 rounded-md font-mono text-[11px] border ${
                  c.level === 'Beginner'
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : c.level === 'Intermediate'
                      ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                      : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                }`}
              >
                {c.name} · <span className="opacity-75">{c.level}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Mini Learning Path */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-sky-300">
            <Compass className="w-4 h-4" />
            <span>{isHi ? 'मिनी लर्निंग पाथ (Learning Path)' : 'Mini Learning Path (Beginner → Advanced)'}</span>
          </div>
          <div className="space-y-1.5">
            {learningPath.map((step) => (
              <div
                key={step.topic}
                className={`rounded-lg border px-2.5 py-2 text-xs flex items-start gap-2 ${
                  step.status === 'recommended-next'
                    ? 'border-cyan-400/60 bg-cyan-950/25'
                    : step.status === 'completed-in-code'
                      ? 'border-emerald-500/30 bg-emerald-950/10'
                      : 'border-[#1E293B] bg-[#0F1624]/40 opacity-75'
                }`}
              >
                {step.status === 'completed-in-code' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <ArrowRightCircle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      step.status === 'recommended-next' ? 'text-cyan-400' : 'text-slate-500'
                    }`}
                  />
                )}
                <div>
                  <div className="font-semibold text-slate-100 flex items-center gap-2">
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
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
