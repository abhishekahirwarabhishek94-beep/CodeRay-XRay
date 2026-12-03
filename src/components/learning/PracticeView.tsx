import React, { useEffect, useMemo, useState } from 'react';
import { HelpCircle, CheckCircle2, XCircle, Trophy, Target, Lock, RotateCcw } from 'lucide-react';
import { ConceptLevel, ExplanationLanguage, LanguageId, VisualizerFrame } from '../../engine/types';
import {
  analyzePredictionMistake,
  generateLearningQuestions,
} from '../../engine/analysis/learningGenerator';

interface PracticeViewProps {
  code: string;
  language: LanguageId;
  frames: VisualizerFrame[];
  explanationLang: ExplanationLanguage;
  onRunAll: () => void;
}

const PROGRESS_STORAGE_KEY = 'coderay_quiz_progress_v1';

interface StoredProgress {
  completedIds: string[];
  correctCount: number;
  attempts: number;
}

function loadProgress(): StoredProgress {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return { completedIds: [], correctCount: 0, attempts: 0 };
    return JSON.parse(raw) as StoredProgress;
  } catch {
    return { completedIds: [], correctCount: 0, attempts: 0 };
  }
}

export const PracticeView: React.FC<PracticeViewProps> = React.memo(({
  code,
  language,
  frames,
  explanationLang,
  onRunAll,
}) => {
  const questions = useMemo(
    () => generateLearningQuestions(code, language, frames),
    [code, language, frames]
  );
  const isHi = explanationLang === 'hi';

  const [subTab, setSubTab] = useState<'both' | 'predictor' | 'quiz'>('both');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | ConceptLevel>('All');

  // Output Predictor explicit 2-step state: draft -> locked -> compared
  const [predictionInput, setPredictionInput] = useState('');
  const [predictionLocked, setPredictionLocked] = useState(false);
  const [predictionCompared, setPredictionCompared] = useState(false);

  // Quiz & progressive hints state
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [hintLevels, setHintLevels] = useState<Record<string, number>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<StoredProgress>(() => loadProgress());

  useEffect(() => {
    setPredictionLocked(false);
    setPredictionCompared(false);
    setSelectedOptions({});
    setHintLevels({});
    setRevealedAnswers({});
  }, [code, language]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore storage errors
    }
  }, [progress]);

  const actualStdout = (frames[frames.length - 1]?.stdoutText ?? '').trim();
  const normalizedPred = predictionInput.trim().replace(/\r\n/g, '\n');
  const normalizedActual = actualStdout.replace(/\r\n/g, '\n');
  const isPredictionMatch = normalizedPred.length > 0 && normalizedPred === normalizedActual;
  const mistakeReason = analyzePredictionMistake(normalizedPred, normalizedActual, frames, language);

  const filteredQuestions = questions.filter(
    (q) => difficultyFilter === 'All' || q.difficulty === difficultyFilter
  );

  const handleRevealAndScore = (qId: string, correctAns: string) => {
    setRevealedAnswers((prev) => ({ ...prev, [qId]: true }));
    const storageKey = `${language}:${qId}`;
    if (!progress.completedIds.includes(storageKey)) {
      const picked = selectedOptions[qId];
      const won = picked === correctAns;
      setProgress((prev) => ({
        completedIds: [...prev.completedIds, storageKey],
        correctCount: prev.correctCount + (won ? 1 : 0),
        attempts: prev.attempts + 1,
      }));
    }
  };

  return (
    <div className="flex flex-col gap-2.5 h-full min-h-0">
      {/* Top Bar: Sub-tabs + Progress */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'both', label: isHi ? 'दोनों (Predictor + Quiz)' : 'Split View' },
              { id: 'predictor', label: isHi ? 'आउटपुट अनुमान' : 'Output Predictor' },
              { id: 'quiz', label: isHi ? 'लर्निंग मोड (Quiz)' : 'Learning Mode' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-2.5 py-1 rounded-md font-mono text-[11px] border ${
                subTab === t.id
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                  : 'bg-[#0B0F19] text-slate-400 hover:text-slate-200 border-[#1E293B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Progress: {progress.completedIds.length} solved · {progress.correctCount}/{progress.attempts} correct
          </span>
          <button
            type="button"
            onClick={() => setProgress({ completedIds: [], correctCount: 0, attempts: 0 })}
            title="Reset saved learning progress"
            className="p-1 rounded border border-[#1E293B] bg-[#0B0F19] text-slate-400 hover:text-slate-200"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        className={`flex-1 min-h-0 overflow-auto pr-1 grid gap-3 ${
          subTab === 'both' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {/* Output Predictor */}
        {(subTab === 'both' || subTab === 'predictor') && (
          <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
                <Target className="w-4 h-4" />
                {isHi ? 'आउटपुट अनुमान (Output Predictor)' : 'Output Predictor'}
              </span>
              {predictionLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/40">
                  <Lock className="w-3 h-3" />
                  Prediction Locked
                </span>
              )}
            </div>

            <p className="text-xs text-slate-300">
              {language === 'htmlcss'
                ? isHi
                  ? 'HTML/CSS मोड में आप लाइव प्रीव्यू में एलिमेंट लेआउट देखकर क्विज़ हल कर सकते हैं।'
                  : 'In HTML/CSS mode, inspect the live preview and solve the layout quiz cards.'
                : isHi
                  ? '1) पहले अपना अनुमान लॉक करें → 2) फिर वास्तविक आउटपुट से तुलना करें (लॉक से पहले उत्तर नहीं दिखेगा):'
                  : 'Step 1: Submit & lock your prediction. Step 2: Run execution to compare with actual stdout (hidden until locked).'}
            </p>

            {language !== 'htmlcss' && (
              <>
                <textarea
                  value={predictionInput}
                  disabled={predictionLocked}
                  onChange={(e) => setPredictionInput(e.target.value)}
                  placeholder={isHi ? 'अपना अनुमानित आउटपुट यहाँ लिखें...' : 'Type your predicted output here...'}
                  rows={4}
                  className="w-full rounded-lg border border-[#1E293B] bg-[#0F1624] disabled:opacity-75 p-2.5 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-2">
                  {!predictionLocked ? (
                    <button
                      type="button"
                      disabled={predictionInput.trim().length === 0}
                      onClick={() => setPredictionLocked(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 disabled:pointer-events-none text-amber-300 border border-amber-400/40 transition-colors"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {isHi ? 'अनुमान लॉक करें' : 'Submit & Lock Prediction'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPredictionCompared(true);
                        onRunAll();
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400/40 transition-colors"
                    >
                      {isHi ? 'प्रोग्राम चलाएँ और तुलना करें' : 'Execute & Compare Output'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setPredictionInput('');
                      setPredictionLocked(false);
                      setPredictionCompared(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs bg-[#111827] hover:bg-slate-800 text-slate-300 border border-[#1E293B]"
                  >
                    Reset Prediction
                  </button>
                </div>

                {predictionLocked && predictionCompared && (
                  <div className="space-y-2 rounded-lg border border-[#1E293B] bg-[#0F1624] p-3 text-xs font-mono">
                    <div className="flex items-center gap-2">
                      {isPredictionMatch ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-300 font-bold">
                          <CheckCircle2 className="w-4 h-4" />
                          {isHi ? 'बिल्कुल सही अनुमान!' : 'Exact Match! Great trace.'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-amber-300 font-bold">
                          <XCircle className="w-4 h-4" />
                          {isHi ? 'अनुमान अलग है — कारण देखें:' : 'Output differs — explanation:'}
                        </span>
                      )}
                    </div>

                    <p className="font-sans text-xs text-slate-300">{mistakeReason[explanationLang]}</p>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="rounded border border-[#1E293B] bg-[#0B0F19] p-2">
                        <div className="text-[10px] text-slate-400 uppercase mb-1">Locked Prediction</div>
                        <pre className="text-slate-200 whitespace-pre-wrap">{normalizedPred || '(empty)'}</pre>
                      </div>
                      <div className="rounded border border-emerald-500/30 bg-[#0B0F19] p-2">
                        <div className="text-[10px] text-emerald-400 uppercase mb-1">Actual stdout</div>
                        <pre className="text-emerald-300 whitespace-pre-wrap">{normalizedActual || '(no stdout)'}</pre>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Learning Mode: Quizzes & Challenges */}
        {(subTab === 'both' || subTab === 'quiz') && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
                <Trophy className="w-4 h-4" />
                {isHi ? 'लर्निंग मोड: क्विज़ और चुनौतियाँ' : 'Learning Mode: Quizzes & Challenges'}
              </span>

              <div className="flex items-center gap-1 font-mono text-[10px]">
                {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setDifficultyFilter(lvl)}
                    className={`px-2 py-0.5 rounded border ${
                      difficultyFilter === lvl
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-[#0B0F19] text-slate-400 border-[#1E293B]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {filteredQuestions.map((q) => {
              const picked = selectedOptions[q.id];
              const hintStep = hintLevels[q.id] ?? 0;
              const showAns = Boolean(revealedAnswers[q.id]);
              const isCorrect = picked === q.correctAnswer;

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      {q.kind}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        q.difficulty === 'Beginner'
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          : q.difficulty === 'Intermediate'
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                            : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                      }`}
                    >
                      {q.difficulty}
                    </span>
                  </div>

                  <p className="font-medium text-slate-100 leading-relaxed">
                    {q.prompt[explanationLang]}
                  </p>

                  {q.options && (
                    <div className="space-y-1.5">
                      {q.options.map((opt) => {
                        const selected = picked === opt;
                        const highlightRight = showAns && opt === q.correctAnswer;
                        const highlightWrong = showAns && selected && opt !== q.correctAnswer;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setSelectedOptions((prev) => ({ ...prev, [q.id]: opt }))}
                            className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                              highlightRight
                                ? 'border-emerald-400 bg-emerald-950/30 text-emerald-200'
                                : highlightWrong
                                  ? 'border-red-500 bg-red-950/30 text-red-200'
                                  : selected
                                    ? 'border-cyan-400 bg-cyan-500/15 text-cyan-100'
                                    : 'border-[#1E293B] bg-[#0F1624] text-slate-300 hover:bg-slate-800/60'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {hintStep < q.hints.length && (
                      <button
                        type="button"
                        onClick={() =>
                          setHintLevels((prev) => ({ ...prev, [q.id]: Math.min(q.hints.length, (prev[q.id] ?? 0) + 1) }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        {isHi ? `हिंट ${hintStep + 1} देखें` : `Show Hint ${hintStep + 1}/${q.hints.length}`}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRevealAndScore(q.id, q.correctAnswer)}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40"
                    >
                      {isHi ? 'उत्तर व व्याख्या देखें' : 'Reveal Answer & Explain'}
                    </button>
                  </div>

                  {hintStep > 0 && (
                    <div className="space-y-1">
                      {q.hints.slice(0, hintStep).map((h, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-2 text-amber-200"
                        >
                          <strong>Hint {i + 1}:</strong> {h[explanationLang]}
                        </div>
                      ))}
                    </div>
                  )}

                  {showAns && (
                    <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-2.5 space-y-1">
                      {q.options && picked && (
                        <div className={`font-mono font-bold ${isCorrect ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {isCorrect ? '✓ Correct!' : '✗ Not quite — review explanation:'}
                        </div>
                      )}
                      <div className="font-mono text-emerald-300 whitespace-pre-wrap">
                        <strong>Answer:</strong> {q.correctAnswer}
                      </div>
                      <p className="text-slate-200 whitespace-pre-wrap">{q.explanation[explanationLang]}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
