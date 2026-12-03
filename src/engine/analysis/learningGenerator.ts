import {
  ComparisonResult,
  GlossaryEntry,
  LanguageId,
  QuizQuestion,
  VisualizerFrame,
  VisualizerTraceResult,
} from '../types';
import { detectConcepts } from './codeInsights';

export const CODE_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Stack Memory',
    category: 'Memory',
    shortDef: {
      en: 'Fast LIFO (Last-In, First-Out) memory storing function frames and local variables automatically.',
      hi: 'तेज़ LIFO मेमोरी जो फ़ंक्शन फ़्रेम और लोकल वेरिएबल को अपने आप संभालती है।',
    },
    example: 'int x = 10;',
    languages: ['cpp', 'python', 'java', 'javascript'],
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
  },
  {
    term: 'Function & Recursion',
    category: 'Control Flow',
    shortDef: {
      en: 'A reusable block of code. Recursion happens when a function calls itself toward a base case.',
      hi: 'दोबारा इस्तेमाल होने वाला कोड ब्लॉक। जब फ़ंक्शन खुद को कॉल करे तो उसे Recursion कहते हैं।',
    },
    example: 'def fact(n): return 1 if n<=1 else n*fact(n-1)',
    languages: ['cpp', 'python', 'java', 'javascript'],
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
  },
  {
    term: 'DOM & Box Model',
    category: 'HTML / CSS',
    shortDef: {
      en: 'The browser element tree (DOM) where every box has Content, Padding, Border, and Margin layers.',
      hi: 'ब्राउज़र का एलिमेंट ट्री (DOM) जहाँ हर बॉक्स में Content, Padding, Border और Margin होता है।',
    },
    example: 'padding: 16px; border: 2px solid #38BDF8;',
    languages: ['htmlcss'],
  },
];

export function generateLearningQuestions(
  source: string,
  language: LanguageId,
  frames: VisualizerFrame[]
): QuizQuestion[] {
  const questions: QuizQuestion[] = [];
  const concepts = detectConcepts(source, language);
  const lastFrame = frames[frames.length - 1];
  const actualOut = lastFrame?.stdoutText.trim() ?? '';

  // 1. Dynamic Predict-the-Output question if the program produces stdout
  if (language !== 'htmlcss' && actualOut) {
    const firstLine = actualOut.split('\n')[0].trim();
    questions.push({
      id: 'q-predict-output',
      kind: 'predict-output',
      prompt: {
        en: `What will be the exact output of this ${language.toUpperCase()} program?`,
        hi: `इस ${language.toUpperCase()} प्रोग्राम का आउटपुट क्या होगा?`,
      },
      correctAnswer: actualOut,
      hint: {
        en: `Trace line by line up to the print/output statement. First line starts with "${firstLine.slice(0, 12)}...".`,
        hi: `प्रिंट स्टेटमेंट तक लाइन-दर-लाइन मान देखें। पहली लाइन "${firstLine.slice(0, 12)}..." से शुरू होती है।`,
      },
      explanation: {
        en: `Running the Dry Run tracer produces:\n${actualOut}`,
        hi: `Dry Run चलाने पर वास्तविक आउटपुट यह मिलता है:\n${actualOut}`,
      },
    });
  }

  // 2. Concept-driven MCQ questions
  if (language === 'cpp') {
    if (/\b(delete|free)\b/.test(source)) {
      questions.push({
        id: 'q-cpp-dangling',
        kind: 'mcq',
        prompt: {
          en: 'After calling `delete ptr;` (or `free(ptr)`), what value does `ptr` hold before you reassign it?',
          hi: '`delete ptr;` (या `free(ptr)`) चलाने के तुरंत बाद `ptr` में क्या रहता है?',
        },
        options: [
          'It automatically becomes nullptr',
          'It still holds the old freed Heap address (Dangling Pointer)',
          'The Stack variable ptr is deleted from memory',
          'It resets to 0x0',
        ],
        correctAnswer: 'It still holds the old freed Heap address (Dangling Pointer)',
        hint: {
          en: 'Check the value inside `ptr` right on the `delete` step in the Memory X-Ray.',
          hi: 'Memory X-Ray में `delete` वाले स्टेप पर `ptr` के अंदर का पता देखें।',
        },
        explanation: {
          en: '`delete`/`free()` releases the Heap block, NOT the Stack variable holding its address. Always set `ptr = nullptr;` afterward.',
          hi: '`delete`/`free()` सिर्फ Heap की जगह खाली करता है, पॉइंटर में लिखा पुराना पता नहीं मिटाता। इसलिए बाद में `ptr = nullptr;` ज़रूर लिखें।',
        },
      });
    } else {
      questions.push({
        id: 'q-cpp-ptr',
        kind: 'mcq',
        prompt: {
          en: 'In C/C++, what does the `&` operator return when placed before a variable like `&x`?',
          hi: 'C/C++ में `&x` लिखने पर `&` ऑपरेटर क्या देता है?',
        },
        options: [
          'The value stored inside x',
          'The hexadecimal memory address of x',
          'A copy of x on the Heap',
          'The size of x in bytes',
        ],
        correctAnswer: 'The hexadecimal memory address of x',
        hint: {
          en: 'Notice what `int* p = &x;` stores in `p` in the Stack Memory column.',
          hi: 'Stack Memory में देखें कि `int* p = &x;` चलने पर `p` के अंदर क्या स्टोर होता है।',
        },
        explanation: {
          en: '`&x` is the address-of operator: it returns the memory address of `x` so a pointer can point to it.',
          hi: '`&x` वेरिएबल `x` का मेमोरी पता (Address) लौटाता है ताकि पॉइंटर उसकी ओर इशारा कर सके।',
        },
      });
    }
  } else if (language === 'python') {
    questions.push({
      id: 'q-py-alias',
      kind: 'mcq',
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
      hint: {
        en: 'Look at the SVG arrows from `a` and `b` in the Object Heap.',
        hi: 'Object Heap में `a` और `b` से निकलने वाले तीर (arrows) देखें।',
      },
      explanation: {
        en: 'Lists are mutable Heap objects. `b = a` copies the reference, not the list itself. Use `a.copy()` for an independent list.',
        hi: 'लिस्ट एक Mutable Heap ऑब्जेक्ट है। `b = a` नया ऑब्जेक्ट नहीं बनाता, सिर्फ रेफरेंस साझा करता है।',
      },
    });
  } else if (language === 'java') {
    questions.push({
      id: 'q-java-ref',
      kind: 'mcq',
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
      hint: {
        en: 'Think about String Pool literals vs `new String(...)` on the JVM Heap.',
        hi: 'String Pool और `new String(...)` से बने दो अलग Heap ऑब्जेक्ट्स के बारे में सोचें।',
      },
      explanation: {
        en: '`==` checks whether two reference variables point to the exact same Heap object; `.equals()` checks the text inside.',
        hi: '`==` जांचता है कि दोनों रेफरेंस एक ही Heap ऑब्जेक्ट पर हैं या नहीं, जबकि `.equals()` अंदर के अक्षरों की तुलना करता है।',
      },
    });
  } else if (language === 'javascript') {
    questions.push({
      id: 'q-js-closure',
      kind: 'mcq',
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
      hint: {
        en: 'Watch what happens to `count` when `makeCounter()` pops off the Call Stack.',
        hi: 'देखें जब `makeCounter()` Call Stack से हटता है तब `count` कहाँ दिखता है।',
      },
      explanation: {
        en: 'JavaScript retains captured outer bindings on the Heap so the returned inner function can continue reading and updating them.',
        hi: 'JavaScript पकड़े गए वेरिएबल्स को Heap पर सुरक्षित रखता है ताकि लौटाया गया फ़ंक्शन उन्हें बाद में भी बदल सके।',
      },
    });
  } else {
    questions.push({
      id: 'q-html-box',
      kind: 'mcq',
      prompt: {
        en: 'Which CSS Box Model layer sits directly OUTSIDE the Content and INSIDE the Border?',
        hi: 'CSS Box Model में कौन सी परत Content के ठीक बाहर और Border के अंदर होती है?',
      },
      options: ['Margin', 'Padding', 'Outline', 'Position'],
      correctAnswer: 'Padding',
      hint: {
        en: 'Check the green layer in the CSS Box Model Inspector diagram.',
        hi: 'CSS Box Model डायग्राम में हरी (green) परत देखें।',
      },
      explanation: {
        en: 'From inside out, the CSS Box Model layers are: Content → Padding → Border → Margin.',
        hi: 'अंदर से बाहर की ओर क्रम है: Content → Padding → Border → Margin।',
      },
    });
  }

  // 3. Mini Coding Challenge tailored to current concepts
  const topConcept = concepts[0]?.name ?? 'Variables';
  questions.push({
    id: 'q-challenge',
    kind: 'challenge',
    prompt: {
      en:
        language === 'cpp'
          ? 'Mini Challenge: Try modifying the editor to allocate an `int` on the Heap, double its value via `*p`, print it, and free it cleanly with `0` leaks!'
          : language === 'htmlcss'
            ? 'Mini Challenge: Add `padding: 24px;` and `margin: 16px;` to a card in the editor and click it in the DOM Tree to verify the updated Box Model numbers.'
            : `Mini Challenge (${topConcept}): Modify one input value in the editor, predict the new output in Output Predictor, and verify via Dry Run!`,
      hi:
        language === 'cpp'
          ? 'मिनी चैलेंज: एडिटर में Heap पर एक `int` बनाएं, `*p` से उसका मान दोगुना करें, प्रिंट करें और बिना किसी लीक के `delete`/`free` करें!'
          : language === 'htmlcss'
            ? 'मिनी चैलेंज: एडिटर में किसी कार्ड पर `padding: 24px;` और `margin: 16px;` जोड़ें और DOM ट्री में क्लिक करके नया Box Model देखें।'
            : `मिनी चैलेंज (${topConcept}): एडिटर में एक मान बदलें, Output Predictor में अनुमान लगाएं और Dry Run से जांचें!`,
    },
    correctAnswer: 'Verify zero leaks / expected output in the X-Ray canvas',
    hint: {
      en: 'Use the Step Forward button after editing to watch each variable change in Variable Watch.',
      hi: 'एडिट करने के बाद Step Forward दबाकर Variable Watch में हर बदलाव देखें।',
    },
    explanation: {
      en: 'Interactive experimentation builds intuition for how memory, references, and layout update per step.',
      hi: 'खुद कोड बदलकर और स्टेप-दर-स्टेप देखकर मेमोरी और लेआउट की समझ सबसे तेज़ी से मज़बूत होती है।',
    },
  });

  return questions;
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

  const resA = traceFn(codeA);
  const resB = traceFn(codeB);
  const lastA = resA.frames[resA.frames.length - 1];
  const lastB = resB.frames[resB.frames.length - 1];
  const outputA = lastA?.stdoutText.trim() || (language === 'htmlcss' ? 'Rendered DOM A' : '(no stdout)');
  const outputB = lastB?.stdoutText.trim() || (language === 'htmlcss' ? 'Rendered DOM B' : '(no stdout)');

  const leaksA = lastA?.heapBlocks.filter((b) => b.status === 'LEAKED').length ?? 0;
  const leaksB = lastB?.heapBlocks.filter((b) => b.status === 'LEAKED').length ?? 0;
  const faultsA = lastA?.halted ? 1 : 0;
  const faultsB = lastB?.halted ? 1 : 0;

  const summary = {
    en: `Found ${diffCount} differing line(s) between Snippet A and Snippet B.`,
    hi: `दोनों कोड स्निपेट के बीच ${diffCount} लाइनों में अंतर मिला।`,
  };

  let whyOutputDiffers = {
    en:
      outputA === outputB
        ? 'Both snippets produce the same stdout, though their internal memory/reference behavior may differ.'
        : `Snippet A prints "${outputA}" while Snippet B prints "${outputB}" due to different memory/reference operations.`,
    hi:
      outputA === outputB
        ? 'दोनों का आउटपुट समान है, लेकिन मेमोरी और रेफरेंस का व्यवहार अलग हो सकता है।'
        : `स्निपेट A "${outputA}" प्रिंट करता है जबकि स्निपेट B "${outputB}" प्रिंट करता है।`,
  };

  let recommendation = {
    en: 'Compare how each snippet manages references, copies, and memory cleanup.',
    hi: 'देखें कि कौन सा तरीका मेमोरी और रेफरेंस को अधिक सुरक्षित ढंग से संभालता है।',
  };

  if (language === 'cpp' && (leaksA !== leaksB || faultsA !== faultsB)) {
    const better = leaksB + faultsB < leaksA + faultsA ? 'Snippet B' : 'Snippet A';
    recommendation = {
      en: `${better} is safer: Snippet A has ${leaksA} leak(s) / ${faultsA} fault(s), while Snippet B has ${leaksB} leak(s) / ${faultsB} fault(s).`,
      hi: `${better} अधिक सुरक्षित है: स्निपेट A में ${leaksA} लीक / ${faultsA} त्रुटि है, जबकि स्निपेट B में ${leaksB} लीक / ${faultsB} त्रुटि है।`,
    };
  } else if (language === 'htmlcss') {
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
    whyOutputDiffers,
    recommendation,
  };
}
