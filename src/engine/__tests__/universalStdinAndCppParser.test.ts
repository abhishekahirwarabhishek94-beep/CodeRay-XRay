import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getLanguageConfig } from '../index';
import { traceCppExecution } from '../cpp/interpreter';
import { CodeEditorPane } from '../../components/CodeEditorPane';
import { createDebouncedTraceController } from '../../utils/debouncedTrace';

describe('Universal Stdin, Interactive Prompting & C/C++ Lexer/Parser Upgrades', () => {
  it('tokenizes and executes tight C/C++ operators without spaces (cout<<"*"<<" ", a=10, i<=n, cin>>x>>y)', () => {
    const code = `
#include <iostream>
using namespace std;
int main(){
  int a=10;int b=3;
  int sum=a+b;
  int n;
  cin>>n;
  for(int i=1;i<=n;i++){
    for(int j=1;j<=i;j++){
      cout<<"*"<<" ";
    }
    cout<<"\\n";
  }
  cout<<sum<<(1<<2);
  return 0;
}
`;
    const res = traceCppExecution(code, '3');
    expect(res.parseError).toBeUndefined();
    const last = res.frames[res.frames.length - 1];
    expect(last.halted).toBe(false);
    expect(last.stdoutText).toBe('* \n* * \n* * * \n134');
    const vars = last.stackFrames[0].variables;
    expect(vars.find((v) => v.name === 'n')?.value).toBe('3');
    expect(vars.find((v) => v.name === 'sum')?.value).toBe('13');
  });

  it('supports C++ forward declarations, array params, do-while, switch/break/continue, ternary, and std::string', () => {
    const code = `
#include <iostream>
#include <string>
using namespace std;

int sumArr(int arr[], int len);

int main() {
  int arr[4] = {2, 4, 6, 8};
  int total = sumArr(arr, 4);
  int label = (total > 15) ? 1 : 0;
  switch (label) {
    case 1:
      cout << "big:";
      break;
    default:
      cout << "small:";
  }
  int k = 0;
  do {
    k++;
    if (k == 2) continue;
    cout << k;
  } while (k < 3);
  std::string greeting = "hi";
  greeting += "!";
  cout << " " << greeting << "(" << greeting.length() << ")";
  return 0;
}

int sumArr(int arr[], int len) {
  int s = 0;
  for (int i = 0; i < len; i++) s += arr[i];
  return s;
}
`;
    const res = traceCppExecution(code);
    expect(res.parseError).toBeUndefined();
    const last = res.frames[res.frames.length - 1];
    expect(last.halted).toBe(false);
    expect(last.stdoutText).toBe('big:13 hi!(3)');
  });

  it('supports C/C++ chained cin >>, getline(cin, s), scanf(), and getchar() with live Stack memory updates', () => {
    const cppCode = `
#include <iostream>
#include <string>
using namespace std;
int main() {
  int a; double d; char ch; string word; string fullLine;
  cin >> a >> d >> ch >> word;
  cin.ignore();
  getline(cin, fullLine);
  cout << a << "|" << d << "|" << ch << "|" << word << "|" << fullLine;
  return 0;
}
`;
    const cppRes = traceCppExecution(cppCode, '42 3.5 Z hello\nworld peace');
    expect(cppRes.parseError).toBeUndefined();
    const lastCpp = cppRes.frames[cppRes.frames.length - 1];
    expect(lastCpp.halted).toBe(false);
    expect(lastCpp.stdoutText).toBe('42|3.5|Z|hello|world peace');
    const vars = lastCpp.stackFrames[0].variables;
    expect(vars.find((v) => v.name === 'a')?.value).toBe('42');
    expect(vars.find((v) => v.name === 'ch')?.value).toBe("'Z'");
    expect(vars.find((v) => v.name === 'fullLine')?.value).toBe('"world peace"');

    const cCode = `
#include <stdio.h>
int main() {
  int x; float y; char first;
  scanf("%d %f", &x, &y);
  getchar();
  first = getchar();
  printf("%d %.1f %c", x, y, first);
  return 0;
}
`;
    const cRes = traceCppExecution(cCode, '7 2.5\nK');
    expect(cRes.parseError).toBeUndefined();
    const lastC = cRes.frames[cRes.frames.length - 1];
    expect(lastC.halted).toBe(false);
    expect(lastC.stdoutText).toBe('7 2.5 K');
  });

  it('supports Python input(), int(input()), float(input()), input().split(), and map(int, input().split())', () => {
    const pyCode = `
name = input()
age = int(input())
gpa = float(input())
parts = input().split()
x, y = map(int, input().split())
print(name, age + 1, gpa, len(parts), x * y)
`;
    const pyRes = getLanguageConfig('python').trace(
      pyCode,
      'Ada\n20\n9.5\nred green blue\n6 7'
    );
    expect(pyRes.parseError).toBeUndefined();
    const last = pyRes.frames[pyRes.frames.length - 1];
    expect(last.halted).toBe(false);
    expect(last.stdoutText).toBe('Ada 21 9.5 3 42\n');
  });

  it('supports Java Scanner (nextInt, nextDouble, next, nextLine) and JS prompt()', () => {
    const javaCode = `
import java.util.Scanner;
public class Main {
  public static void main(String[] args) {
    Scanner sc = new Scanner(System.in);
    int n = sc.nextInt();
    double ratio = sc.nextDouble();
    String tag = sc.next();
    System.out.println(n + ":" + ratio + ":" + tag);
  }
}
`;
    const jRes = getLanguageConfig('java').trace(javaCode, '5 2.25 alpha');
    expect(jRes.parseError).toBeUndefined();
    const lastJ = jRes.frames[jRes.frames.length - 1];
    expect(lastJ.halted).toBe(false);
    expect(lastJ.stdoutText).toBe('5:2.25:alpha\n');

    const jsCode = `
const name = prompt("Name");
const count = Number(prompt("Count"));
console.log(name, count * 2);
`;
    const jsRes = getLanguageConfig('javascript').trace(jsCode, 'Sam\n9');
    expect(jsRes.parseError).toBeUndefined();
    const lastJs = jsRes.frames[jsRes.frames.length - 1];
    expect(lastJs.halted).toBe(false);
    expect(lastJs.stdoutText).toBe('Sam 18\n');
  });

  it('pauses cleanly with waitingForInput when stdin is empty across C++, Python, Java, and JS', () => {
    const cppPause = traceCppExecution('int main(){ int x; cin >> x; return 0; }', '');
    expect(cppPause.frames[cppPause.frames.length - 1].halted).toBe(false);
    expect(cppPause.frames[cppPause.frames.length - 1].waitingForInput).toMatchObject({
      promptLabel: 'x',
      expectedType: 'int',
    });

    const pyPause = getLanguageConfig('python').trace('v = int(input("Enter v:"))', '');
    expect(pyPause.frames[pyPause.frames.length - 1].halted).toBe(false);
    expect(pyPause.frames[pyPause.frames.length - 1].waitingForInput?.promptLabel).toBe('Enter v:');

    const javaPause = getLanguageConfig('java').trace(
      'public class Main { public static void main(String[] a){ Scanner s = new Scanner(System.in); int k = s.nextInt(); } }',
      ''
    );
    expect(javaPause.frames[javaPause.frames.length - 1].halted).toBe(false);
    expect(javaPause.frames[javaPause.frames.length - 1].waitingForInput?.promptLabel).toBe('Scanner.nextInt()');

    const jsPause = getLanguageConfig('javascript').trace('let k = prompt("Age");', '');
    expect(jsPause.frames[jsPause.frames.length - 1].halted).toBe(false);
    expect(jsPause.frames[jsPause.frames.length - 1].waitingForInput?.promptLabel).toBe('Age');
  });

  it('protects against infinite loops via the 2,000-step guard with a clear diagnostic', () => {
    const inf = traceCppExecution('int main() { while (true) { int a = 1; } return 0; }');
    const last = inf.frames[inf.frames.length - 1];
    expect(last.halted).toBe(true);
    expect(last.diagnostics.some((d) => d.message.includes('2000 steps'))).toBe(true);
  });

  it('renders Input (stdin) tab, inline interactive prompt on pause, and re-traces cleanly when stdin changes', () => {
    const paused = getLanguageConfig('cpp').trace('int main(){ int a; cin >> a; return 0; }', '');
    const pausedFrame = paused.frames[paused.frames.length - 1];

    const html = renderToStaticMarkup(
      React.createElement(CodeEditorPane, {
        language: 'cpp',
        code: 'int main(){ int a; cin >> a; return 0; }',
        onChangeCode: vi.fn(),
        stdin: '',
        onChangeStdin: vi.fn(),
        onSubmitInteractiveInput: vi.fn(),
        currentFrame: pausedFrame,
        stepIndex: paused.frames.length - 1,
        totalFrames: paused.frames.length,
        isPlaying: false,
        playSpeedMs: 750,
        onChangeSpeedMs: vi.fn(),
        onStepForward: vi.fn(),
        onStepBackward: vi.fn(),
        onRunAll: vi.fn(),
        onTogglePlay: vi.fn(),
        onReset: vi.fn(),
      })
    );

    expect(html).toContain('Input (stdin)');
    expect(html).toContain('aria-label="Interactive stdin input"');
    expect(html).toContain('awaiting <strong>a</strong> (int)');

    const commits: string[] = [];
    const ctrl = createDebouncedTraceController(
      (lang, src, stdin) => getLanguageConfig(lang).trace(src, stdin),
      (snap) => {
        const last = snap.result.frames[snap.result.frames.length - 1];
        commits.push(`${snap.stdin}:${last.stdoutText}`);
      }
    );
    ctrl.runImmediate('cpp', 'int main(){ int x; cin >> x; cout << x * 2; return 0; }', '21');
    expect(commits).toEqual(['21:42']);
    ctrl.dispose();
  });
});
