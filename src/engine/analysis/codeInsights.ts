import {
  CodeSummaryReport,
  ComplexityReport,
  ConceptTag,
  LanguageId,
  LearningPathStep,
  QualityTip,
  VisualizerFrame,
} from '../types';
import { explainCodeLines } from './lineExplainer';

export function detectConcepts(source: string, language: LanguageId): ConceptTag[] {
  const tags: ConceptTag[] = [];
  const add = (id: string, name: string, level: ConceptTag['level'], en: string, hi: string) => {
    if (!tags.some((t) => t.id === id)) {
      tags.push({ id, name, level, description: { en, hi } });
    }
  };

  if (language === 'htmlcss') {
    if (/<[a-zA-Z]/.test(source)) {
      add('dom-tree', 'DOM Hierarchy', 'Beginner', 'Nested HTML elements forming a tree structure.', 'नेस्टेड HTML टैग्स जो DOM ट्री बनाते हैं।');
    }
    if (/<style|margin|padding|border/.test(source)) {
      add('box-model', 'CSS Box Model', 'Beginner', 'Margin, border, padding, and content layers.', 'Margin, Border, Padding और Content परतें।');
    }
    if (/display\s*:\s*flex/.test(source)) {
      add('flexbox', 'Flexbox Layout', 'Intermediate', '1D flexible row/column alignment.', 'एक-आयामी फ्लेक्सिबल लेआउट।');
    }
    if (/display\s*:\s*grid/.test(source)) {
      add('css-grid', 'CSS Grid', 'Intermediate', '2D row and column grid layout.', 'दो-आयामी ग्रिड लेआउट।');
    }
    if (/position\s*:\s*(relative|absolute|fixed)/.test(source)) {
      add('positioning', 'CSS Positioning', 'Intermediate', 'Custom element placement beyond normal flow.', 'सामान्य फ़्लो से हटकर पोजीशनिंग।');
    }
    return tags;
  }

  if (/(=|\bint\b|\bdouble\b|\bfloat\b|\bchar\b|\bbool\b|\blet\b|\bconst\b|\bvar\b|\bString\b)/.test(source)) {
    add('variables', 'Variables & Types', 'Beginner', 'Named storage slots holding typed or dynamic values.', 'डेटा रखने के लिए नाम वाले स्टोरेज स्लॉट।');
  }

  if (/\b(if|elif|else)\b/.test(source)) {
    add('conditionals', 'Conditionals (if/else)', 'Beginner', 'Branching decisions based on boolean conditions.', 'शर्त (True/False) के आधार पर निर्णय लेना।');
  }

  if (/\b(for|while)\b/.test(source)) {
    add('loops', 'Loops', 'Beginner', 'Repeating a block of code multiple times.', 'कोड को बार-बार दोहराना।');
  }

  if (/(\[.*\]|\bnew\s+\w+\[|int\[\]|dict|\{[^}]*:|\([^,)]+,[^)]*\))/.test(source)) {
    add('collections', 'Arrays / Lists / Maps', 'Beginner', 'Storing multiple values in indexed or key-value structures.', 'एक साथ कई मानों को लिस्ट, ऐरे या डिक्शनरी में रखना।');
  }

  const fnMatches = Array.from(
    source.matchAll(/\b(?:def|function|void|int|double|boolean|String)\s+([a-zA-Z_]\w*)\s*\(/g)
  ).map((m) => m[1]);
  const allFns = fnMatches.filter((n) => n !== 'if' && n !== 'for' && n !== 'while' && n !== 'switch');
  const userFns = allFns.filter((n) => n !== 'main');
  if (allFns.length > 0) {
    add('functions', 'Functions & Stack Frames', 'Intermediate', 'Reusable blocks that push/pop stack frames when called.', 'दोबारा इस्तेमाल होने वाले फ़ंक्शन जो कॉल स्टैक पर फ़्रेम बनाते हैं।');
  }

  for (const fn of userFns) {
    const callCount = (source.match(new RegExp(`\\b${fn}\\s*\\(`, 'g')) ?? []).length;
    if (callCount >= 2) {
      add('recursion', 'Recursion', 'Intermediate', 'A function calling itself until reaching a base case.', 'जब कोई फ़ंक्शन बेस केस तक खुद को कॉल करता है।');
      break;
    }
  }

  if (language === 'cpp' && /(\*|&|nullptr|NULL|malloc|free|new\s+|delete)/.test(source)) {
    add('pointers', 'Pointers & References', 'Intermediate', 'Storing and dereferencing raw memory addresses.', 'मेमोरी पते रखना और * से मान पढ़ना/बदलना।');
    if (/\b(new\s+|malloc|calloc|delete|free)\b/.test(source)) {
      add('heap-memory', 'Manual Heap Management', 'Advanced', 'Allocating and freeing dynamic heap blocks safely.', 'Heap मेमोरी को खुद आवंटित और मुक्त करना।');
    }
    if (/\*\*/.test(source)) {
      add('double-pointers', 'Multi-level Pointers (int**)', 'Advanced', 'Pointers pointing to other pointers.', 'एक पॉइंटर जो दूसरे पॉइंटर का पता रखता है।');
    }
  }

  if ((language === 'python' || language === 'java' || language === 'javascript') && /(\[|\{|new\s+)/.test(source)) {
    add('object-refs', 'Object References & Aliasing', 'Intermediate', 'Multiple variables pointing to the same heap object.', 'एक ही Heap ऑब्जेक्ट की ओर इशारा करने वाले कई रेफरेंस।');
  }

  if (language === 'java' && /\bclass\b/.test(source)) {
    add('oop', 'Classes & Objects (OOP)', 'Intermediate', 'Defining classes and instantiating objects with fields.', 'क्लास और ऑब्जेक्ट इंस्टेंस बनाना।');
  }

  if (language === 'javascript' && /function\s+\w+\s*\([^)]*\)\s*\{[\s\S]*return\s+function/.test(source)) {
    add('closures', 'Closures & Lexical Scope', 'Advanced', 'Inner functions preserving outer variables on the Heap.', 'बाहरी फ़ंक्शन के लौटने के बाद भी उसके वेरिएबल्स को याद रखना।');
  }

  return tags;
}

export function buildMiniLearningPath(
  concepts: ConceptTag[],
  completedTopicIds: string[] = []
): LearningPathStep[] {
  const presentIds = new Set(concepts.map((c) => c.id));
  const doneSet = new Set(completedTopicIds);
  const curriculum: { level: LearningPathStep['level']; id: string; topic: string; en: string; hi: string }[] = [
    { level: 'Beginner', id: 'variables', topic: 'Variables & Data Types', en: 'Store values in named memory slots.', hi: 'नाम वाले मेमोरी स्लॉट में मान रखना।' },
    { level: 'Beginner', id: 'conditionals', topic: 'Conditionals & Loops', en: 'Control program decisions and repetition.', hi: 'शर्तों और लूप से प्रोग्राम का बहाव नियंत्रित करना।' },
    { level: 'Beginner', id: 'collections', topic: 'Arrays, Lists & Dictionaries', en: 'Organize collections of data in memory.', hi: 'डेटा के समूह को लिस्ट, ऐरे या डिक्शनरी में रखना।' },
    { level: 'Intermediate', id: 'functions', topic: 'Functions & Call Stack', en: 'Trace how stack frames push and pop.', hi: 'कॉल स्टैक पर फ़्रेम बनना और हटना समझना।' },
    { level: 'Intermediate', id: 'object-refs', topic: 'References, Pointers & Aliasing', en: 'Understand shared references vs copies.', hi: 'शेयर किए गए रेफरेंस और कॉपी का अंतर समझना।' },
    { level: 'Intermediate', id: 'recursion', topic: 'Recursion & Base Cases', en: 'Solve self-similar problems on the stack.', hi: 'रिकर्शन और बेस केस को स्टैक पर समझना।' },
    { level: 'Advanced', id: 'heap-memory', topic: 'Manual Heap, Leaks & Closures', en: 'Master dynamic lifetimes and avoid memory bugs.', hi: 'डायनामिक मेमोरी लाइफटाइम और लीक से बचाव सीखना।' },
  ];

  let pickedNext = false;
  return curriculum.map((item) => {
    const inCode =
      doneSet.has(item.id) ||
      presentIds.has(item.id) ||
      (item.id === 'object-refs' && presentIds.has('pointers')) ||
      (item.id === 'heap-memory' && presentIds.has('closures'));

    if (inCode) {
      return {
        id: item.id,
        level: item.level,
        topic: item.topic,
        status: 'completed-in-code',
        reason: { en: `Practiced / mastered: ${item.en}`, hi: `पूर्ण / प्रयुक्त: ${item.hi}` },
      };
    }
    if (!pickedNext) {
      pickedNext = true;
      return {
        id: item.id,
        level: item.level,
        topic: item.topic,
        status: 'recommended-next',
        reason: { en: `Recommended next step: ${item.en}`, hi: `अगला सुझाया गया विषय: ${item.hi}` },
      };
    }
    return {
      id: item.id,
      level: item.level,
      topic: item.topic,
      status: 'upcoming',
      reason: { en: item.en, hi: item.hi },
    };
  });
}

export function analyzeComplexity(
  source: string,
  language: LanguageId,
  hasParseError = false
): ComplexityReport {
  if (!source.trim() || hasParseError) {
    return {
      timeComplexity: 'Unknown',
      spaceComplexity: 'Unknown',
      loopCount: 0,
      maxLoopDepth: 0,
      hasRecursion: false,
      hasDynamicAllocation: false,
      confidence: 'unknown',
      reasoning: [
        {
          en: hasParseError
            ? 'Code contains a syntax error, so complexity cannot be analyzed reliably until fixed.'
            : 'Editor is empty — write code to analyze time and space complexity.',
          hi: hasParseError
            ? 'कोड में सिंटैक्स त्रुटि है, इसलिए ठीक होने तक जटिलता का सटीक अनुमान नहीं लगाया जा सकता।'
            : 'एडिटर खाली है — जटिलता जांचने के लिए कोड लिखें।',
        },
      ],
      disclaimer: {
        en: 'Unknown: Fix syntax errors or supply supported control flow before relying on Big-O estimates.',
        hi: 'अज्ञात (Unknown): सटीक Big-O देखने के लिए पहले सिंटैक्स त्रुटि ठीक करें।',
      },
    };
  }

  const hasUnsupported = explainCodeLines(source, language).some((l) => l.isUnsupported);
  if (hasUnsupported) {
    return {
      timeComplexity: 'Unknown',
      spaceComplexity: 'Unknown',
      loopCount: 0,
      maxLoopDepth: 0,
      hasRecursion: false,
      hasDynamicAllocation: false,
      confidence: 'unknown',
      reasoning: [
        {
          en: 'Contains unsupported constructs (e.g. switch, try/catch, or list comprehension), so static complexity cannot be guaranteed.',
          hi: 'कोड में असमर्थित सिंटैक्स है, इसलिए जटिलता का विश्वसनीय अनुमान संभव नहीं है।',
        },
      ],
      disclaimer: {
        en: 'Unknown: CodeRay never guesses Big-O for unsupported constructs.',
        hi: 'अज्ञात (Unknown): असमर्थित सिंटैक्स के लिए अनुमान नहीं लगाया जाता।',
      },
    };
  }

  if (language === 'htmlcss') {
    const tagCount = (source.match(/<[a-zA-Z][a-zA-Z0-9-]*/g) ?? []).length;
    return {
      timeComplexity: 'O(N) DOM nodes',
      spaceComplexity: 'O(N) DOM tree',
      loopCount: 0,
      maxLoopDepth: 0,
      hasRecursion: false,
      hasDynamicAllocation: false,
      confidence: 'approximate',
      reasoning: [
        {
          en: `Browser parses ~${tagCount} HTML element(s) and matches CSS rules against them.`,
          hi: `ब्राउज़र लगभग ${tagCount} HTML एलिमेंट्स को पार्स करके CSS नियम लागू करता है।`,
        },
      ],
      disclaimer: {
        en: 'Approximate: Browser layout complexity depends on CSS selectors, flexbox/grid passes, and viewport size.',
        hi: 'अनुमानित: ब्राउज़र लेआउट की गति CSS सेलेक्टर्स और स्क्रीन आकार पर निर्भर करती है।',
      },
    };
  }

  const lines = source.split(/\r?\n/);
  let loopCount = 0;
  let maxLoopDepth = 0;
  const loopDepthStack: number[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;

    if (language === 'python') {
      const indent = raw.search(/\S/);
      while (loopDepthStack.length > 0 && indent <= loopDepthStack[loopDepthStack.length - 1]) {
        loopDepthStack.pop();
      }
      if (/^(for|while)\b/.test(trimmed)) {
        loopCount++;
        loopDepthStack.push(indent);
        maxLoopDepth = Math.max(maxLoopDepth, loopDepthStack.length);
      }
    } else {
      if (/^(for|while)\s*\(/.test(trimmed)) {
        loopCount++;
        loopDepthStack.push(1);
        maxLoopDepth = Math.max(maxLoopDepth, loopDepthStack.length);
      }
      if (trimmed.includes('}') && loopDepthStack.length > 0 && !/^(for|while)\s*\(/.test(trimmed)) {
        loopDepthStack.pop();
      }
    }
  }

  const fnNames = Array.from(
    source.matchAll(/\b(?:def|function|void|int|double|boolean|String)\s+([a-zA-Z_]\w*)\s*\(/g)
  )
    .map((m) => m[1])
    .filter((n) => n !== 'main' && n !== 'if' && n !== 'for' && n !== 'while');

  let hasRecursion = false;
  let recursiveCallCountInBody = 0;
  for (const fn of fnNames) {
    const matches = source.match(new RegExp(`\\b${fn}\\s*\\(`, 'g')) ?? [];
    if (matches.length >= 2) {
      hasRecursion = true;
      recursiveCallCountInBody = Math.max(recursiveCallCountInBody, matches.length - 2);
    }
  }

  const hasDynamicAllocation = /\b(new\s+|malloc|calloc|append|push)\b/.test(source) || /\[.*\]/.test(source);
  const hasWhile = /\bwhile\b/.test(source);

  let timeComplexity = 'O(1)';
  if (hasRecursion) {
    timeComplexity = recursiveCallCountInBody >= 2 ? 'O(2^n) (approx)' : 'O(n) (recursive)';
  } else if (maxLoopDepth >= 3) {
    timeComplexity = `O(n^${maxLoopDepth})`;
  } else if (maxLoopDepth === 2) {
    timeComplexity = 'O(n²)';
  } else if (maxLoopDepth === 1) {
    timeComplexity = 'O(n)';
  }

  let spaceComplexity = 'O(1)';
  if (hasRecursion) {
    spaceComplexity = 'O(n) call stack';
  } else if (hasDynamicAllocation) {
    spaceComplexity = 'O(n) heap / array';
  }

  const confidence: ComplexityReport['confidence'] =
    !hasWhile && !hasRecursion && maxLoopDepth <= 2 ? 'exact' : 'approximate';

  const reasoning: ComplexityReport['reasoning'] = [];
  if (loopCount === 0 && !hasRecursion) {
    reasoning.push({
      en: 'No loops or recursive calls detected — statements execute sequentially in constant time O(1).',
      hi: 'कोई लूप या रिकर्शन नहीं मिला — सभी लाइनें क्रम से स्थिर समय O(1) में चलती हैं।',
    });
  }
  if (loopCount > 0) {
    reasoning.push({
      en: `Detected ${loopCount} loop(s) with maximum nesting depth ${maxLoopDepth}.`,
      hi: `कोड में ${loopCount} लूप मिले, जिनकी अधिकतम नेस्टिंग गहराई ${maxLoopDepth} है।`,
    });
  }
  if (hasRecursion) {
    reasoning.push({
      en: 'Detected recursive self-calls, which consume O(depth) stack frames in memory.',
      hi: 'फ़ंक्शन खुद को दोबारा कॉल (Recursion) कर रहा है, जिससे कॉल स्टैक में O(depth) मेमोरी लगती है।',
    });
  }
  if (hasDynamicAllocation) {
    reasoning.push({
      en: 'Allocates dynamic arrays, lists, or heap objects whose size scales space usage.',
      hi: 'डायनामिक ऐरे, लिस्ट या Heap ऑब्जेक्ट का उपयोग हो रहा है जो मेमोरी उपयोग बढ़ाता है।',
    });
  }

  return {
    timeComplexity,
    spaceComplexity,
    loopCount,
    maxLoopDepth,
    hasRecursion,
    hasDynamicAllocation,
    confidence,
    reasoning,
    disclaimer: {
      en:
        confidence === 'approximate'
          ? 'Approximate: Actual Big-O depends on runtime loop conditions, recursion branching, or data size.'
          : 'Exact (for current static structure): Sequential/bounded loop depth with no unknown dynamic branches.',
      hi:
        confidence === 'approximate'
          ? 'अनुमानित (Approximate): वास्तविक Big-O इनपुट आकार या लूप रुकने की शर्त पर निर्भर करता है।'
          : 'सटीक (Exact): मौजूदा स्थिर कोड संरचना में कोई अनिश्चित लूप या रिकर्शन नहीं है।',
    },
  };
}

export function analyzeCodeSummary(
  source: string,
  language: LanguageId,
  frames: VisualizerFrame[]
): CodeSummaryReport {
  const concepts = detectConcepts(source, language);
  const lastFrame = frames[frames.length - 1];

  const mainFunctions = Array.from(
    source.matchAll(/\b(?:def|function|void|int|double|boolean|String)\s+([a-zA-Z_]\w*)\s*\(/g)
  )
    .map((m) => m[1])
    .filter((n) => !['if', 'for', 'while', 'switch'].includes(n));

  const uniqueFns = Array.from(new Set(mainFunctions));

  const inputs: string[] = [];
  if (/\b(cin|scanf|input\s*\(|Scanner)\b/.test(source)) {
    inputs.push('Interactive stream input');
  } else {
    const paramMatches = Array.from(
      source.matchAll(/\b(?:def|function|static\s+\w+|void)\s+\w+\s*\(([^)]+)\)/g)
    )
      .map((m) => m[1].trim())
      .filter((p) => p && p !== 'String[] args');
    if (paramMatches.length > 0) {
      inputs.push(`Function parameters (${paramMatches[0]}) & literal values`);
    } else {
      inputs.push('Initial literals & variables defined in source');
    }
  }

  const outputs = lastFrame?.stdoutText
    ? lastFrame.stdoutText
        .trim()
        .split('\n')
        .filter(Boolean)
        .slice(0, 5)
    : language === 'htmlcss'
      ? ['Live rendered HTML & CSS Box Model in sandboxed iframe']
      : ['No console output produced'];

  const importantLogic: CodeSummaryReport['importantLogic'] = [];
  if (concepts.some((c) => c.id === 'pointers' || c.id === 'heap-memory')) {
    importantLogic.push({
      en: 'Demonstrates pointer indirection and Heap lifecycle (allocation, mutation, and cleanup/bugs).',
      hi: 'पॉइंटर के पते, मान बदलने और Heap मेमोरी (बनाना व free करना) को दर्शाता है।',
    });
  }
  if (concepts.some((c) => c.id === 'object-refs')) {
    importantLogic.push({
      en: 'Demonstrates how variables hold references to shared Heap objects vs. creating separate copies.',
      hi: 'दिखाता है कि वेरिएबल एक ही Heap ऑब्जेक्ट का रेफरेंस कैसे साझा करते हैं।',
    });
  }
  if (concepts.some((c) => c.id === 'recursion')) {
    importantLogic.push({
      en: 'Uses recursive function calls that stack frames until the base condition returns.',
      hi: 'रिकर्सिव कॉल का उपयोग करता है जो बेस केस मिलने तक स्टैक फ़्रेम जोड़ता है।',
    });
  }
  if (concepts.some((c) => c.id === 'closures')) {
    importantLogic.push({
      en: 'Captures outer variables inside a Heap Closure Scope so state persists across calls.',
      hi: 'बाहरी वेरिएबल को Heap Closure Scope में सुरक्षित रखता है ताकि अगली कॉल में भी मान बना रहे।',
    });
  }
  if (importantLogic.length === 0) {
    importantLogic.push({
      en: 'Executes statements step-by-step from top to bottom and updates memory state.',
      hi: 'ऊपर से नीचे तक एक-एक करके स्टेटमेंट चलाता है और मेमोरी अपडेट करता है।',
    });
  }

  const purpose =
    language === 'htmlcss'
      ? {
          en: 'Defines structured HTML elements and CSS rules rendered live in a sandboxed browser preview.',
          hi: 'HTML संरचना और CSS स्टाइलिंग को परिभाषित करता है जिसे लाइव प्रीव्यू और बॉक्स मॉडल में देखा जा सकता है।',
        }
      : {
          en: `Demonstrates ${concepts.slice(0, 3).map((c) => c.name).join(', ') || 'core execution flow'} in ${language.toUpperCase()}.`,
          hi: `${language.toUpperCase()} में ${concepts.slice(0, 3).map((c) => c.name).join(', ') || 'प्रोग्राम निष्पादन'} को दर्शाता है।`,
        };

  return {
    purpose,
    mainFunctions: uniqueFns.length > 0 ? uniqueFns.map((f) => `${f}()`) : [language === 'htmlcss' ? 'DOM Document' : 'Global Top-Level'],
    inputs,
    outputs,
    importantLogic,
    conceptsUsed: concepts.map((c) => c.name),
  };
}

export function generateQualityTips(
  source: string,
  language: LanguageId,
  frames: VisualizerFrame[] = []
): QualityTip[] {
  const tips: QualityTip[] = [];
  const lines = source.split(/\r?\n/);
  const lastFrame = frames[frames.length - 1];

  // Definite issues derived from actual runtime diagnostics
  if (lastFrame) {
    const leaks = lastFrame.heapBlocks.filter((b) => b.status === 'LEAKED');
    if (leaks.length > 0) {
      tips.push({
        id: 'def-leak',
        kind: 'definite-issue',
        category: 'possible-bug',
        title: `Definite Memory Leak (${leaks.length} block${leaks.length > 1 ? 's' : ''})`,
        suggestion: {
          en: `Heap block(s) at ${leaks.map((l) => l.address).join(', ')} remained unfreed. Add delete/free() on every allocation path.`,
          hi: `${leaks.map((l) => l.address).join(', ')} पर Heap ब्लॉक free नहीं किए गए। हर आवंटन के लिए delete/free() जोड़ें।`,
        },
      });
    }
    if (lastFrame.diagnostics.some((d) => d.code === 'DANGLING_POINTER')) {
      tips.push({
        id: 'def-dangling',
        kind: 'definite-issue',
        category: 'possible-bug',
        title: 'Definite Dangling Pointer Risk',
        suggestion: {
          en: 'A pointer still holds a freed address. Resetting it to nullptr/NULL immediately after delete/free prevents Use-After-Free.',
          hi: 'एक पॉइंटर में अभी भी free हो चुका पता है। delete/free के तुरंत बाद उसे nullptr/NULL सेट करें।',
        },
      });
    }
  }

  if (language === 'cpp') {
    if (/\b(delete|free)\b/.test(source) && !/(nullptr|NULL)/.test(source)) {
      tips.push({
        id: 'cpp-null-after-free',
        kind: 'optional-improvement',
        category: 'possible-bug',
        title: 'Nullify pointers after delete / free()',
        suggestion: {
          en: 'Always assign `ptr = nullptr;` (or `NULL` in C) immediately after freeing memory to prevent Use-After-Free bugs.',
          hi: 'मेमोरी free/delete करने के तुरंत बाद `ptr = nullptr;` सेट करें ताकि Use-After-Free बग न हो।',
        },
      });
    }
    if (/\bnew\s+/.test(source)) {
      tips.push({
        id: 'cpp-modern-raii',
        kind: 'optional-improvement',
        category: 'maintainability',
        title: 'Consider smart pointers in production C++',
        suggestion: {
          en: 'Raw `new`/`delete` is great for learning memory internals; in real C++ projects, prefer `std::unique_ptr` or `std::vector` to avoid manual leaks.',
          hi: 'मेमोरी समझने के लिए `new`/`delete` बढ़िया हैं; बड़े C++ प्रोजेक्ट में `std::unique_ptr` या `std::vector` लीक से बचाते हैं।',
        },
      });
    }
    if (/\bmalloc\s*\(/.test(source)) {
      tips.push({
        id: 'cpp-check-malloc',
        kind: 'optional-improvement',
        category: 'maintainability',
        title: 'Validate malloc() allocations',
        suggestion: {
          en: 'In production C code, check `if (ptr == NULL)` after calling `malloc()` before writing to the memory.',
          hi: 'प्रोडक्शन C कोड में `malloc()` के बाद `if (ptr == NULL)` की जांच करना अच्छी आदत है।',
        },
      });
    }
  }

  const declMatches = Array.from(
    source.matchAll(/\b(?:let|const|var|int|double|float)\s+([a-zA-Z_]\w*)\b/g)
  ).map((m) => m[1]);
  const shortVars = declMatches.filter((v) => v.length === 1 && !['i', 'j', 'k', 'n', 'x', 'y', 'a', 'b', 'p'].includes(v));
  if (shortVars.length > 0) {
    tips.push({
      id: 'naming-descriptive',
      kind: 'optional-improvement',
      category: 'naming',
      title: 'Use descriptive variable names',
      suggestion: {
        en: `Consider renaming single-letter variable(s) (${shortVars.join(', ')}) to meaningful names like \`count\` or \`total\`.`,
        hi: `एक-अक्षर वाले वेरिएबल (${shortVars.join(', ')}) के बजाय \`count\` या \`total\` जैसे स्पष्ट नाम चुनें।`,
      },
    });
  }

  const longLineIdx = lines.findIndex((l) => l.length > 90);
  if (longLineIdx !== -1) {
    tips.push({
      id: 'readability-length',
      line: longLineIdx + 1,
      kind: 'optional-improvement',
      category: 'readability',
      title: 'Break up long lines',
      suggestion: {
        en: `Line ${longLineIdx + 1} is over 90 characters. Splitting complex expressions improves readability.`,
        hi: `लाइन ${longLineIdx + 1} काफी लंबी है। बड़े एक्सप्रेशन को छोटे हिस्सों में बाँटने से कोड पढ़ना आसान होता है।`,
      },
    });
  }

  const trimmedNonEmpty = lines.map((l) => l.trim()).filter((l) => l.length > 12 && !l.startsWith('//') && !l.startsWith('#'));
  const seen = new Set<string>();
  let dupLine: string | null = null;
  for (const l of trimmedNonEmpty) {
    if (seen.has(l)) {
      dupLine = l;
      break;
    }
    seen.add(l);
  }
  if (dupLine) {
    tips.push({
      id: 'duplication-helper',
      kind: 'optional-improvement',
      category: 'duplication',
      title: 'Avoid repeated identical statements',
      suggestion: {
        en: `Statement \`${dupLine}\` appears multiple times — consider extracting a helper function or loop if it grows.`,
        hi: `कथन \`${dupLine}\` एक से ज़्यादा बार आया है — ज़रूरत पड़ने पर इसे लूप या फ़ंक्शन में बदल सकते हैं।`,
      },
    });
  }

  if (tips.length === 0) {
    tips.push({
      id: 'clean-code',
      kind: 'optional-improvement',
      category: 'organization',
      title: 'Clean & readable structure',
      suggestion: {
        en: 'Good job! Your snippet is concise, cleanly indented, and follows clear organization.',
        hi: 'बहुत बढ़िया! आपका कोड साफ-सुथरा, व्यवस्थित और पढ़ने में आसान है।',
      },
    });
  }

  return tips;
}
