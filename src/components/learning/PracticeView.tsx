import React, { useEffect, useState } from 'react';
import { HelpCircle, CheckCircle2, XCircle, Trophy, Target } from 'lucide-react';
import { ExplanationLanguage, LanguageId, VisualizerFrame } from '../../engine/types';
import { generateLearningQuestions } from '../../engine/analysis/learningGenerator';

interface PracticeViewProps {
  code: string;
  language: LanguageId;
  frames: VisualizerFrame[];
  explanationLang: ExplanationLanguage;
  onRunAll: () => void;
}

export const PracticeView: React.FC<PracticeViewProps> = ({
  code,
  language,
  frames,
  explanationLang,
  onRunAll,
}) => {
  const questions = generateLearningQuestions(code, language, frames);
  const isHi = explanationLang === 'hi';

  const [predictionInput, setPredictionInput] = useState('');
  const [predictionChecked, setPredictionChecked] = useState(false);

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPredictionChecked(false);
    setSelectedOptions({});
    setRevealedHints({});
    setRevealedAnswers({});
  }, [code, language]);

  const actualStdout = (frames[frames.length - 1]?.stdoutText ?? '').trim();
  const normalizedPred = predictionInput.trim().replace(/\r\n/g, '\n');
  const normalizedActual = actualStdout.replace(/\r\n/g, '\n');
  const isPredictionMatch = normalizedPred.length > 0 && normalizedPred === normalizedActual;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 h-full min-h-0 overflow-auto pr-1">
      {/* Left: Output Predictor */}
      <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
            <Target className="w-4 h-4" />
            {isHi ? 'आउटपुट अनुमान (Output Predictor)' : 'Output Predictor'}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {isHi ? 'चलाने से पहले अनुमान लगाएँ' : 'Predict before running'}
          </span>
        </div>

        <p className="text-xs text-slate-300">
          {language === 'htmlcss'
            ? isHi
              ? 'HTML/CSS मोड में आप लाइव प्रीव्यू में एलिमेंट लेआउट देखकर दाईं ओर क्विज़ हल कर सकते हैं।'
              : 'In HTML/CSS mode, inspect the live preview and test your layout knowledge with the quiz cards.'
            : isHi
              ? 'कोड का अंतिम आउटपुट (stdout) नीचे लिखें, फिर वास्तविक आउटपुट से तुलना करें:'
              : 'Type what you expect this program to print to stdout, then compare with actual execution:'}
        </p>

        {language !== 'htmlcss' && (
          <>
            <textarea
              value={predictionInput}
              onChange={(e) => {
                setPredictionInput(e.target.value);
                setPredictionChecked(false);
              }}
              placeholder={isHi ? 'अपना अनुमानित आउटपुट यहाँ लिखें...' : 'Type your predicted output here...'}
              rows={4}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0F1624] p-2.5 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPredictionChecked(true);
                  onRunAll();
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400/40 transition-colors"
              >
                {isHi ? 'जांचें और तुलना करें' : 'Check & Compare Output'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPredictionInput('');
                  setPredictionChecked(false);
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs bg-[#111827] hover:bg-slate-800 text-slate-300 border border-[#1E293B]"
              >
                Clear
              </button>
            </div>

            {predictionChecked && (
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
                      {isHi ? 'आउटपुट अलग है — नीचे तुलना देखें:' : 'Output differs — compare below:'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded border border-[#1E293B] bg-[#0B0F19] p-2">
                    <div className="text-[10px] text-slate-400 uppercase mb-1">Your Prediction</div>
                    <pre className="text-slate-200 whitespace-pre-wrap">{normalizedPred || '(empty)'}</pre>
                  </div>
                  <div className="rounded border border-emerald-500/30 bg-[#0B0F19] p-2">
                    <div className="text-[10px] text-emerald-400 uppercase mb-1">Actual Output</div>
                    <pre className="text-emerald-300 whitespace-pre-wrap">{normalizedActual || '(no stdout)'}</pre>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Right: Interactive Quizzes & Challenges */}
      <div className="space-y-3">
        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300 px-1">
          <Trophy className="w-4 h-4" />
          <span>{isHi ? 'लर्निंग मोड: क्विज़ और चुनौतियाँ' : 'Learning Mode: Quizzes & Challenges'}</span>
        </div>

        {questions.map((q) => {
          const picked = selectedOptions[q.id];
          const showHint = Boolean(revealedHints[q.id]);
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
                <button
                  type="button"
                  onClick={() => setRevealedHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  {showHint ? (isHi ? 'हिंट छुपाएँ' : 'Hide Hint') : isHi ? 'हिंट देखें' : 'Show Hint'}
                </button>

                <button
                  type="button"
                  onClick={() => setRevealedAnswers((prev) => ({ ...prev, [q.id]: true }))}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40"
                >
                  {isHi ? 'उत्तर व व्याख्या देखें' : 'Reveal Answer & Explain'}
                </button>
              </div>

              {showHint && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-2.5 text-amber-200">
                  <strong>Hint:</strong> {q.hint[explanationLang]}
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
    </div>
  );
};
