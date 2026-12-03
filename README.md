# CodeRay XRay

**An interactive code visualization and learning platform for students.**

CodeRay XRay lets learners step line-by-line through **C / C++**, **Python**, **Java**, **JavaScript**, and **HTML / CSS** code to inspect stack frames, heap allocations, pointer/reference graphs, closure scopes, String Pools, DOM trees, CSS Box Model metrics, and beginner-friendly diagnostics—100% inside the browser with zero backend code execution.

---

## Key Features

### Multi-Language Execution & Memory Visualization
- **C / C++ (`Memory X-Ray Canvas`):** Stack vs. Heap memory layout, pointer/reference target arrows, `malloc`/`calloc`/`new`/`delete`/`free` tracking, memory leak detection, dangling pointers, double free, and use-after-free diagnostics.
- **Python (`Object & Reference Graph`):** Mutable vs. immutable objects (`list`, `dict`, `tuple`), alias reference counting, recursive call stack frames, and in-place container mutation.
- **Java (`JVM Stack & Heap`):** Pass-by-value vs. object reference visualization, **String Pool** interning vs. `new String()`, heap arrays, and instance fields.
- **JavaScript (`Call Stack & Lex Env`):** Lexical scoping, function declaration hoisting, **retained closure heap scopes** (`Closure Scope (Retained)`), object/array aliasing, and spread copies.
- **HTML / CSS (`Live Browser Sandboxed DOM`):** Isolated preview `iframe` (`sandbox="allow-scripts"` with offline-first CSP), Interactive DOM Tree, unclosed-tag/layout diagnostics, and live CSS Box Model inspector.

### Learn & Understand Toolkit
- **Dry Run & Watch:** Virtualized step-by-step execution history (`401` frame scale), `Play`/`Pause`/`Next`/`Prev`/`Reset`/`Run All`, and **Variable Watch** with live prev/current diffs.
- **Explain (EN / हिन्दी):** Bilingual English & Hindi line-by-line code explanations and beginner analogies.
- **Flowchart Generator:** Synchronized execution flowchart tied to the active line.
- **Summary & Big-O:** Deterministic code summary, approximate Big-O analysis, and quality tips.
- **Quiz & Predict:** Interactive concept checks and stdout output predictor.
- **Compare & Glossary:** Side-by-side snippet comparison and context-aware CS glossary.

### Runtime Transparency, Privacy & Performance
- **100% Client-Side Deterministic Engine:** C/C++, Python, Java, and JavaScript run inside deterministic subset interpreters (`MAX_STEPS = 400`); HTML/CSS runs in a CSP-hardened `sandbox="allow-scripts"` iframe blocking external network access (`connect-src 'none'`, `img-src 'self' data: blob:`).
- **Offline Rule-Based AI Coach (Disabled by Default):** Zero API keys or external LLM network requests.
- **Performance Architecture:** Structural snapshot sharing, bounded incremental stdout buffer (`200` lines / `8,192` chars max), bounded `48`-item container previews with overflow diff pinning, virtualized timeline rows, `180ms` debounced tracing, and React Error Boundaries.

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.6, Tailwind CSS 3.4, Lucide Icons
- **Build & Tooling:** Vite 6, Vitest 2

---

## Getting Started

### Prerequisites
- Node.js 18+ (tested with Node 26 / npm)

### Installation & Local Development
```bash
npm install
npm run dev
```

### Verification Commands
```bash
npx tsc --noEmit   # TypeScript type-check
npm test           # Run Vitest unit & regression suite
npm run build      # Build production bundle to dist/
npm run preview    # Preview built app locally
```

---

## Known Subset Limits

The built-in deterministic interpreters prioritize safe, predictable classroom traces over full compiler completeness:
- Execution terminates cleanly at **`MAX_STEPS = 400`** to prevent infinite loops from freezing the browser.
- Dynamic `new T[N]` allocations in C/C++ and Java are bounded to **`64` elements**; Python `range()` is bounded to **`101` elements**.
- Features outside each language's supported subset (e.g., third-party libraries, file/network I/O, STL containers in C++) are surfaced clearly in diagnostics and `Explain`.

---

## Developer

- **Name:** Abhishek
- **Role:** Founder & Developer
- **College:** SATI Vidisha (`B.Tech CSE Core`)
- **Created:** 2026
- **Email:** [abhishekahirwarabhishek94@gmail.com](mailto:abhishekahirwarabhishek94@gmail.com)
- **GitHub:** [github.com/abhishekahirwarabhishek94-beep](https://github.com/abhishekahirwarabhishek94-beep)
- **LinkedIn:** [linkedin.com/in/abhishek-ahirwar-ai](https://www.linkedin.com/in/abhishek-ahirwar-ai)

© 2026 Abhishek. All rights reserved.
