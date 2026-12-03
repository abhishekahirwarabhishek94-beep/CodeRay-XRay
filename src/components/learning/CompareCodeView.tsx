import React, { useEffect, useState } from 'react';
import { GitCompare, BookMarked, Search } from 'lucide-react';
import { ExplanationLanguage, LanguageId } from '../../engine/types';
import { getLanguageConfig } from '../../engine';
import {
  CODE_GLOSSARY,
  compareCodeSnippets,
  getDefaultComparePair,
} from '../../engine/analysis/learningGenerator';

interface CompareCodeViewProps {
  editorCode: string;
  language: LanguageId;
  explanationLang: ExplanationLanguage;
}

export const CompareCodeView: React.FC<CompareCodeViewProps> = ({
  editorCode,
  language,
  explanationLang,
}) => {
  const defaultPair = getDefaultComparePair(language);
  const [codeA, setCodeA] = useState(defaultPair.codeA);
  const [codeB, setCodeB] = useState(defaultPair.codeB);
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const isHi = explanationLang === 'hi';

  useEffect(() => {
    const pair = getDefaultComparePair(language);
    setCodeA(pair.codeA);
    setCodeB(pair.codeB);
  }, [language]);

  const langCfg = getLanguageConfig(language);
  const comparison = compareCodeSnippets(codeA, codeB, language, langCfg.trace);

  const filteredGlossary = CODE_GLOSSARY.filter((entry) => {
    const q = glossaryQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.term.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q) ||
      entry.shortDef.en.toLowerCase().includes(q)
    );
  });

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 h-full min-h-0 overflow-auto pr-1">
      {/* Left: Code Comparison */}
      <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-3 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
            <GitCompare className="w-4 h-4" />
            {isHi ? 'कोड तुलना (Code Comparison)' : 'Code Comparison'}
          </span>
          <button
            type="button"
            onClick={() => setCodeA(editorCode)}
            className="px-2 py-1 rounded text-[11px] font-mono bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30"
          >
            Load Editor → Snippet A
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <div className="text-[10px] font-mono text-slate-400 mb-1 uppercase">
              Snippet A ({defaultPair.labelA})
            </div>
            <textarea
              value={codeA}
              onChange={(e) => setCodeA(e.target.value)}
              rows={6}
              spellCheck={false}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0F1624] p-2 font-mono text-[11px] text-slate-200 focus:border-cyan-400 focus:outline-none"
            />
          </div>
          <div>
            <div className="text-[10px] font-mono text-slate-400 mb-1 uppercase">
              Snippet B ({defaultPair.labelB})
            </div>
            <textarea
              value={codeB}
              onChange={(e) => setCodeB(e.target.value)}
              rows={6}
              spellCheck={false}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0F1624] p-2 font-mono text-[11px] text-slate-200 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Comparison Analysis */}
        <div className="rounded-lg border border-[#1E293B] bg-[#0F1624] p-3 space-y-2 text-xs">
          <div className="font-semibold text-cyan-300">{comparison.summary[explanationLang]}</div>
          <p className="text-slate-300">
            <strong className="text-amber-300">{isHi ? 'अंतर क्यों:' : 'Why it differs:'}</strong>{' '}
            {comparison.whyOutputDiffers[explanationLang]}
          </p>
          <p className="text-emerald-200">
            <strong className="text-emerald-300">{isHi ? 'सुझाव:' : 'Recommendation:'}</strong>{' '}
            {comparison.recommendation[explanationLang]}
          </p>

          <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1">
            <div className="rounded border border-[#1E293B] bg-[#0B0F19] p-2">
              <div className="text-[10px] text-slate-400">Output A</div>
              <pre className="text-slate-200 whitespace-pre-wrap">{comparison.outputA}</pre>
            </div>
            <div className="rounded border border-emerald-500/30 bg-[#0B0F19] p-2">
              <div className="text-[10px] text-emerald-400">Output B</div>
              <pre className="text-emerald-300 whitespace-pre-wrap">{comparison.outputB}</pre>
            </div>
          </div>
        </div>

        {/* Line-by-Line Diff Preview */}
        <div className="rounded-lg border border-[#1E293B] bg-[#090D16] p-2 max-h-36 overflow-auto font-mono text-[11px] space-y-0.5">
          {comparison.changedLines.map((row) => (
            <div
              key={row.lineNumber}
              className={`px-2 py-0.5 rounded flex gap-2 ${
                row.status === 'same'
                  ? 'text-slate-500'
                  : row.status === 'added'
                    ? 'bg-emerald-950/35 text-emerald-300'
                    : row.status === 'removed'
                      ? 'bg-red-950/35 text-red-300'
                      : 'bg-amber-950/30 text-amber-200'
              }`}
            >
              <span className="w-6 shrink-0">L{row.lineNumber}</span>
              <span className="flex-1 truncate">
                {row.status === 'same'
                  ? row.lineA
                  : `A: ${row.lineA ?? '∅'}  |  B: ${row.lineB ?? '∅'}`}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Right: Code Glossary */}
      <div className="rounded-xl border border-[#1E293B] bg-[#0B0F19] p-3.5 space-y-3 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
            <BookMarked className="w-4 h-4" />
            {isHi ? 'प्रोग्रामिंग शब्दकोश (Code Glossary)' : 'Code Glossary'}
          </span>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={glossaryQuery}
              onChange={(e) => setGlossaryQuery(e.target.value)}
              placeholder="Filter terms..."
              className="pl-7 pr-2.5 py-1 rounded-md border border-[#1E293B] bg-[#0F1624] text-xs text-slate-200 focus:border-cyan-400 focus:outline-none w-44"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto space-y-2 pr-1">
          {filteredGlossary.map((item) => {
            const isRelevant = item.languages.includes(language);
            return (
              <div
                key={item.term}
                className={`rounded-lg border p-2.5 text-xs space-y-1 ${
                  isRelevant
                    ? 'border-cyan-500/35 bg-[#0F1624]'
                    : 'border-[#1E293B] bg-[#0F1624]/50 opacity-85'
                }`}
              >
                <div className="flex items-center justify-between font-mono">
                  <span className="font-bold text-slate-100">{item.term}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                    {item.category}
                  </span>
                </div>
                <p className="text-slate-300">{item.shortDef[explanationLang]}</p>
                <code className="block text-[11px] font-mono text-emerald-300 bg-[#0B0F19] px-2 py-1 rounded border border-[#1E293B]">
                  {item.example}
                </code>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
