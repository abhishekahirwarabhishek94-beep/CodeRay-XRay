import { PresetSnippet } from '../types';

export const JAVA_PRESETS: PresetSnippet[] = [
  {
    id: 'java-pass-by-ref',
    language: 'java',
    title: 'Pass-by-Value vs. Object Reference',
    badge: 'JVM REFERENCES',
    description: 'Observe how Java copies primitive values vs object references onto the JVM stack.',
    code: `class Box {
    int value;
    Box(int v) {
        this.value = v;
    }
}

public class Main {
    static void modify(int num, Box box) {
        num = 999;
        box.value = 42;
    }

    public static void main(String[] args) {
        int x = 10;
        Box b = new Box(10);
        modify(x, b);

        System.out.println("x = " + x);
        System.out.println("b.value = " + b.value);
    }
}`,
  },
  {
    id: 'java-string-pool',
    language: 'java',
    title: 'String Pool vs. new String()',
    badge: 'STRING INTERN',
    description: 'Compare interned String literals sharing one pool object against explicit heap allocation via new String().',
    code: `public class Main {
    public static void main(String[] args) {
        String s1 = "CodeRay";
        String s2 = "CodeRay";
        String s3 = new String("CodeRay");

        System.out.println("s1 == s2: " + (s1 == s2));
        System.out.println("s1 == s3: " + (s1 == s3));
        System.out.println("s1.equals(s3): " + s1.equals(s3));
    }
}`,
  },
  {
    id: 'java-arrays-recursion',
    language: 'java',
    title: 'Arrays & Recursive Stack Frames',
    badge: 'JVM STACK',
    description: 'Visualize a heap int[] array alongside recursive method calls on the JVM stack.',
    code: `public class Main {
    static int sumArray(int[] arr, int idx) {
        if (idx >= arr.length) {
            return 0;
        }
        return arr[idx] + sumArray(arr, idx + 1);
    }

    public static void main(String[] args) {
        int[] nums = {5, 10, 15};
        int total = sumArray(nums, 0);
        System.out.println("Total = " + total);
    }
}`,
  },
];

export const JS_PRESETS: PresetSnippet[] = [
  {
    id: 'js-closures',
    language: 'javascript',
    title: 'Closures & Captured Heap Scope',
    badge: 'CLOSURE',
    description: 'See how a returned inner function keeps its parent count variable alive on the Heap after outer() pops.',
    code: `function makeCounter() {
    let count = 0;
    return function inc() {
        count += 1;
        return count;
    };
}

const counter = makeCounter();
const first = counter();
const second = counter();

console.log(\`Calls: \${first}, \${second}\`);`,
  },
  {
    id: 'js-object-aliasing',
    language: 'javascript',
    title: 'Object & Array Reference Aliasing',
    badge: 'ALIASES & SPREAD',
    description: 'Compare mutating a shared reference (alias = user) vs cloning with object spread ({ ...user }).',
    code: `const user = { name: "Grace", score: 80 };
const alias = user;
alias.score = 95;

const clone = { ...user, score: 100 };
const tags = ["js", "heap"];
tags.push("xray");

console.log("user:", user);
console.log("clone:", clone);
console.log("same ref:", user === alias);`,
  },
  {
    id: 'js-call-stack',
    language: 'javascript',
    title: 'Call Stack & Recursive Trace',
    badge: 'CALL STACK',
    description: 'Step through recursive function invocations as frames push onto and pop off the JS Call Stack.',
    code: `function sumTo(n) {
    if (n <= 1) {
        return n;
    }
    const sub = sumTo(n - 1);
    return n + sub;
}

const result = sumTo(4);
console.log("sumTo(4) =", result);`,
  },
];
