import React from 'react';
import { LanguageId } from '../engine/types';

const KEYWORDS_BY_LANG: Record<Exclude<LanguageId, 'htmlcss'>, Set<string>> = {
  cpp: new Set([
    'int', 'float', 'double', 'char', 'bool', 'void', 'return', 'if', 'else',
    'for', 'while', 'const', 'using', 'namespace', 'sizeof', 'true', 'false',
  ]),
  python: new Set([
    'def', 'return', 'if', 'elif', 'else', 'for', 'in', 'while', 'and',
    'or', 'not', 'is', 'True', 'False', 'None', 'pass', 'import', 'from',
  ]),
  java: new Set([
    'public', 'private', 'protected', 'static', 'class', 'void', 'int', 'double',
    'float', 'boolean', 'char', 'return', 'if', 'else', 'for', 'while', 'true',
    'false', 'null', 'this', 'import',
  ]),
  javascript: new Set([
    'let', 'const', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
    'true', 'false', 'null', 'undefined', 'typeof', 'import', 'export',
  ]),
};

const SPECIAL_BY_LANG: Record<Exclude<LanguageId, 'htmlcss'>, Set<string>> = {
  cpp: new Set(['new', 'delete', 'malloc', 'calloc', 'free', 'nullptr', 'NULL', 'std', 'cout', 'endl', 'printf']),
  python: new Set(['print', 'len', 'range', 'list', 'dict', 'int', 'str', 'float', 'bool', 'abs', 'min', 'max']),
  java: new Set(['new', 'String', 'System', 'out', 'println', 'print', 'equals', 'length', 'Main']),
  javascript: new Set(['console', 'log', 'push', 'pop', 'length', 'Array', 'Object']),
};

interface SpanToken {
  text: string;
  className: string;
}

function tokenizeCodeLine(line: string, language: Exclude<LanguageId, 'htmlcss'>): SpanToken[] {
  const tokens: SpanToken[] = [];
  let i = 0;

  if (language === 'cpp' && /^\s*#/.test(line)) {
    return [{ text: line, className: 'text-fuchsia-400' }];
  }

  const kwSet = KEYWORDS_BY_LANG[language];
  const spSet = SPECIAL_BY_LANG[language];

  while (i < line.length) {
    const ch = line[i];

    // Comments
    if (language === 'python' && ch === '#') {
      tokens.push({ text: line.slice(i), className: 'text-slate-500 italic' });
      break;
    }
    if (language !== 'python' && ch === '/' && line[i + 1] === '/') {
      tokens.push({ text: line.slice(i), className: 'text-slate-500 italic' });
      break;
    }

    // String / Template / Char literal
    if (ch === '"' || ch === "'" || (language === 'javascript' && ch === '`')) {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\' && j + 1 < line.length) {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      tokens.push({ text: line.slice(i, j), className: 'text-amber-300' });
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i;
      if (line[i] === '0' && (line[i + 1] === 'x' || line[i + 1] === 'X')) {
        j += 2;
        while (j < line.length && /[0-9a-fA-F]/.test(line[j])) j++;
      } else {
        while (j < line.length && /[0-9.fFlLuU]/.test(line[j])) j++;
      }
      tokens.push({ text: line.slice(i, j), className: 'text-purple-300' });
      i = j;
      continue;
    }

    // Identifiers
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_$]/.test(line[j])) j++;
      const word = line.slice(i, j);
      let cls = 'text-slate-200';
      if (spSet.has(word)) {
        cls = 'text-emerald-400 font-semibold';
      } else if (kwSet.has(word)) {
        cls = 'text-sky-400 font-medium';
      } else if (line[j] === '(') {
        cls = 'text-yellow-200';
      }
      tokens.push({ text: word, className: cls });
      i = j;
      continue;
    }

    if (ch === '*' || ch === '&') {
      tokens.push({ text: ch, className: 'text-pink-400 font-semibold' });
      i++;
      continue;
    }

    tokens.push({ text: ch, className: 'text-slate-300' });
    i++;
  }

  return tokens;
}

function tokenizeHtmlCssLine(line: string): SpanToken[] {
  const tokens: SpanToken[] = [];
  let i = 0;
  const trimmed = line.trim();

  // Simple CSS property line detection (contains ':' and not '<')
  if (!line.includes('<') && !line.includes('>') && trimmed.includes(':') && !trimmed.startsWith('/*')) {
    const colonIdx = line.indexOf(':');
    tokens.push({ text: line.slice(0, colonIdx), className: 'text-cyan-300' });
    tokens.push({ text: ':', className: 'text-slate-400' });
    tokens.push({ text: line.slice(colonIdx + 1), className: 'text-amber-200' });
    return tokens;
  }

  while (i < line.length) {
    const ch = line[i];
    if (ch === '<') {
      const closeIdx = line.indexOf('>', i);
      if (closeIdx === -1) {
        tokens.push({ text: line.slice(i), className: 'text-sky-400' });
        break;
      }
      const tagContent = line.slice(i, closeIdx + 1);
      // Highlight tag name and quoted attributes
      const parts = tagContent.split(/("[^"]*"|'[^']*')/g);
      for (const part of parts) {
        if (!part) continue;
        if (part.startsWith('"') || part.startsWith("'")) {
          tokens.push({ text: part, className: 'text-amber-300' });
        } else if (part.startsWith('<')) {
          const m = part.match(/^(<\/?[a-zA-Z0-9-]+)([\s\S]*)$/);
          if (m) {
            tokens.push({ text: m[1], className: 'text-sky-400 font-medium' });
            if (m[2]) tokens.push({ text: m[2], className: 'text-emerald-300' });
          } else {
            tokens.push({ text: part, className: 'text-sky-400' });
          }
        } else {
          tokens.push({ text: part, className: 'text-emerald-300' });
        }
      }
      i = closeIdx + 1;
      continue;
    }

    // CSS selector lines like `.card {`
    if (trimmed.endsWith('{') || trimmed === '}') {
      tokens.push({ text: line.slice(i), className: 'text-purple-300 font-medium' });
      break;
    }

    let j = i + 1;
    while (j < line.length && line[j] !== '<') j++;
    tokens.push({ text: line.slice(i, j), className: 'text-slate-200' });
    i = j;
  }

  return tokens;
}

const MAX_HIGHLIGHT_CACHE = 1000;
const highlightCache = new Map<string, React.ReactNode>();

export function clearHighlightCache(): void {
  highlightCache.clear();
}

export function renderHighlightedLine(line: string, language: LanguageId = 'cpp'): React.ReactNode {
  if (line.length === 0) return '\u00A0';

  const cacheKey = `${language}\0${line}`;
  const cached = highlightCache.get(cacheKey);
  if (cached !== undefined) {
    // Refresh LRU order on cache hit
    highlightCache.delete(cacheKey);
    highlightCache.set(cacheKey, cached);
    return cached;
  }

  const spans =
    language === 'htmlcss' ? tokenizeHtmlCssLine(line) : tokenizeCodeLine(line, language);
  const rendered = spans.map((tok, idx) => (
    <span key={idx} className={tok.className}>
      {tok.text}
    </span>
  ));

  if (highlightCache.size >= MAX_HIGHLIGHT_CACHE) {
    const oldestKey = highlightCache.keys().next().value;
    if (oldestKey !== undefined) {
      highlightCache.delete(oldestKey);
    }
  }
  highlightCache.set(cacheKey, rendered);
  return rendered;
}
