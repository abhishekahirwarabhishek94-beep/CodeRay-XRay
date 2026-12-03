import { BeginnerAnalogy, LanguageId, LineExplanation } from '../types';

const MAX_LINE_EXPLAIN_CACHE = 40;
const lineExplainCache = new Map<string, LineExplanation[]>();

export function explainCodeLines(source: string, language: LanguageId): LineExplanation[] {
  const key = `${language}\0${source}`;
  const hit = lineExplainCache.get(key);
  if (hit) {
    // Refresh MRU order
    lineExplainCache.delete(key);
    lineExplainCache.set(key, hit);
    return hit;
  }
  const lines = source.split(/\r?\n/);
  const result = Object.freeze(lines.map((raw, idx) => explainSingleLine(raw, idx + 1, language))) as LineExplanation[];
  if (lineExplainCache.size >= MAX_LINE_EXPLAIN_CACHE) {
    const oldest = lineExplainCache.keys().next().value;
    if (oldest !== undefined) lineExplainCache.delete(oldest);
  }
  lineExplainCache.set(key, result);
  return result;
}

function detectUnsupportedConstruct(trimmed: string, language: LanguageId): string | null {
  if (language === 'htmlcss') return null;

  if (/\b(switch|try|catch|finally|throw|async|await)\b/.test(trimmed)) {
    const match = trimmed.match(/\b(switch|try|catch|finally|throw|async|await)\b/);
    return match ? match[1] : 'unsupported keyword';
  }
  if (/^do\s*\{?$/.test(trimmed)) return 'do-while loop';
  if (language === 'cpp' && /^#define\b/.test(trimmed)) return '#define macro';
  if ((language === 'python' || language === 'javascript') && /^(import|from|export|class)\b/.test(trimmed)) {
    const match = trimmed.match(/^(import|from|export|class)\b/);
    return match ? match[1] : 'module/class';
  }
  if (language === 'python' && /\[[^\]]*\bfor\b[^\]]*\bin\b[^\]]*\]/.test(trimmed)) {
    return 'list comprehension';
  }
  if (language === 'cpp' && /\b(std::vector|vector<|std::string|cin\s*>>)/.test(trimmed)) {
    const match = trimmed.match(/\b(std::vector|vector|std::string|cin)\b/);
    return match ? match[1] : 'STL/cin';
  }
  return null;
}

function explainSingleLine(raw: string, lineNum: number, language: LanguageId): LineExplanation {
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      line: lineNum,
      code: raw,
      category: 'other',
      what: { en: 'Blank line for readability.', hi: 'कोड को साफ और पढ़ने में आसान रखने के लिए खाली लाइन।' },
      why: { en: 'Separates logical sections visually.', hi: 'अलग-अलग हिस्सों को स्पष्ट रूप से अलग करती है।' },
      how: { en: 'Ignored by the compiler/interpreter.', hi: 'कंपाइलर या इंटरप्रेटर इसे अनदेखा करता है।' },
      whatChanges: { en: 'No memory or state changes.', hi: 'मेमोरी या मान में कोई बदलाव नहीं होता।' },
    };
  }

  // Comments
  if (trimmed.startsWith('//') || trimmed.startsWith('# ') || trimmed === '#' || trimmed.startsWith('/*') || trimmed.startsWith('<!--')) {
    return {
      line: lineNum,
      code: raw,
      category: 'comment',
      what: { en: `Developer comment: "${trimmed}"`, hi: `डेवलपर टिप्पणी (Comment): "${trimmed}"` },
      why: { en: 'Documents intent for humans reading the code.', hi: 'इंसानों को कोड का उद्देश्य समझाने के लिए लिखा जाता है।' },
      how: { en: 'Skipped completely during execution.', hi: 'प्रोग्राम चलते समय इसे निष्पादित नहीं किया जाता।' },
      whatChanges: { en: 'No runtime change.', hi: 'रनटाइम में कोई बदलाव नहीं।' },
    };
  }

  // Explicit unsupported construct detection (honesty requirement)
  const unsupported = detectUnsupportedConstruct(trimmed, language);
  if (unsupported) {
    return {
      line: lineNum,
      code: raw,
      category: 'unsupported',
      isUnsupported: true,
      what: {
        en: `Unsupported construct detected: '${unsupported}'.`,
        hi: `असमर्थित सिंटैक्स मिला: '${unsupported}'।`,
      },
      why: {
        en: `The client-side ${language.toUpperCase()} subset tracer focuses on core variables, loops, functions, memory, and references.`,
        hi: `यह क्लाइंट-साइड ${language.toUpperCase()} सबसेट ट्रेसर मुख्य रूप से वेरिएबल, लूप, फ़ंक्शन, मेमोरी और रेफरेंस को चलाता है।`,
      },
      how: {
        en: 'This line is reported transparently instead of fabricating simulated execution results.',
        hi: 'गलत या नकली परिणाम दिखाने के बजाय इस असमर्थित हिस्से को स्पष्ट रूप से बताया जा रहा है।',
      },
      whatChanges: {
        en: 'Replace with supported subset constructs (e.g. if/else, for/while, arrays, functions) to trace step-by-step.',
        hi: 'स्टेप-दर-स्टेप ट्रेस करने के लिए इसे समर्थित सिंटैक्स (जैसे if/else, for/while, फ़ंक्शन) में लिखें।',
      },
    };
  }

  // Preprocessor (#include)
  if (language === 'cpp' && trimmed.startsWith('#include')) {
    return {
      line: lineNum,
      code: raw,
      category: 'declaration',
      what: { en: `Includes standard library header (${trimmed}).`, hi: `स्टैंडर्ड लाइब्रेरी हेडर शामिल करता है (${trimmed})।` },
      why: { en: 'Gives access to built-in functions like cout, printf, or malloc.', hi: 'cout, printf, या malloc जैसी बिल्ट-इन सुविधाओं का उपयोग करने के लिए।' },
      how: { en: 'Preprocessor imports declarations before compilation.', hi: 'कंपाइल होने से पहले प्रीप्रोसेसर इस फ़ाइल की घोषणाएँ जोड़ता है।' },
      whatChanges: { en: 'Enables library symbols; no runtime variables created yet.', hi: 'लाइब्रेरी टूल्स उपलब्ध होते हैं; अभी कोई वेरिएबल नहीं बनता।' },
    };
  }

  // HTML / CSS lines
  if (language === 'htmlcss') {
    if (trimmed.startsWith('<style') || trimmed.startsWith('</style')) {
      return {
        line: lineNum,
        code: raw,
        category: 'style',
        what: { en: 'Defines CSS styling rules block.', hi: 'CSS स्टाइलिंग नियमों का ब्लॉक शुरू या बंद करता है।' },
        why: { en: 'Controls colors, layout, spacing, and box model.', hi: 'रंग, लेआउट, स्पेसिंग और बॉक्स मॉडल को नियंत्रित करने के लिए।' },
        how: { en: 'Browser parses CSS rules and applies matching selectors.', hi: 'ब्राउज़र इन नियमों को पढ़कर HTML एलिमेंट्स पर लागू करता है।' },
        whatChanges: { en: 'Visual appearance of matching DOM elements updates.', hi: 'मैच होने वाले DOM एलिमेंट्स की स्टाइलिंग बदलती है।' },
      };
    }
    if (trimmed.startsWith('<')) {
      return {
        line: lineNum,
        code: raw,
        category: 'markup',
        what: { en: `HTML element tag: ${trimmed}`, hi: `HTML एलिमेंट टैग: ${trimmed}` },
        why: { en: 'Structures content inside the browser DOM tree.', hi: 'ब्राउज़र के DOM ट्री में कंटेंट की संरचना बनाने के लिए।' },
        how: { en: 'Browser creates or closes a DOM node in the tree.', hi: 'ब्राउज़र इस टैग के लिए DOM ट्री में एक नोड बनाता या बंद करता है।' },
        whatChanges: { en: 'Adds/nests nodes visible in the Live Preview and DOM Tree.', hi: 'लाइव प्रीव्यू और DOM ट्री में नया नोड जुड़ता है।' },
      };
    }
    if (trimmed.includes(':') && !trimmed.endsWith('{')) {
      const prop = trimmed.split(':')[0].trim();
      return {
        line: lineNum,
        code: raw,
        category: 'style',
        what: { en: `Sets CSS property '${prop}'.`, hi: `CSS प्रॉपर्टी '${prop}' का मान सेट करता है।` },
        why: { en: 'Customizes layout, spacing, or visual styling.', hi: 'लेआउट, मार्जिन/पैडिंग या रंग को कस्टमाइज़ करने के लिए।' },
        how: { en: 'Applies value to elements matched by the enclosing selector.', hi: 'बाहरी सेलेक्टर से जुड़ने वाले सभी एलिमेंट्स पर लागू होता है।' },
        whatChanges: { en: 'Updates computed style and Box Model dimensions.', hi: 'कंप्यूटेड स्टाइल और बॉक्स मॉडल के आकार को अपडेट करता है।' },
      };
    }
    return {
      line: lineNum,
      code: raw,
      category: 'style',
      what: { en: `CSS rule selector or block delimiter (${trimmed}).`, hi: `CSS सेलेक्टर या ब्लॉक सीमा (${trimmed})।` },
      why: { en: 'Targets specific HTML elements by tag, class, or ID.', hi: 'टैग, क्लास या ID के आधार पर HTML एलिमेंट्स चुनने के लिए।' },
      how: { en: 'Groups CSS declarations inside { ... }.', hi: '{ ... } के अंदर स्टाइलिंग नियमों को समूहित करता है।' },
      whatChanges: { en: 'Scopes CSS rules to matched DOM nodes.', hi: 'चुने हुए DOM नोड्स पर नियम लागू होते हैं।' },
    };
  }

  // Output lines
  if (
    /\b(std::cout|cout|printf|print|System\.out\.println|System\.out\.print|console\.log)\b/.test(trimmed)
  ) {
    return {
      line: lineNum,
      code: raw,
      category: 'output',
      what: { en: 'Prints a message or variable value to Standard Output.', hi: 'स्क्रीन (Standard Output) पर संदेश या वेरिएबल का मान प्रिंट करता है।' },
      why: { en: 'Lets us observe program results and debug values.', hi: 'प्रोग्राम का आउटपुट देखने और मान जांचने के लिए उपयोगी है।' },
      how: { en: 'Evaluates expressions inside and writes text to the console stream.', hi: 'दिए गए मानों को हल करके कंसोल आउटपुट में भेजता है।' },
      whatChanges: { en: 'Appends new text to the Output panel (memory stays unchanged).', hi: 'आउटपुट पैनल में नया टेक्स्ट जुड़ता है (मेमोरी में बदलाव नहीं होता)।' },
    };
  }

  // C/C++ deallocation
  if (/\b(delete\[\]|delete|free\s*\()/.test(trimmed)) {
    return {
      line: lineNum,
      code: raw,
      category: 'memory',
      what: { en: 'Frees dynamically allocated Heap memory.', hi: 'Heap में डायनामिक रूप से ली गई मेमोरी को मुक्त (free) करता है।' },
      why: { en: 'Prevents memory leaks by returning unused Heap blocks to the OS.', hi: 'मेमोरी लीक रोकने के लिए उपयोग के बाद Heap मेमोरी वापस करना ज़रूरी है।' },
      how: { en: 'Marks the Heap block at that pointer address as FREED.', hi: 'पॉइंटर के पते वाले Heap ब्लॉक को FREED चिह्नित करता है।' },
      whatChanges: { en: 'Heap block becomes FREED; pointer becomes dangling until set to nullptr/NULL.', hi: 'Heap ब्लॉक FREED हो जाता है; पॉइंटर को nullptr न करने पर वह dangling बन जाता है।' },
    };
  }

  // Heap allocation (new / malloc / calloc)
  if (/\b(new\s+|malloc\s*\(|calloc\s*\()/.test(trimmed)) {
    return {
      line: lineNum,
      code: raw,
      category: 'memory',
      what: { en: 'Allocates memory or an object dynamically on the Heap.', hi: 'Heap मेमोरी में नया ब्लॉक या ऑब्जेक्ट बनाता है।' },
      why: { en: 'Allows data to outlive a single scope or hold flexible sizes.', hi: 'डेटा को लचीले आकार में रखने या फ़ंक्शन के बाहर भी जीवित रखने के लिए।' },
      how: { en: 'Reserves Heap space and returns its address/reference to the variable.', hi: 'Heap में जगह आरक्षित करके उसका पता/रेफरेंस वेरिएबल में स्टोर करता है।' },
      whatChanges: { en: 'A new Heap card appears and a reference/pointer arrow connects to it.', hi: 'Heap में नया कार्ड बनता है और वेरिएबल से उस पर तीर (arrow) जुड़ता है।' },
    };
  }

  // Control flow (if / elif / else / for / while)
  if (/^(if|elif|else\s+if|else|for|while)\b/.test(trimmed)) {
    const isLoop = /^(for|while)\b/.test(trimmed);
    return {
      line: lineNum,
      code: raw,
      category: 'control',
      what: {
        en: isLoop ? `Loop control statement: repeats block while condition holds.` : `Conditional branch: checks condition to decide next path.`,
        hi: isLoop ? `लूप कथन: शर्त सही रहने तक कोड ब्लॉक को दोहराता है।` : `शर्त (Condition) जांचता है कि आगे कौन सा रास्ता चुनना है।`,
      },
      why: {
        en: isLoop ? 'Automates repetitive work without duplicating code.' : 'Lets programs make decisions based on runtime values.',
        hi: isLoop ? 'एक ही काम को बार-बार दोहराने के लिए कोड लिखने से बचाता है।' : 'डेटा के आधार पर प्रोग्राम को सही निर्णय लेने में मदद करता है।',
      },
      how: {
        en: 'Evaluates boolean expression (True/False) and jumps accordingly.',
        hi: 'तार्किक शर्त (True/False) का मूल्यांकन करके अगला कदम चुनता है।',
      },
      whatChanges: {
        en: 'Controls execution flow (which line executes next).',
        hi: 'प्रोग्राम के बहाव (अगली चलने वाली लाइन) को नियंत्रित करता है।',
      },
    };
  }

  // Return statement
  if (/^return\b/.test(trimmed)) {
    return {
      line: lineNum,
      code: raw,
      category: 'function',
      what: { en: 'Exits the current function and sends back a value (if any).', hi: 'मौजूदा फ़ंक्शन को समाप्त करता है और परिणाम वापस भेजता है।' },
      why: { en: 'Passes computed results back to the caller and cleans up stack locals.', hi: 'कॉल करने वाले फ़ंक्शन को उत्तर देने और लोकल स्टैक फ़्रेम हटाने के लिए।' },
      how: { en: 'Pops the current stack frame and resumes at the call site.', hi: 'वर्तमान स्टैक फ़्रेम को हटाकर कॉल करने वाली जगह पर लौटता है।' },
      whatChanges: { en: 'Current stack frame pops; in C++, unfreed Heap blocks may leak.', hi: 'स्टैक फ़्रेम हटता है; C++ में बिना free किए Heap ब्लॉक लीक हो सकते हैं।' },
    };
  }

  // Function or class definition
  if (/^(def\s+|function\s+|public\s+class|class\s+|void\s+|static\s+|int\s+main\s*\()/.test(trimmed) || /^[a-zA-Z_][\w<>\[\]*&\s]+\s+[a-zA-Z_]\w*\s*\([^;]*\)\s*\{?$/.test(trimmed)) {
    return {
      line: lineNum,
      code: raw,
      category: 'function',
      what: { en: `Declares a function, method, or class block (${trimmed.replace(/\{$/, '').trim()}).`, hi: `फ़ंक्शन, मेथड या क्लास की परिभाषा शुरू करता है।` },
      why: { en: 'Organizes reusable logic into named blocks with their own stack frames.', hi: 'कोड को छोटे, दोबारा उपयोग होने वाले हिस्सों में बाँटने के लिए।' },
      how: { en: 'Registers the blueprint; runs body only when called (except main entry).', hi: 'फ़ंक्शन का ढाँचा तैयार करता है; कॉल होने पर नया स्टैक फ़्रेम बनता है।' },
      whatChanges: { en: 'When invoked, pushes a new Stack Frame onto the Call Stack.', hi: 'कॉल होने पर Call Stack में नया फ़्रेम जुड़ता है।' },
    };
  }

  // Pointer / Reference / Dereference in C/C++
  if (language === 'cpp' && (/(\*|&)/.test(trimmed) && (trimmed.includes('=') || /\b(int|float|double|char|bool)\s*[\*&]/.test(trimmed)))) {
    return {
      line: lineNum,
      code: raw,
      category: 'pointer',
      what: { en: 'Works with memory addresses, pointers (*), or references (&).', hi: 'मेमोरी पते (Address), पॉइंटर (*), या रेफरेंस (&) पर काम करता है।' },
      why: { en: 'Allows indirect reading/writing of variables via their memory address.', hi: 'किसी वेरिएबल को सीधे उसके मेमोरी पते के ज़रिए पढ़ने या बदलने के लिए।' },
      how: { en: '& gets an address; * follows (dereferences) an address to its target value.', hi: '& वेरिएबल का पता देता है; * उस पते पर जाकर असली मान पढ़ता या बदलता है।' },
      whatChanges: { en: 'Updates pointer arrow or modifies the target memory cell directly.', hi: 'पॉइंटर का तीर बदलता है या टारगेट मेमोरी बॉक्स का मान अपडेट होता है।' },
    };
  }

  // Variable assignment / declaration / method call
  if (trimmed.includes('=') || /\b(let|const|var|int|double|float|boolean|char|String)\b/.test(trimmed)) {
    return {
      line: lineNum,
      code: raw,
      category: 'declaration',
      what: { en: `Creates or updates a variable/property (${trimmed.replace(/;$/, '')}).`, hi: `किसी वेरिएबल या ऑब्जेक्ट का मान बनाता या अपडेट करता है।` },
      why: { en: 'Stores data in Stack or Heap so later steps can use or modify it.', hi: 'डेटा को Stack या Heap में सुरक्षित रखने के लिए ताकि आगे उपयोग हो सके।' },
      how: { en: 'Evaluates the right-hand side and binds or writes the result to the left-hand side.', hi: 'दाईं ओर का मान निकालकर बाईं ओर के वेरिएबल या बॉक्स में रखता है।' },
      whatChanges: { en: 'Adds or highlights the updated variable/object in the X-Ray canvas.', hi: 'X-Ray कैनवास में वेरिएबल या ऑब्जेक्ट का मान अपडेट और हाइलाइट होता है।' },
    };
  }

  if (trimmed === '{' || trimmed === '}') {
    return {
      line: lineNum,
      code: raw,
      category: 'other',
      what: { en: trimmed === '{' ? 'Opens a lexical scope block.' : 'Closes a lexical scope block.', hi: trimmed === '{' ? 'नया स्कोप ब्लॉक शुरू करता है।' : 'स्कोप ब्लॉक समाप्त करता है।' },
      why: { en: 'Defines where local variables live and when they are destroyed.', hi: 'तय करता है कि लोकल वेरिएबल कहाँ तक जीवित रहेंगे।' },
      how: { en: trimmed === '}' ? 'Destroys block-local stack variables and checks for orphaned heap blocks.' : 'Starts a nested scope.', hi: trimmed === '}' ? 'ब्लॉक के लोकल वेरिएबल हटाता है और C++ में लीक जांचता है।' : 'अंदरूनी ब्लॉक शुरू करता है।' },
      whatChanges: { en: trimmed === '}' ? 'Block-scoped stack variables are popped.' : 'Scope depth increases.', hi: trimmed === '}' ? 'ब्लॉक के लोकल वेरिएबल हट जाते हैं।' : 'स्कोप गहराई बढ़ती है।' },
    };
  }

  return {
    line: lineNum,
    code: raw,
    category: 'other',
    what: { en: `Executes statement: ${trimmed}`, hi: `स्टेटमेंट चलाता है: ${trimmed}` },
    why: { en: 'Advances program state or invokes an operation.', hi: 'प्रोग्राम के अगले चरण को आगे बढ़ाता है।' },
    how: { en: 'Evaluates expressions and updates runtime state.', hi: 'एक्सप्रेशन को हल करके प्रोग्राम स्टेट अपडेट करता है।' },
    whatChanges: { en: 'Runtime state or heap object may update.', hi: 'प्रोग्राम या ऑब्जेक्ट की स्थिति बदल सकती है।' },
  };
}

export function getBeginnerAnalogies(source: string, language: LanguageId): BeginnerAnalogy[] {
  const analogies: BeginnerAnalogy[] = [];

  analogies.push({
    id: 'var-box',
    concept: 'Variables & Memory',
    title: { en: 'Variables = Labeled Storage Boxes', hi: 'वेरिएबल = नाम वाले स्टोरेज बॉक्स' },
    analogy: {
      en: 'Think of a variable as a labeled cardboard box on a shelf. The name on the sticker is the variable name, and whatever you put inside is its value.',
      hi: 'वेरिएबल को एक नाम वाले डिब्बे की तरह समझें। डिब्बे पर लिखा स्टिकर उसका नाम है, और अंदर रखा सामान उसकी वैल्यू (मान) है।',
    },
    exampleInCode:
      language === 'python'
        ? 'score = 100   # Box named "score" holds 100'
        : language === 'javascript'
          ? 'let score = 100; // Box named "score" holds 100'
          : language === 'htmlcss'
            ? '<div id="box">Hello</div>'
            : 'int score = 100; // Box named "score" holds 100',
  });

  if (language === 'cpp' && /(\*|&|new\s+|malloc|delete|free)/.test(source)) {
    analogies.push({
      id: 'ptr-house',
      concept: 'Pointers & Addresses',
      title: { en: 'Pointers = House Addresses on a Sticky Note', hi: 'पॉइंटर = घर का पता लिखी पर्ची' },
      analogy: {
        en: 'Instead of carrying an entire house around, you write its street address (0x7ffee408) on a note. Dereferencing (*p) is walking to that address to repaint the living room!',
        hi: 'पूरे घर को साथ ले जाने के बजाय आप उसका पता (0x7ffee408) एक पर्ची पर लिख लेते हैं। *p का मतलब है उस पते पर जाकर घर के अंदर का सामान बदलना!',
      },
      exampleInCode: 'int* p = &x;  // Note holding address of x\n*p = 25;      // Visit address & change x to 25',
    });
    analogies.push({
      id: 'stack-heap',
      concept: 'Stack vs. Heap',
      title: { en: 'Stack = Café Trays, Heap = Rented Locker', hi: 'Stack = प्लेटों का ढेर, Heap = किराए का लॉकर' },
      analogy: {
        en: 'Stack memory works automatically like stacked cafeteria trays—last in, first out. Heap memory (new / malloc) is like renting a storage locker: it stays yours until you manually return the key (delete / free).',
        hi: 'Stack अपने आप काम करता है जैसे प्लेटों का ढेर। Heap (new / malloc) किराए के लॉकर जैसा है—जब तक आप खुद चाबी वापस न करें (delete / free), वह जगह खाली नहीं होती।',
      },
      exampleInCode: 'int* hp = new int(42); // Rent locker\ndelete hp;             // Return locker key',
    });
  }

  if ((language === 'python' || language === 'javascript' || language === 'java') && /(\[|\{|new\s+|String|\()/.test(source)) {
    analogies.push({
      id: 'ref-alias',
      concept: 'Object References & Aliasing',
      title: { en: 'References = Two Remote Controls for One TV', hi: 'रेफरेंस = एक ही टीवी के दो रिमोट' },
      analogy: {
        en: 'When you write b = a for a list or object, you do not buy a second TV—you just pair a second remote to the exact same TV on the Heap. Changing the channel with b changes what a sees too!',
        hi: 'जब आप किसी लिस्ट या ऑब्जेक्ट के लिए b = a लिखते हैं, तो नया टीवी नहीं बनता—बस उसी एक टीवी के दो रिमोट बन जाते हैं। b से बदलने पर a में भी बदलाव दिखता है!',
      },
      exampleInCode:
        language === 'python'
          ? 'a = [1, 2]; b = a; b.append(3)  # Both see [1, 2, 3]'
          : language === 'javascript'
            ? 'const b = a; b.score = 99; // Mutates shared object'
            : 'Box b2 = b1; b2.value = 42; // Shared Heap Box',
    });
  }

  if (/\b(def|function|static|void|int)\s+\w+\s*\(/.test(source)) {
    analogies.push({
      id: 'fn-machine',
      concept: 'Functions & Call Stack',
      title: { en: 'Functions = Reusable Kitchen Blenders', hi: 'फ़ंक्शन = दोबारा इस्तेमाल होने वाली मशीन' },
      analogy: {
        en: 'A function is a blender: you pass ingredients in (parameters), it mixes them inside its own temporary workspace (Stack Frame), and pours out a result (return).',
        hi: 'फ़ंक्शन एक जूसर मशीन जैसा है: आप सामग्री (parameters) डालते हैं, वह अपने अलग वर्कस्पेस (Stack Frame) में काम करता है, और परिणाम (return) बाहर देता है।',
      },
      exampleInCode:
        language === 'python'
          ? 'def double(n):\n    return n * 2'
          : language === 'javascript'
            ? 'function double(n) { return n * 2; }'
            : 'int add(int a, int b) { return a + b; }',
    });
  }

  if (language === 'javascript' && /function\s+\w+\s*\([^)]*\)\s*\{[\s\S]*return\s+function/.test(source)) {
    analogies.push({
      id: 'closure-backpack',
      concept: 'Closures',
      title: { en: 'Closures = A Function Carrying a Backpack', hi: 'क्लोज़र = फ़ंक्शन का बैकपैक' },
      analogy: {
        en: 'When an inner function leaves its parent function, JavaScript packs the parent variables it still needs into a backpack (Closure Scope on the Heap) so it never forgets them.',
        hi: 'जब अंदर का फ़ंक्शन बाहर आता है, तो JavaScript उसके ज़रूरी बाहरी वेरिएबल्स को एक बैकपैक (Heap पर Closure Scope) में पैक कर देता है ताकि वे याद रहें।',
      },
      exampleInCode: 'function make() { let c = 0; return () => ++c; }',
    });
  }

  if (language === 'htmlcss') {
    analogies.push({
      id: 'box-gift',
      concept: 'CSS Box Model',
      title: { en: 'CSS Box Model = Framed Gift Package', hi: 'CSS बॉक्स मॉडल = फ्रेम किया हुआ गिफ्ट बॉक्स' },
      analogy: {
        en: 'Content is the gift inside, Padding is the protective bubble wrap around it, Border is the cardboard box wall, and Margin is the empty shelf space separating it from neighboring boxes.',
        hi: 'Content अंदर का गिफ्ट है, Padding उसके चारों ओर बबल रैप है, Border डिब्बे की दीवार है, और Margin दूसरे डिब्बों से दूरी बनाए रखने की खाली जगह है।',
      },
      exampleInCode: '.card { padding: 16px; border: 2px solid #38BDF8; margin: 12px; }',
    });
  }

  return analogies;
}
