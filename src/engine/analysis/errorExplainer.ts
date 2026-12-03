import { Diagnostic, ErrorExplanation, LanguageId } from '../types';
import { explainCodeLines } from './lineExplainer';

export function explainDiagnostics(
  diagnostics: Diagnostic[],
  source: string,
  language: LanguageId
): ErrorExplanation[] {
  const lines = source.split(/\r?\n/);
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
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'logical',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: d.message,
          hi: `लाइन ${d.line} पर मेमोरी लीक हुई: Heap मेमोरी बिना free/delete किए अनाथ हो गई।`,
        },
        whyHappened: {
          en: 'Dynamic Heap memory stays allocated until explicitly freed. When the last pointer holding its address is overwritten or goes out of scope, the program can no longer free it.',
          hi: 'Heap मेमोरी अपने आप साफ नहीं होती। जब उसका पता रखने वाला आख़िरी पॉइंटर बदल जाता है या स्कोप से बाहर चला जाता है, तो वह मेमोरी हमेशा के लिए फँस जाती है।',
        },
        howToFix: {
          en: 'Call delete / delete[] (or free() in C) before reassigning the pointer or exiting the scope/function.',
          hi: 'पॉइंटर को बदलने या फ़ंक्शन/ब्लॉक से बाहर निकलने से पहले delete / delete[] (या C में free()) ज़रूर कॉल करें।',
        },
      };
    }

    if (d.code === 'DANGLING_POINTER') {
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'logical',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: d.message,
          hi: `लाइन ${d.line} पर Dangling Pointer: पॉइंटर अभी भी पुरानी FREED मेमोरी की ओर इशारा कर रहा है।`,
        },
        whyHappened: {
          en: 'delete or free() releases the Heap block, but it does NOT erase the address stored inside pointer variables.',
          hi: 'delete या free() Heap की जगह खाली कर देता है, लेकिन पॉइंटर के अंदर लिखा पुराना पता अपने आप नहीं मिटता।',
        },
        howToFix: {
          en: `Set ${d.relatedVar ?? 'the pointer'} = nullptr; (or NULL in C) immediately after freeing it.`,
          hi: `मेमोरी free करने के तुरंत बाद ${d.relatedVar ?? 'पॉइंटर'} = nullptr; (या NULL) सेट करें।`,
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

    if (d.code === 'DOUBLE_FREE' || d.code === 'INVALID_DELETE') {
      return {
        diagnosticId: d.id,
        line: d.line,
        category: 'runtime',
        severity: d.severity,
        title: d.title,
        whereOccurred,
        whatWentWrong: {
          en: d.message,
          hi: `लाइन ${d.line} पर अमान्य free/delete: एक ही ब्लॉक को दोबारा free करने या Stack मेमोरी free करने की कोशिश हुई।`,
        },
        whyHappened: {
          en: 'Each Heap allocation can only be freed once, and Stack variables are managed automatically (never freed manually).',
          hi: 'Heap मेमोरी को केवल एक बार ही free किया जा सकता है, और Stack वेरिएबल्स को मैन्युअल रूप से free नहीं किया जाता।',
        },
        howToFix: {
          en: 'Set pointers to nullptr after freeing, match new[] with delete[], and only free Heap pointers.',
          hi: 'free करने के बाद पॉइंटर को nullptr करें, new[] के साथ delete[] इस्तेमाल करें, और सिर्फ Heap पॉइंटर ही free करें।',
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
  if (source.trim().length > 0) {
    const lineExps = explainCodeLines(source, language);
    for (const le of lineExps) {
      if (le.isUnsupported && !syntaxErrorLines.has(le.line)) {
        results.push({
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

  return results;
}
