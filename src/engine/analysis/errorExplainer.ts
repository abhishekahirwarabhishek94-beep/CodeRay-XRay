import { Diagnostic, ErrorExplanation, LanguageId } from '../types';
import { explainCodeLines } from './lineExplainer';

interface SourceDiagContext {
  lines: string[];
  unsupported: ErrorExplanation[];
}

const MAX_SOURCE_DIAG_CACHE = 40;
const sourceDiagCache = new Map<string, SourceDiagContext>();

function getSourceDiagContext(source: string, language: LanguageId): SourceDiagContext {
  const key = `${language}\0${source}`;
  const hit = sourceDiagCache.get(key);
  if (hit) {
    sourceDiagCache.delete(key);
    sourceDiagCache.set(key, hit);
    return hit;
  }

  const lines = source.split(/\r?\n/);
  const unsupported: ErrorExplanation[] = [];
  if (source.trim().length > 0) {
    const lineExps = explainCodeLines(source, language);
    for (const le of lineExps) {
      if (le.isUnsupported) {
        unsupported.push({
          diagnosticId: `unsupported_l${le.line}`,
          line: le.line,
          category: 'unsupported',
          severity: 'warning',
          title: 'Unsupported Subset Construct',
          whereOccurred: `Line ${le.line}: \`${le.code.trim()}\``,
          whatWentWrong: le.what,
          whyHappened: le.why,
          howToFix: le.whatChanges,
        });
      }
    }
  }

  const ctx: SourceDiagContext = {
    lines,
    unsupported: Object.freeze(unsupported) as ErrorExplanation[],
  };
  if (sourceDiagCache.size >= MAX_SOURCE_DIAG_CACHE) {
    const oldest = sourceDiagCache.keys().next().value;
    if (oldest !== undefined) sourceDiagCache.delete(oldest);
  }
  sourceDiagCache.set(key, ctx);
  return ctx;
}

export function explainDiagnostics(
  diagnostics: Diagnostic[],
  source: string,
  language: LanguageId
): ErrorExplanation[] {
  const ctx = getSourceDiagContext(source, language);
  if (diagnostics.length === 0) {
    return ctx.unsupported;
  }

  const { lines, unsupported } = ctx;
  const syntaxErrorLines = new Set<number>();

  const results: ErrorExplanation[] = diagnostics.map((d): ErrorExplanation => {
    if (d.code === 'SYNTAX_ERROR') syntaxErrorLines.add(d.line);
    const lineText = (lines[d.line - 1] ?? '').trim();
    const whereOccurred = `Line ${d.line}${lineText ? `: \`${lineText}\`` : ''}`;

    if (d.code === 'SYNTAX_ERROR') {
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'syntax',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: d.message,
          hi: `लाइन ${d.line} पर सिंटैक्स (लिखने के नियम) की गलती है: ${d.message}`,
        },
        whyHappened: {
          en: `The ${language.toUpperCase()} parser expected matching punctuation, indentation, or valid syntax.`,
          hi: `कोड लिखते समय ब्रैकेट, सेमीकोलन (;), इंडेंटेशन या कीवर्ड का क्रम सही नहीं है।`,
        },
        howToFix: {
          en: 'Check missing semicolons, quotes, brackets (), {}, or indentation on or just above this line.',
          hi: 'इस लाइन या इसके ठीक ऊपर छूटे हुए सेमीकोलन (;), ब्रैकेट (), {} या इंडेंटेशन को जांचें।',
        },
      };
    }

    if (d.code === 'MEMORY_LEAK') {
      const refHint = d.relatedAddress ? ` (address ${d.relatedAddress})` : '';
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'logical',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: `${d.message}${refHint}`,
          hi: `लाइन ${d.line} पर मेमोरी लीक हुई${refHint}: Heap मेमोरी बिना free/delete किए अनाथ हो गई।`,
        },
        whyHappened: {
          en: 'Dynamic Heap memory stays allocated until explicitly freed. When the last pointer holding its address is overwritten or goes out of scope, the program loses all handles to release it.',
          hi: 'Heap मेमोरी अपने आप साफ नहीं होती। जब उसका पता रखने वाला आख़िरी पॉइंटर बदल जाता है या स्कोप से बाहर चला जाता है, तो वह मेमोरी हमेशा के लिए फँस जाती है।',
        },
        howToFix: {
          en: `Call delete / delete[] (or free() in C) on ${d.relatedVar ?? 'the pointer'} before reassigning it or exiting scope.`,
          hi: `पॉइंटर ${d.relatedVar ? `(${d.relatedVar}) ` : ''}को बदलने या फ़ंक्शन से बाहर निकलने से पहले delete / delete[] (या C में free()) ज़रूर कॉल करें।`,
        },
      };
    }

    if (d.code === 'DANGLING_POINTER') {
      const targetAddr = d.relatedAddress ? ` (${d.relatedAddress})` : '';
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'logical',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: `${d.message}${targetAddr}`,
          hi: `लाइन ${d.line} पर Dangling Pointer: पॉइंटर ${d.relatedVar ?? ''} अभी भी पुरानी FREED मेमोरी${targetAddr} की ओर इशारा कर रहा है।`,
        },
        whyHappened: {
          en: 'delete or free() releases the Heap block back to the allocator, but it does NOT clear the stale address stored inside pointer variables.',
          hi: 'delete या free() Heap की जगह खाली कर देता है, लेकिन पॉइंटर के अंदर लिखा पुराना पता अपने आप नहीं मिटता।',
        },
        howToFix: {
          en: `Set ${d.relatedVar ?? 'the pointer'} = nullptr; (or NULL in C) immediately after freeing it, and guard dereferences against nullptr.`,
          hi: `मेमोरी free करने के तुरंत बाद ${d.relatedVar ?? 'पॉइंटर'} = nullptr; (या NULL) सेट करें ताकि Use-After-Free न हो।`,
        },
      };
    }

    if (d.code === 'UNINITIALIZED_READ') {
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'runtime',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: d.message,
          hi: `लाइन ${d.line} पर बिना इनिशियलाइज़ किए गए वेरिएबल (${d.relatedVar ?? 'variable'}) को पढ़ा गया।`,
        },
        whyHappened: {
          en: 'Local stack variables without an initial value contain leftover indeterminate stack bits (undefined behavior if read before assignment).',
          hi: 'शुरुआती मान दिए बिना बनाए गए लोकल वेरिएबल्स में पुराना कचरा (garbage value) हो सकता है, जिसे पढ़ना Undefined Behavior है।',
        },
        howToFix: {
          en: `Initialize ${d.relatedVar ?? 'the variable'} at declaration (for example \`int ${d.relatedVar ?? 'x'} = 0;\`).`,
          hi: `वेरिएबल बनाते समय ही शुरुआती मान दें (जैसे \`int ${d.relatedVar ?? 'x'} = 0;\`)।`,
        },
      };
    }

    if (d.code === 'SEGFAULT_NULL' || d.code === 'SEGFAULT_UAF' || d.code === 'SEGFAULT_UNINIT') {
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'runtime',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: d.message,
          hi: `लाइन ${d.line} पर Segmentation Fault (क्रैश): अमान्य मेमोरी को पढ़ने/लिखने की कोशिश की गई।`,
        },
        whyHappened: {
          en:
            d.code === 'SEGFAULT_NULL'
              ? 'You tried to dereference a nullptr/NULL (0x0) pointer, which points to no valid memory.'
              : d.code === 'SEGFAULT_UAF'
                ? 'Use-After-Free: You accessed memory that was already freed or went out of scope.'
                : 'You dereferenced a pointer before initializing it with a valid address.',
          hi:
            d.code === 'SEGFAULT_NULL'
              ? 'आपने nullptr/NULL (0x0) पॉइंटर को dereference (*p) करने की कोशिश की, जहाँ कोई मेमोरी नहीं है।'
              : d.code === 'SEGFAULT_UAF'
                ? 'Use-After-Free: आपने ऐसी मेमोरी को छुआ जो पहले ही free हो चुकी है या स्कोप से बाहर जा चुकी है।'
                : 'आपने बिना किसी वैध पते के (uninitialized) पॉइंटर को dereference किया।',
        },
        howToFix: {
          en: 'Initialize pointers before use, check `if (ptr != nullptr)` before dereferencing, and never use a pointer after delete/free().',
          hi: 'पॉइंटर को हमेशा पहले सही पता दें, *ptr से पहले `if (ptr != nullptr)` जांचें, और delete/free के बाद उसका उपयोग न करें।',
        },
      };
    }

    if (d.code === 'DOUBLE_FREE') {
      const addrNote = d.relatedAddress ? ` (${d.relatedAddress})` : '';
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'runtime',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: `${d.message}${addrNote}`,
          hi: `लाइन ${d.line} पर Double Free${addrNote}: पहले से free किए जा चुके Heap ब्लॉक को दोबारा delete/free किया गया।`,
        },
        whyHappened: {
          en: 'A dynamic Heap allocation can only be released once. Freeing the same address a second time corrupts allocator metadata and causes undefined behavior.',
          hi: 'किसी भी Heap मेमोरी को केवल एक बार ही free किया जा सकता है। एक ही पते को दोबारा free करने से मेमोरी मैनेजर क्रैश हो सकता है।',
        },
        howToFix: {
          en: `Assign ${d.relatedVar ?? 'the pointer'} = nullptr; immediately after deleting/freeing so any accidental second free is harmless.`,
          hi: `delete/free के तुरंत बाद ${d.relatedVar ?? 'पॉइंटर'} = nullptr; सेट करें ताकि गलती से दोबारा free न हो।`,
        },
      };
    }

    if (d.code === 'INVALID_DELETE') {
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'runtime',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: d.message,
          hi: `लाइन ${d.line} पर अमान्य free/delete: Stack मेमोरी या गलत पॉइंटर को free करने की कोशिश हुई।`,
        },
        whyHappened: {
          en: 'delete / free() must only receive the exact start address of a live Heap allocation (never Stack variables or mismatched new[] / delete).',
          hi: 'delete या free() केवल Heap पर बनाए गए ब्लॉक के शुरुआती पते पर काम करता है — Stack वेरिएबल या गलत new[]/delete मेल पर नहीं।',
        },
        howToFix: {
          en: 'Only call delete / delete[] / free() on Heap pointers returned by new, new[], malloc, or calloc, matching new[] with delete[].',
          hi: 'केवल new, new[], malloc या calloc से मिले Heap पॉइंटर को ही free करें, और new[] के लिए delete[] उपयोग करें।',
        },
      };
    }

    return {
      diagnosticId: d.id,
      line: d.line,
      category: 'runtime',
      severity: d.severity,
      title: d.title,
      whereOccurred,
      whatWentWrong: {
        en: d.message,
        hi: `लाइन ${d.line} पर रनटाइम त्रुटि: ${d.message}`,
      },
      whyHappened: {
        en: 'An operation failed at runtime (for example: undefined variable, null access, out-of-bounds index, immutable tuple edit, or division by zero).',
        hi: 'प्रोग्राम चलते समय कोई अमान्य कार्य हुआ (जैसे: अपरिभाषित वेरिएबल, null पर एक्सेस, गलत इंडेक्स, या 0 से भाग)।',
      },
      howToFix: {
        en: 'Inspect the highlighted line and Variable Watch right before this step to see which variable held an unexpected value.',
        hi: 'इस चरण से ठीक पहले Variable Watch और हाइलाइट की गई लाइन देखें ताकि पता चले किस वेरिएबल में गलत मान था।',
      },
    };
  });

  // Also include unsupported interpreter constructs transparently
  if (unsupported.length > 0) {
    for (const item of unsupported) {
      if (!syntaxErrorLines.has(item.line)) {
        results.push(item);
      }
    }
  }

  return results;
}
