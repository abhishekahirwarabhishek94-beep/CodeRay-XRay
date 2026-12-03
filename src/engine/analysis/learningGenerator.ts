import {
  ComparisonResult,
  GlossaryEntry,
  LanguageId,
  LocalizedText,
  QuizQuestion,
  VisualizerFrame,
  VisualizerTraceResult,
} from '../types';
import { analyzeComplexity, detectConcepts } from './codeInsights';
import { explainCodeLines } from './lineExplainer';

export const CODE_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Variable',
    category: 'Fundamentals',
    shortDef: {
      en: 'A named container in memory that stores a value such as a number, text, or reference.',
      hi: 'मेमोरी में एक नाम वाला स्थान जो संख्या, टेक्स्ट या रेफरेंस को संभालकर रखता है।',
    },
    example: 'int x = 10; // or x = 10 in Python',
    languages: ['cpp', 'python', 'java', 'javascript'],
    matchPattern: '(=|\\bint\\b|\\blet\\b|\\bconst\\b|\\bvar\\b)',
  },
  {
    term: 'Array / List',
    category: 'Data Structures',
    shortDef: {
      en: 'An ordered collection of elements stored at consecutive indices (0, 1, 2...).',
      hi: 'क्रम से रखे गए मानों का समूह जिन्हें इंडेक्स (0, 1, 2...) से पढ़ा जाता है।',
    },
    example: 'int arr[3] = {10, 20, 30}; // or [10, 20, 30]',
    languages: ['cpp', 'python', 'java', 'javascript'],
    matchPattern: '(\\[|\\bnew\\s+\\w+\\[)',
  },
  {
    term: 'Loop',
    category: 'Control Flow',
    shortDef: {
      en: 'A control structure (for / while) that repeats a block of code while a condition remains true.',
      hi: 'एक नियंत्रण संरचना (for / while) जो शर्त सही रहने तक कोड को बार-बार चलाती है।',
    },
    example: 'for (int i = 0; i < 3; i++) { ... }',
    languages: ['cpp', 'python', 'java', 'javascript'],
    matchPattern: '\\b(for|while)\\b',
  },
  {
    term: 'Function',
    category: 'Modularity',
    shortDef: {
      en: 'A reusable named block of code that gets its own Stack Frame when invoked.',
      hi: 'दोबारा इस्तेमाल होने वाला कोड ब्लॉक जिसे कॉल करने पर अपना अलग Stack Frame मिलता है।',
    },
    example: 'def add(a, b): return a + b',
    languages: ['cpp', 'python', 'java', 'javascript'],
    matchPattern: '\\b(def|function|void|int\\s+main|static)\\b',
  },
  {
    term: 'Recursion',
    category: 'Control Flow',
    shortDef: {
      en: 'A technique where a function calls itself with a smaller input until hitting a base case.',
      hi: 'जब कोई फ़ंक्शन छोटे इनपुट के साथ खुद को बार-बार कॉल करे जब तक बेस केस न आ जाए।',
    },
    example: 'def fact(n): return 1 if n<=1 else n*fact(n-1)',
    languages: ['cpp', 'python', 'java', 'javascript'],
  },
  {
    term: 'Stack Memory',
    category: 'Memory',
    shortDef: {
      en: 'Fast LIFO (Last-In, First-Out) memory storing function frames and local variables automatically.',
      hi: 'तेज़ LIFO मेमोरी जो फ़ंक्शन फ़्रेम और लोकल वेरिएबल को अपने आप संभालती है।',
    },
    example: 'int x = 10;',
    languages: ['cpp', 'python', 'java', 'javascript'],
    matchPattern: '.',
  },
  {
    term: 'Heap Memory',
    category: 'Memory',
    shortDef: {
      en: 'Dynamic memory pool where objects/blocks live until freed (C/C++) or garbage-collected (Python/Java/JS).',
      hi: 'डायनामिक मेमोरी जहाँ ऑब्जेक्ट या ब्लॉक तब तक रहते हैं जब तक उन्हें free या garbage-collect न किया जाए।',
    },
    example: 'int* p = new int(42);',
    languages: ['cpp', 'python', 'java', 'javascript'],
    matchPattern: '(\\bnew\\s+|\\bmalloc\\b|\\bcalloc\\b|\\[|\\{)',
  },
  {
    term: 'Pointer (*)',
    category: 'C / C++',
    shortDef: {
      en: 'A variable that stores the hexadecimal memory address of another variable or heap block.',
      hi: 'एक ऐसा वेरिएबल जो किसी दूसरे वेरिएबल या Heap ब्लॉक का मेमोरी पता (Address) रखता है।',
    },
    example: 'int* p = &x; *p = 25;',
    languages: ['cpp'],
    matchPattern: '(\\*|&|nullptr|NULL)',
  },
  {
    term: 'Reference (&)',
    category: 'Memory',
    shortDef: {
      en: 'An alias (C++) or object link (Python/Java/JS) pointing directly to an existing target in memory.',
      hi: 'मेमोरी में मौजूद किसी ऑब्जेक्ट या वेरिएबल का दूसरा नाम या सीधा लिंक।',
    },
    example: 'int& ref = x; // or b = a in Python',
    languages: ['cpp', 'python', 'java', 'javascript'],
    matchPattern: '(&|\\bnew\\s+|=\\s*[a-zA-Z_])',
  },
  {
    term: 'Object',
    category: 'Heap Data',
    shortDef: {
      en: 'A structured Heap entity holding fields, properties, or key-value/indexed data.',
      hi: 'Heap में बना एक डेटा ढाँचा जिसमें गुण (fields/properties) या मान सुरक्षित रहते हैं।',
    },
    example: 'const user = { name: "Grace", score: 80 };',
    languages: ['python', 'java', 'javascript'],
    matchPattern: '(\\{|\\bnew\\s+|\\bdict\\b)',
  },
  {
    term: 'Class',
    category: 'OOP',
    shortDef: {
      en: 'A blueprint defining fields and methods used to construct object instances on the Heap.',
      hi: 'ऑब्जेक्ट बनाने का खाका (Blueprint) जिसमें फ़ील्ड्स और मेथड्स परिभाषित होते हैं।',
    },
    example: 'class Box { int value; }',
    languages: ['java'],
    matchPattern: '\\bclass\\b',
  },
  {
    term: 'Memory Leak',
    category: 'Bug',
    shortDef: {
      en: 'Allocated Heap memory that is no longer referenced by any pointer and was never freed.',
      hi: 'Heap की वह मेमोरी जिसे free नहीं किया गया और अब उस तक पहुँचने का कोई पॉइंटर नहीं बचा।',
    },
    example: 'int* p = new int(5); p = nullptr;',
    languages: ['cpp'],
    matchPattern: '(\\bnew\\s+|\\bmalloc\\b)',
  },
  {
    term: 'Dangling Pointer',
    category: 'Bug',
    shortDef: {
      en: 'A pointer still holding an old address whose Heap block was already freed or Stack variable popped.',
      hi: 'ऐसा पॉइंटर जो अभी भी उस मेमोरी का पता रखता है जिसे पहले ही free किया जा चुका है।',
    },
    example: 'delete p; // p is dangling until p = nullptr;',
    languages: ['cpp'],
    matchPattern: '(\\bdelete\\b|\\bfree\\s*\\()',
  },
  {
    term: 'Closure',
    category: 'JavaScript',
    shortDef: {
      en: 'A function bundled with its outer lexical variables preserved on the Heap after the outer function returns.',
      hi: 'एक फ़ंक्शन जो अपने बाहरी फ़ंक्शन के वेरिएबल्स को Heap पर याद रखता है।',
    },
    example: 'return function inc() { count++; }',
    languages: ['javascript'],
    matchPattern: 'return\\s+function',
  },
  {
    term: 'String Pool',
    category: 'Java',
    shortDef: {
      en: 'Special JVM Heap region that reuses identical string literals so s1 == s2 points to the same object.',
      hi: 'Java Heap का विशेष हिस्सा जहाँ एक जैसे String literals एक ही ऑब्जेक्ट साझा करते हैं।',
    },
    example: 'String s1 = "Hi"; String s2 = "Hi";',
    languages: ['java'],
    matchPattern: '\\bString\\b',
  },
  {
    term: 'DOM',
    category: 'HTML / CSS',
    shortDef: {
      en: 'Document Object Model — the browser tree of HTML elements built from markup.',
      hi: 'Document Object Model — HTML टैग्स से बनने वाला ब्राउज़र का एलिमेंट ट्री।',
    },
    example: '<section class="deck"><article>Card</article></section>',
    languages: ['htmlcss'],
    matchPattern: '<[a-zA-Z]',
  },
  {
    term: 'CSS Box Model',
    category: 'HTML / CSS',
    shortDef: {
      en: 'Every rendered element box consists of Content, Padding, Border, and Margin layers.',
      hi: 'ब्राउज़र में हर एलिमेंट Content, Padding, Border और Margin की चार परतों से बनता है।',
    },
    example: 'padding: 16px; border: 2px solid #38BDF8;',
    languages: ['htmlcss'],
    matchPattern: '(margin|padding|border|style)',
  },
];

export function detectRelevantGlossaryTerms(source: string, language: LanguageId): GlossaryEntry[] {
  const concepts = detectConcepts(source, language);
  const hasRecursion = concepts.some((c) => c.id === 'recursion');
  return CODE_GLOSSARY.filter((entry) => {
    if (!entry.languages.includes(language)) return false;
    if (entry.term === 'Recursion') return hasRecursion;
    if (!entry.matchPattern) return false;
    return new RegExp(entry.matchPattern).test(source);
  });
}

export function generateLearningQuestions(
  source: string,
  language: LanguageId,
  frames: VisualizerFrame[]
): QuizQuestion[] {
  const questions: QuizQuestion[] = [];
  const concepts = detectConcepts(source, language);
  const lastFrame = frames[frames.length - 1];
  const actualOut = lastFrame?.stdoutText.trim() ?? '';

  // 1. Beginner Concept Question
  questions.push({
    id: 'q-beginner-stack',
    kind: 'concept',
    difficulty: 'Beginner',
    prompt: {
      en:
        language === 'htmlcss'
          ? 'In HTML & CSS, which layer creates empty space OUTSIDE an element’s border?'
          : 'Where are local variables and active function calls stored during program execution?',
      hi:
        language === 'htmlcss'
          ? 'HTML और CSS में कौन सी परत बॉर्डर के बाहर खाली जगह बनाती है?'
          : 'प्रोग्राम चलते समय लोकल वेरिएबल और सक्रिय फ़ंक्शन कॉल कहाँ स्टोर होते हैं?',
    },
    options:
      language === 'htmlcss'
        ? ['Margin', 'Padding', 'Content', 'Display']
        : ['Stack / Call Stack Frame', 'CSS Stylesheet', 'Hard Drive Sector', 'Browser Cookie'],
    correctAnswer: language === 'htmlcss' ? 'Margin' : 'Stack / Call Stack Frame',
    hints: [
      {
        en: language === 'htmlcss' ? 'Look at the outermost amber ring in the Box Model diagram.' : 'Check the left column of the Memory X-Ray canvas.',
        hi: language === 'htmlcss' ? 'Box Model डायग्राम में सबसे बाहरी एम्बर (amber) परत देखें।' : 'Memory X-Ray कैनवास के बाएँ कॉलम को देखें।',
      },
      {
        en: language === 'htmlcss' ? 'Order from inside out: Content -> Padding -> Border -> Margin.' : 'Local frames follow LIFO order on the Stack.',
        hi: language === 'htmlcss' ? 'अंदर से बाहर क्रम: Content -> Padding -> Border -> Margin।' : 'लोकल फ़्रेम Stack पर LIFO क्रम में बनते-हटते हैं।',
      },
    ],
    explanation: {
      en:
        language === 'htmlcss'
          ? 'Margin sits outside the border and separates neighboring elements.'
          : 'Each function call pushes a Stack Frame holding its local variables and parameters.',
      hi:
        language === 'htmlcss'
          ? 'Margin बॉर्डर के बाहर रहता है और दो एलिमेंट्स के बीच दूरी बनाता है।'
          : 'हर फ़ंक्शन कॉल अपना Stack Frame जोड़ता है जिसमें उसके लोकल वेरिएबल रहते हैं।',
    },
  });

  // 2. Dynamic Predict-the-Output question (Intermediate)
  if (language !== 'htmlcss' && actualOut) {
    const firstLine = actualOut.split('\n')[0].trim();
    questions.push({
      id: 'q-predict-output',
      kind: 'predict-output',
      difficulty: 'Intermediate',
      prompt: {
        en: `Trace the code carefully: what will be printed to Standard Output?`,
        hi: `कोड को ध्यान से ट्रेस करें: Standard Output में क्या प्रिंट होगा?`,
      },
      correctAnswer: actualOut,
      hints: [
        {
          en: `Watch Variable Watch step-by-step. Output starts with "${firstLine.slice(0, 12)}...".`,
          hi: `Variable Watch को स्टेप-दर-स्टेप देखें। आउटपुट "${firstLine.slice(0, 12)}..." से शुरू होता है।`,
        },
        {
          en: `Count ${actualOut.split('\n').length} line(s) of printed output in total.`,
          hi: `कुल ${actualOut.split('\n').length} लाइन का आउटपुट प्रिंट होगा।`,
        },
      ],
      explanation: {
        en: `Executing the Dry Run tracer yields:\n${actualOut}`,
        hi: `Dry Run चलाने पर वास्तविक आउटपुट यह मिलता है:\n${actualOut}`,
      },
    });
  }

  // 3. Language-specific Intermediate / Advanced MCQ
  if (language === 'cpp') {
    const hasFree = /\b(delete|free)\b/.test(source);
    questions.push({
      id: 'q-cpp-mem',
      kind: 'mcq',
      difficulty: hasFree ? 'Advanced' : 'Intermediate',
      prompt: {
        en: hasFree
          ? 'After calling `delete ptr;` (or `free(ptr)`), what value does `ptr` hold before you reassign it?'
          : 'In C/C++, what does the `&` operator return when placed before a variable like `&x`?',
        hi: hasFree
          ? '`delete ptr;` (या `free(ptr)`) चलाने के तुरंत बाद `ptr` में क्या रहता है?'
          : 'C/C++ में `&x` लिखने पर `&` ऑपरेटर क्या देता है?',
      },
      options: hasFree
        ? [
            'It automatically becomes nullptr',
            'It still holds the old freed Heap address (Dangling Pointer)',
            'The Stack variable ptr is deleted from memory',
            'It resets to 0x0',
          ]
        : [
            'The value stored inside x',
            'The hexadecimal memory address of x',
            'A copy of x on the Heap',
            'The size of x in bytes',
          ],
      correctAnswer: hasFree
        ? 'It still holds the old freed Heap address (Dangling Pointer)'
        : 'The hexadecimal memory address of x',
      hints: [
        {
          en: hasFree ? 'Inspect `ptr` right after the delete/free step.' : 'Inspect `p` right after `int* p = &x;`.',
          hi: hasFree ? 'delete/free वाले स्टेप के तुरंत बाद `ptr` का मान देखें।' : '`int* p = &x;` के बाद `p` के अंदर का मान देखें।',
        },
        {
          en: hasFree ? 'Freeing Heap memory does not clear Stack pointer variables.' : 'Pointers store 0x7ffee... hex addresses.',
          hi: hasFree ? 'Heap मुक्त करने से Stack पॉइंटर अपने आप nullptr नहीं होता।' : 'पॉइंटर 0x7ffee... जैसा हेक्स पता रखता है।',
        },
      ],
      explanation: {
        en: hasFree
          ? '`delete`/`free()` releases the Heap block, NOT the Stack variable holding its address. Always set `ptr = nullptr;` afterward.'
          : '`&x` is the address-of operator: it returns the memory address of `x` so a pointer can point to it.',
        hi: hasFree
          ? '`delete`/`free()` सिर्फ Heap की जगह खाली करता है, पॉइंटर में लिखा पुराना पता नहीं मिटाता। इसलिए बाद में `ptr = nullptr;` लिखें।'
          : '`&x` वेरिएबल `x` का मेमोरी पता (Address) लौटाता है।',
      },
    });
  } else if (language === 'python') {
    questions.push({
      id: 'q-py-alias',
      kind: 'mcq',
      difficulty: 'Intermediate',
      prompt: {
        en: 'If `a = [1, 2]` and `b = a`, what happens when you run `b.append(3)`?',
        hi: 'यदि `a = [1, 2]` और `b = a` है, तो `b.append(3)` चलाने पर क्या होगा?',
      },
      options: [
        'Only b changes to [1, 2, 3]',
        'Both a and b point to the same Heap list [1, 2, 3]',
        'Python raises a TypeError',
        'a becomes None',
      ],
      correctAnswer: 'Both a and b point to the same Heap list [1, 2, 3]',
      hints: [
        {
          en: 'Look at the SVG arrows from `a` and `b` in the Object Heap.',
          hi: 'Object Heap में `a` और `b` से निकलने वाले तीर (arrows) देखें।',
        },
        {
          en: 'Lists are mutable; `b = a` copies the object reference, not the elements.',
          hi: 'लिस्ट Mutable है; `b = a` से रेफरेंस कॉपी होता है, नई लिस्ट नहीं बनती।',
        },
      ],
      explanation: {
        en: 'Lists are mutable Heap objects. `b = a` shares the reference; `a.copy()` creates a separate list.',
        hi: 'लिस्ट Mutable Heap ऑब्जेक्ट है। `b = a` रेफरेंस साझा करता है; अलग कॉपी के लिए `a.copy()` इस्तेमाल करें।',
      },
    });
  } else if (language === 'java') {
    questions.push({
      id: 'q-java-ref',
      kind: 'mcq',
      difficulty: 'Advanced',
      prompt: {
        en: 'In Java, how do `==` and `.equals()` differ for `String` objects?',
        hi: 'Java में `String` ऑब्जेक्ट्स के लिए `==` और `.equals()` में क्या अंतर है?',
      },
      options: [
        '`==` compares Heap references; `.equals()` compares character contents',
        'They are completely identical',
        '`==` compares contents; `.equals()` compares memory addresses',
        'Neither works on String objects',
      ],
      correctAnswer: '`==` compares Heap references; `.equals()` compares character contents',
      hints: [
        {
          en: 'Compare String Pool literals vs `new String(...)` on the JVM Heap.',
          hi: 'String Pool और `new String(...)` से बने दो अलग Heap ऑब्जेक्ट्स देखें।',
        },
        {
          en: '`==` checks reference identity (`@0x410 == @0x420`).',
          hi: '`==` दो रेफरेंस पतों की तुलना करता है।',
        },
      ],
      explanation: {
        en: '`==` checks whether two reference variables point to the same Heap object; `.equals()` compares the text inside.',
        hi: '`==` जांचता है कि दोनों रेफरेंस एक ही Heap ऑब्जेक्ट पर हैं या नहीं, जबकि `.equals()` अंदर के अक्षरों की तुलना करता है।',
      },
    });
  } else if (language === 'javascript') {
    questions.push({
      id: 'q-js-closure',
      kind: 'mcq',
      difficulty: 'Advanced',
      prompt: {
        en: 'Where do variables captured by a JavaScript closure live after the outer function returns?',
        hi: 'बाहरी फ़ंक्शन के return होने के बाद JavaScript closure के वेरिएबल कहाँ रहते हैं?',
      },
      options: [
        'They are destroyed immediately',
        'They are preserved inside a Closure Scope on the Heap',
        'They move into HTML DOM attributes',
        'They turn into undefined',
      ],
      correctAnswer: 'They are preserved inside a Closure Scope on the Heap',
      hints: [
        {
          en: 'Watch `count` when `makeCounter()` pops off the Call Stack.',
          hi: 'देखें जब `makeCounter()` Call Stack से हटता है तब `count` कहाँ रहता है।',
        },
        {
          en: 'Returned inner functions keep a link to their Heap Closure Scope.',
          hi: 'लौटाया गया फ़ंक्शन Heap पर बने Closure Scope से जुड़ा रहता है।',
        },
      ],
      explanation: {
        en: 'JavaScript preserves captured outer bindings on the Heap so the inner function can keep updating them.',
        hi: 'JavaScript पकड़े गए वेरिएबल्स को Heap पर सुरक्षित रखता है ताकि अंदर का फ़ंक्शन उन्हें बाद में भी बदल सके।',
      },
    });
  } else {
    questions.push({
      id: 'q-html-box',
      kind: 'mcq',
      difficulty: 'Intermediate',
      prompt: {
        en: 'Which CSS Box Model layer sits directly OUTSIDE the Content and INSIDE the Border?',
        hi: 'CSS Box Model में कौन सी परत Content के ठीक बाहर और Border के अंदर होती है?',
      },
      options: ['Margin', 'Padding', 'Outline', 'Position'],
      correctAnswer: 'Padding',
      hints: [
        {
          en: 'Check the green layer in the CSS Box Model Inspector diagram.',
          hi: 'CSS Box Model डायग्राम में हरी (green) परत देखें।',
        },
        {
          en: 'Padding cushions the content inside the border.',
          hi: 'Padding बॉर्डर के अंदर कंटेंट के चारों ओर जगह बनाता है।',
        },
      ],
      explanation: {
        en: 'From inside out, the CSS Box Model layers are: Content → Padding → Border → Margin.',
        hi: 'अंदर से बाहर की ओर क्रम है: Content → Padding → Border → Margin।',
      },
    });
  }

  // 4. Mini Coding Challenge (Advanced)
  const topConcept = concepts[0]?.name ?? 'Variables';
  questions.push({
    id: 'q-challenge',
    kind: 'challenge',
    difficulty: 'Advanced',
    prompt: {
      en:
        language === 'cpp'
          ? 'Mini Challenge: Allocate an `int` on the Heap, double its value via `*p`, print it, and free it cleanly with `0` leaks!'
          : language === 'htmlcss'
            ? 'Mini Challenge: Add `padding: 24px;` and `margin: 16px;` to a card in the editor and inspect it in the DOM Tree.'
            : `Mini Challenge (${topConcept}): Modify one input value in the editor, lock your guess in Output Predictor, and verify via Dry Run!`,
      hi:
        language === 'cpp'
          ? 'मिनी चैलेंज: एडिटर में Heap पर एक `int` बनाएं, `*p` से उसका मान दोगुना करें, प्रिंट करें और बिना किसी लीक के `delete`/`free` करें!'
          : language === 'htmlcss'
            ? 'मिनी चैलेंज: एडिटर में किसी कार्ड पर `padding: 24px;` और `margin: 16px;` जोड़ें और DOM ट्री में देखें।'
            : `मिनी चैलेंज (${topConcept}): एडिटर में एक मान बदलें, Output Predictor में अनुमान लॉक करें और Dry Run से जांचें!`,
    },
    correctAnswer: 'Verify zero leaks / expected output in the X-Ray canvas',
    hints: [
      {
        en: 'Edit the code in the left editor, then step through using Dry Run.',
        hi: 'बाएँ एडिटर में कोड बदलें और Dry Run से स्टेप-दर-स्टेप चलाएँ।',
      },
      {
        en: 'Confirm the Health pill shows OK and Variable Watch matches your expectation.',
        hi: 'सुनिश्चित करें कि स्टेटस OK है और Variable Watch में सही मान दिख रहा है।',
      },
    ],
    explanation: {
      en: 'Interactive experimentation builds intuition for how memory, references, and layout update per step.',
      hi: 'खुद कोड बदलकर और स्टेप-दर-स्टेप देखकर मेमोरी और लेआउट की समझ सबसे तेज़ी से मज़बूत होती है।',
    },
  });

  return questions;
}

export function analyzePredictionMistake(
  predicted: string,
  actual: string,
  frames: VisualizerFrame[],
  language: LanguageId
): LocalizedText {
  const normPred = predicted.trim().replace(/\r\n/g, '\n');
  const normActual = actual.trim().replace(/\r\n/g, '\n');

  if (normPred === normActual) {
    return {
      en: 'Your prediction matches the traced output line-for-line!',
      hi: 'आपका अनुमान वास्तविक आउटपुट से बिल्कुल मेल खाता है!',
    };
  }

  const lastFrame = frames[frames.length - 1];
  if (lastFrame?.halted) {
    return {
      en: `Execution halted at Line ${lastFrame.line} (${lastFrame.haltReason ?? 'runtime error'}) before completing later print statements.`,
      hi: `प्रोग्राम लाइन ${lastFrame.line} पर ही रुक गया (${lastFrame.haltReason ?? 'त्रुटि'}), इसलिए आगे के प्रिंट नहीं चल पाए।`,
    };
  }

  const predLines = normPred.split('\n');
  const actLines = normActual.split('\n');
  if (predLines.length !== actLines.length) {
    return {
      en: `Line count mismatch: you predicted ${predLines.length} line(s), while the program printed ${actLines.length} line(s). Check loops or endl/newlines.`,
      hi: `लाइनों की संख्या अलग है: आपने ${predLines.length} लाइन का अनुमान लगाया, जबकि प्रोग्राम ने ${actLines.length} लाइन प्रिंट की।`,
    };
  }

  const diffIdx = actLines.findIndex((l, idx) => l.trim() !== (predLines[idx] ?? '').trim());
  if (diffIdx !== -1) {
    return {
      en: `First mismatch on output line ${diffIdx + 1}: expected "${actLines[diffIdx]}" instead of "${predLines[diffIdx]}". Use Dry Run & Variable Watch to trace how that value changed in ${language.toUpperCase()}.`,
      hi: `आउटपुट की लाइन ${diffIdx + 1} पर अंतर है: "${predLines[diffIdx]}" की जगह "${actLines[diffIdx]}" मिला। मान कैसे बदला, यह देखने के लिए Dry Run और Variable Watch चलाएँ।`,
    };
  }

  return {
    en: 'Check spacing or punctuation differences between your prediction and actual output.',
    hi: 'अपने अनुमान और वास्तविक आउटपुट के बीच स्पेस या विराम चिह्नों (punctuation) का अंतर जांचें।',
  };
}

export function getDefaultComparePair(language: LanguageId): { labelA: string; codeA: string; labelB: string; codeB: string } {
  switch (language) {
    case 'cpp':
      return {
        labelA: 'Buggy: Memory Leak',
        codeA: `#include <iostream>
int main() {
    int* p = new int(10);
    p = new int(20);
    std::cout << *p << std::endl;
    return 0;
}`,
        labelB: 'Fixed: Proper delete + nullptr',
        codeB: `#include <iostream>
int main() {
    int* p = new int(10);
    delete p;
    p = new int(20);
    std::cout << *p << std::endl;
    delete p;
    p = nullptr;
    return 0;
}`,
      };
    case 'python':
      return {
        labelA: 'Shared Alias (b = a)',
        codeA: `a = [1, 2]
b = a
b.append(3)
print("a:", a)
print("b:", b)`,
        labelB: 'Independent Copy (a.copy())',
        codeB: `a = [1, 2]
b = a.copy()
b.append(3)
print("a:", a)
print("b:", b)`,
      };
    case 'java':
      return {
        labelA: 'String Pool (== true)',
        codeA: `public class Main {
    public static void main(String[] args) {
        String a = "Hi";
        String b = "Hi";
        System.out.println(a == b);
    }
}`,
        labelB: 'new String() (== false)',
        codeB: `public class Main {
    public static void main(String[] args) {
        String a = "Hi";
        String b = new String("Hi");
        System.out.println(a == b);
        System.out.println(a.equals(b));
    }
}`,
      };
    case 'javascript':
      return {
        labelA: 'Shared Object Alias',
        codeA: `const a = { score: 10 };
const b = a;
b.score = 99;
console.log(a.score, b.score);`,
        labelB: 'Spread Clone ({ ...a })',
        codeB: `const a = { score: 10 };
const b = { ...a };
b.score = 99;
console.log(a.score, b.score);`,
      };
    case 'htmlcss':
      return {
        labelA: 'content-box (default)',
        codeA: `<style>
  .box { width: 200px; padding: 20px; border: 5px solid #38BDF8; box-sizing: content-box; }
</style>
<div class="box">Width + padding + border</div>`,
        labelB: 'border-box (predictable)',
        codeB: `<style>
  .box { width: 200px; padding: 20px; border: 5px solid #10B981; box-sizing: border-box; }
</style>
<div class="box">Total width stays 200px</div>`,
      };
  }
}

export function compareCodeSnippets(
  codeA: string,
  codeB: string,
  language: LanguageId,
  traceFn: (code: string) => VisualizerTraceResult
): ComparisonResult {
  const linesA = codeA.split(/\r?\n/);
  const linesB = codeB.split(/\r?\n/);
  const maxLen = Math.max(linesA.length, linesB.length);
  const changedLines: ComparisonResult['changedLines'] = [];
  let diffCount = 0;

  for (let i = 0; i < maxLen; i++) {
    const a = linesA[i];
    const b = linesB[i];
    if (a === b) {
      changedLines.push({ lineA: a, lineB: b, lineNumber: i + 1, status: 'same' });
    } else if (a === undefined) {
      diffCount++;
      changedLines.push({ lineB: b, lineNumber: i + 1, status: 'added' });
    } else if (b === undefined) {
      diffCount++;
      changedLines.push({ lineA: a, lineNumber: i + 1, status: 'removed' });
    } else {
      diffCount++;
      changedLines.push({ lineA: a, lineB: b, lineNumber: i + 1, status: 'modified' });
    }
  }

  const hasUnsupportedA = explainCodeLines(codeA, language).some((l) => l.isUnsupported);
  const hasUnsupportedB = explainCodeLines(codeB, language).some((l) => l.isUnsupported);

  const resA = traceFn(codeA);
  const resB = traceFn(codeB);
  const lastA = resA.frames[resA.frames.length - 1];
  const lastB = resB.frames[resB.frames.length - 1];

  const unverified = Boolean(
    resA.parseError ||
      resB.parseError ||
      hasUnsupportedA ||
      hasUnsupportedB ||
      !codeA.trim() ||
      !codeB.trim()
  );

  const outputA = resA.parseError
    ? `Parse error: ${resA.parseError.message}`
    : lastA?.stdoutText.trim() || (language === 'htmlcss' ? 'Rendered DOM A' : '(no stdout)');
  const outputB = resB.parseError
    ? `Parse error: ${resB.parseError.message}`
    : lastB?.stdoutText.trim() || (language === 'htmlcss' ? 'Rendered DOM B' : '(no stdout)');

  const compA = analyzeComplexity(codeA, language, Boolean(resA.parseError));
  const compB = analyzeComplexity(codeB, language, Boolean(resB.parseError));

  const leaksA = lastA?.heapBlocks.filter((b) => b.status === 'LEAKED').length ?? 0;
  const leaksB = lastB?.heapBlocks.filter((b) => b.status === 'LEAKED').length ?? 0;
  const faultsA = lastA?.halted ? 1 : 0;
  const faultsB = lastB?.halted ? 1 : 0;

  const summary = {
    en: `Found ${diffCount} differing line(s) between Snippet A and Snippet B (${language.toUpperCase()}).`,
    hi: `दोनों ${language.toUpperCase()} स्निपेट के बीच ${diffCount} लाइनों में अंतर मिला।`,
  };

  const logicDiff = {
    en:
      diffCount === 0
        ? 'Both snippets are identical line-for-line.'
        : `Snippet B modifies ${diffCount} line(s) compared to Snippet A, changing how variables/references or cleanup execute.`,
    hi:
      diffCount === 0
        ? 'दोनों स्निपेट बिल्कुल एक जैसे हैं।'
        : `स्निपेट B में ${diffCount} लाइनें बदली गई हैं, जिससे वेरिएबल, रेफरेंस या मेमोरी क्लीनअप का तरीका बदलता है।`,
  };

  const avgLenA = linesA.reduce((s, l) => s + l.trim().length, 0) / Math.max(1, linesA.length);
  const avgLenB = linesB.reduce((s, l) => s + l.trim().length, 0) / Math.max(1, linesB.length);
  const readabilityNote = {
    en: `Snippet A has ${linesA.length} line(s) (avg ${Math.round(avgLenA)} chars); Snippet B has ${linesB.length} line(s) (avg ${Math.round(avgLenB)} chars).`,
    hi: `स्निपेट A में ${linesA.length} लाइनें हैं; स्निपेट B में ${linesB.length} लाइनें हैं।`,
  };

  const efficiencyNote = {
    en: `Time/Space: A is ${compA.timeComplexity} / ${compA.spaceComplexity} (${compA.confidence}); B is ${compB.timeComplexity} / ${compB.spaceComplexity} (${compB.confidence}).`,
    hi: `समय/मेमोरी: A है ${compA.timeComplexity} / ${compA.spaceComplexity}; B है ${compB.timeComplexity} / ${compB.spaceComplexity}.`,
  };

  let whyOutputDiffers = {
    en: unverified
      ? 'Runtime behavior cannot be reliably verified because one or both snippets contain syntax errors or unsupported constructs.'
      : outputA === outputB
        ? 'Both snippets produce the same stdout, though their internal memory/reference behavior may differ.'
        : `Snippet A outputs "${outputA}" while Snippet B outputs "${outputB}" due to different memory/reference operations.`,
    hi: unverified
      ? 'दोनों में से किसी स्निपेट में सिंटैक्स त्रुटि या असमर्थित सिंटैक्स होने के कारण व्यवहार की पूरी पुष्टि नहीं की जा सकी।'
      : outputA === outputB
        ? 'दोनों का आउटपुट समान है, लेकिन मेमोरी और रेफरेंस का व्यवहार अलग हो सकता है।'
        : `स्निपेट A "${outputA}" आउटपुट देता है जबकि स्निपेट B "${outputB}" देता है।`,
  };

  let recommendation = {
    en: unverified
      ? 'Fix syntax or unsupported constructs in both snippets before relying on comparison results.'
      : 'Compare how each snippet manages references, copies, and memory cleanup.',
    hi: unverified
      ? 'सही तुलना देखने के लिए पहले दोनों स्निपेट की सिंटैक्स त्रुटियाँ ठीक करें।'
      : 'देखें कि कौन सा तरीका मेमोरी और रेफरेंस को अधिक सुरक्षित ढंग से संभालता है।',
  };

  if (!unverified && language === 'cpp' && (leaksA !== leaksB || faultsA !== faultsB)) {
    const better = leaksB + faultsB < leaksA + faultsA ? 'Snippet B' : 'Snippet A';
    recommendation = {
      en: `${better} is safer: Snippet A has ${leaksA} leak(s) / ${faultsA} fault(s), while Snippet B has ${leaksB} leak(s) / ${faultsB} fault(s).`,
      hi: `${better} अधिक सुरक्षित है: स्निपेट A में ${leaksA} लीक / ${faultsA} त्रुटि है, जबकि स्निपेट B में ${leaksB} लीक / ${faultsB} त्रुटि है।`,
    };
  } else if (!unverified && language === 'htmlcss') {
    whyOutputDiffers = {
      en: 'Different CSS box-sizing or layout rules change the computed element dimensions in the Box Model.',
      hi: 'अलग CSS box-sizing या लेआउट नियमों से Box Model के आकार बदल जाते हैं।',
    };
    recommendation = {
      en: '`box-sizing: border-box` is generally preferred in modern CSS because padding and border stay inside the declared width.',
      hi: 'आधुनिक CSS में `box-sizing: border-box` बेहतर माना जाता है क्योंकि इससे padding और border तय की गई चौड़ाई के अंदर ही रहते हैं।',
    };
  }

  return {
    summary,
    changedLines,
    outputA,
    outputB,
    canVerifyBehavior: !unverified,
    verificationNotice: unverified
      ? {
          en: 'Behavior could not be fully verified due to parse errors, empty code, or unsupported subset constructs.',
          hi: 'सिंटैक्स त्रुटि या असमर्थित सिंटैक्स के कारण व्यवहार की पूरी जांच संभव नहीं हुई।',
        }
      : undefined,
    logicDiff,
    readabilityNote,
    efficiencyNote,
    whyOutputDiffers,
    recommendation,
  };
}
