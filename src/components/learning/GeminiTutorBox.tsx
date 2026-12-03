import React from 'react';
import { Sparkles, Loader2, ShieldAlert, RefreshCw, X, CheckCircle2, Info } from 'lucide-react';
import { ExplanationLanguage } from '../../engine/types';

export type GeminiPanelStatus = 'idle' | 'loading' | 'success' | 'fallback';

interface GeminiTutorBoxProps {
  title: string;
  buttonLabel: string;
  explanationLang: ExplanationLanguage;
  aiAssistEnabled: boolean;
  aiConsentAccepted: boolean;
  onEnableWithConsent?: () => void;
  status: GeminiPanelStatus;
  errorMessage?: string | null;
  retryAfterSeconds?: number;
  modelName?: string | null;
  cached?: boolean;
  onRequest: (forceRefresh?: boolean) => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export const GeminiTutorBox: React.FC<GeminiTutorBoxProps> = ({
  title,
  buttonLabel,
  explanationLang,
  aiAssistEnabled,
  aiConsentAccepted,
  onEnableWithConsent,
  status,
  errorMessage,
  retryAfterSeconds,
  modelName,
  cached,
  onRequest,
  onCancel,
  children,
}) => {
  const isHi = explanationLang === 'hi';
  const canCallGemini = aiAssistEnabled && aiConsentAccepted;

  return (
    <div className="rounded-xl border border-indigo-500/35 bg-[#0B0F19] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-indigo-300">
          <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
          <span>{title}</span>
          {status === 'success' && modelName && (
            <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-[10px] text-indigo-200">
              {modelName}
              {cached ? (isHi ? ' · कैश' : ' · cached') : ''}
            </span>
          )}
        </div>

        {canCallGemini && (
          <div className="flex items-center gap-1.5">
            {status === 'loading' ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-mono text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 border border-[#1E293B]"
              >
                <X className="w-3.5 h-3.5" />
                <span>{isHi ? 'रद्द करें' : 'Cancel'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRequest(status === 'success')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-mono text-[11px] font-semibold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/50 transition-colors"
              >
                {status === 'success' ? (
                  <RefreshCw className="w-3 h-3" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                <span>
                  {status === 'success'
                    ? isHi
                      ? 'पुनः पूछें'
                      : 'Refresh AI'
                    : buttonLabel}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {!canCallGemini && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-2.5 text-xs space-y-2">
          <div className="flex items-start gap-2 text-amber-200 leading-relaxed">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-300">
                {isHi
                  ? 'ऑफ़लाइन स्थानीय विश्लेषण सक्रिय है (ऑप्ट-इन Gemini AI)'
                  : 'Offline Deterministic Mode Active (Opt-In Gemini Tutor)'}
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {isHi
                  ? 'जब आप नीचे सहमति देते हैं, तो केवल आपका चुना हुआ कोड स्निपेट और डायग्नोस्टिक्स Google Gemini API पर भेजे जाते हैं। Google की फ़्री-टियर नीति के तहत सबमिट किए गए प्रॉम्प्ट उत्पाद सुधार/मानव समीक्षा में उपयोग हो सकते हैं — कृपया निजी जानकारी (PII), पासवर्ड या गोपनीय कोड न भेजें।'
                  : 'When enabled with consent, clicking the AI button sends your code snippet and diagnostic context to Google Gemini via the backend API. Under Google Gemini Free Tier terms, submitted prompts and outputs may be used to improve Google products/models and reviewed by human reviewers—never submit personal data (PII), secrets, or confidential assignments.'}
              </p>
            </div>
          </div>

          {onEnableWithConsent && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="font-mono text-[10px] text-slate-400">
                {isHi
                  ? 'सहमति के बिना 100% ऑफ़लाइन विश्लेषण चलता रहेगा।'
                  : 'Without consent, 100% offline analysis keeps working normally.'}
              </span>
              <button
                type="button"
                onClick={onEnableWithConsent}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-mono text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/50 transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {isHi ? 'मैं सहमत हूँ — Gemini चालू करें' : 'I Understand & Enable Gemini'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {canCallGemini && status === 'idle' && (
        <p className="text-[11px] text-slate-400 leading-relaxed">
          {isHi
            ? 'माँग पर विश्लेषण: बटन दबाने पर ही आपका वर्तमान कोड Gemini को भेजा जाएगा। स्थानीय विश्लेषण हमेशा उपलब्ध है।'
            : 'On-demand mode: code is sent to Gemini only when you click the button above. Local deterministic explanations remain visible below.'}
        </p>
      )}

      {canCallGemini && status === 'loading' && (
        <div className="rounded-lg border border-indigo-500/30 bg-[#0F1624] p-3 flex items-center gap-2 text-xs text-indigo-200 font-mono">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
          <span>
            {isHi
              ? 'Gemini AI से व्याख्या तैयार की जा रही है...'
              : 'Generating structured Gemini explanation...'}
          </span>
        </div>
      )}

      {canCallGemini && status === 'fallback' && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-2.5 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-mono font-semibold text-amber-300">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isHi
                ? 'ऑफ़लाइन फ़ॉलबैक सक्रिय — स्थानीय विश्लेषण दिखाया जा रहा है'
                : 'Offline Fallback Active — Local Deterministic Analysis Preserved'}
            </span>
          </div>
          {errorMessage && <p className="text-[11px] text-slate-300">{errorMessage}</p>}
          {typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0 && (
            <p className="font-mono text-[10px] text-amber-200">
              {isHi
                ? `लगभग ${retryAfterSeconds} सेकंड बाद पुनः प्रयास करें।`
                : `Suggested wait before retry: ~${retryAfterSeconds}s.`}
            </p>
          )}
        </div>
      )}

      {canCallGemini && status === 'success' && children}
    </div>
  );
};
