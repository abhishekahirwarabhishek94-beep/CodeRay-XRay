import { PresetSnippet } from '../types';

export const PYTHON_PRESETS: PresetSnippet[] = [
  {
    id: 'py-list-aliasing',
    language: 'python',
    title: 'List Reference Aliasing',
    badge: 'ALIASES & REFS',
    description: 'See how b = a shares the same heap list object while c = a.copy() creates an independent list.',
    code: `a = [10, 20, 30]
b = a
b.append(40)

c = a.copy()
c[0] = 999

print("a:", a)
print("b:", b)
print("c:", c)
print("a is b:", a is b)`,
  },
  {
    id: 'py-recursion-stack',
    language: 'python',
    title: 'Recursion Call Stack',
    badge: 'CALL STACK',
    description: 'Watch stack frames grow downward during recursive factorial calls and unwind as values return.',
    code: `def factorial(n):
    if n <= 1:
        return 1
    prev = factorial(n - 1)
    result = n * prev
    return result

ans = factorial(4)
print(f"4! = {ans}")`,
  },
  {
    id: 'py-dict-mutation',
    language: 'python',
    title: 'Dictionary Mutation in Function',
    badge: 'MUTABLE OBJECT',
    description: 'Pass a dict reference into a function and observe in-place mutation reflected in the caller.',
    code: `def promote(user, bonus):
    user["level"] += 1
    user["score"] += bonus

profile = {"name": "Ada", "level": 2, "score": 80}
promote(profile, 15)

print("Updated:", profile)`,
  },
];
