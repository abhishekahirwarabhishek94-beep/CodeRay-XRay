import React from 'react';
import { History, Eye, ArrowRight, OctagonAlert, Sparkles } from 'lucide-react';
import { ExplanationLanguage, VisualizerFrame } from '../../engine/types';
import { buildVariableWatch } from '../../engine/analysis/variableWatch';

interface DryRunTimelineProps {
  frames: VisualizerFrame[];
  stepIndex: number;
  onSelectStep: (idx: number) => void;
  explanationLang: ExplanationLanguage;
}

export const DryRunTimeline: React.FC<DryRunTimelineProps> = ({
  frames,
  stepIndex,
  onSelectStep,
  explanationLang,
}) => {
  const watched = buildVariableWatch(frames, stepIndex);
  const isHi = explanationLang === 'hi';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 h-full min-h-0">
      {/* Execution History Timeline */}
      <div className="flex flex-col min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
        <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
            <History className="w-3.5 h-3.5" />
            {isHi ? 'ड्राई रन इतिहास (Execution History)' : 'Dry Run Execution History'}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {frames.length} {isHi ? 'चरण' : 'steps'}
          </span>
        </div>

        <div className="flex-1 overflow-auto p-2 space-y-1.5">
          {frames.map((frame, idx) => {
            const isActive = idx === stepIndex;
            const isPast = idx < stepIndex;
            return (
              <button
                key={frame.stepIndex}
                type="button"
                onClick={() => onSelectStep(idx)}
                className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-start gap-2 ${
                  isActive
                    ? frame.halted
                      ? 'border-red-500/70 bg-red-950/30 text-red-100'
                      : 'border-cyan-400/70 bg-cyan-500/15 text-slate-100'
                    : isPast
                      ? 'border-[#1E293B] bg-[#0F1624]/60 text-slate-300 hover:bg-slate-800/60'
                      : 'border-[#1E293B]/60 bg-[#0B0F19] text-slate-400 hover:bg-slate-800/40'
                }`}
              >
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                    frame.halted
                      ? 'bg-red-500/20 text-red-300'
                      : isActive
                        ? 'bg-cyan-500/25 text-cyan-300'
                        : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  #{idx + 1} · L{frame.line}
                </span>
                <span className="flex-1 leading-snug">{frame.explanation}</span>
                {frame.halted && <OctagonAlert className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Variable Watch */}
      <div className="flex flex-col min-h-0 rounded-xl border border-[#1E293B] bg-[#0B0F19] overflow-hidden">
        <div className="shrink-0 px-3 py-2 border-b border-[#1E293B] bg-[#0D1320] flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
            <Eye className="w-3.5 h-3.5" />
            {isHi ? 'वेरिएबल वॉच (Variable Watch)' : 'Variable Watch (Live Diff)'}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {watched.length} {isHi ? 'वेरिएबल' : 'tracked'}
          </span>
        </div>

        <div className="flex-1 overflow-auto p-2">
          {watched.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500 p-4 text-center">
              {isHi
                ? 'अभी कोई सक्रिय वेरिएबल नहीं है। आगे बढ़ने के लिए Step दबाएँ।'
                : 'No active variables at this step. Step forward to inspect variable changes.'}
            </div>
          ) : (
            <table className="w-full text-left border-collapse font-mono text-[11px]">
              <thead>
                <tr className="border-b border-[#1E293B] text-slate-400 text-[10px] uppercase">
                  <th className="py-1.5 px-2">Var</th>
                  <th className="py-1.5 px-2">Type</th>
                  <th className="py-1.5 px-2">Prev → Current</th>
                  <th className="py-1.5 px-2">Scope / Memory</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {watched.map((w) => (
                  <tr
                    key={w.id}
                    className={
                      w.changed
                        ? 'bg-cyan-500/10 text-slate-100'
                        : 'text-slate-300 hover:bg-slate-900/40'
                    }
                  >
                    <td className="py-1.5 px-2 font-bold">
                      <span className="inline-flex items-center gap-1">
                        {w.name}
                        {w.changed && <Sparkles className="w-3 h-3 text-cyan-400" />}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-sky-300">{w.type}</td>
                    <td className="py-1.5 px-2">
                      {w.previousValue !== null && w.previousValue !== w.currentValue ? (
                        <span className="inline-flex items-center gap-1 flex-wrap">
                          <span className="text-slate-500 line-through">{w.previousValue}</span>
                          <ArrowRight className="w-3 h-3 text-cyan-400" />
                          <span className="text-emerald-300 font-bold">{w.currentValue}</span>
                        </span>
                      ) : (
                        <span className={w.isNew ? 'text-emerald-300 font-bold' : 'text-slate-200'}>
                          {w.currentValue}
                          {w.isNew && (
                            <span className="ml-1.5 px-1 py-0 rounded bg-emerald-500/20 text-emerald-300 text-[9px]">
                              NEW
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-slate-400 text-[10px]">
                      <div>{w.scope}</div>
                      <div className="text-slate-500">{w.memoryInfo}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
