import { describe, expect, it } from 'vitest';
import { StdoutBuffer } from '../utils/stdoutBuffer';
import { getLanguageConfig } from '../index';

describe('Part 5.7 Phase 1: Bounded Incremental StdoutBuffer & Snapshot Compatibility', () => {
  it('handles empty stdout and reuses the frozen snapshot when nothing changes', () => {
    const buf = new StdoutBuffer();
    const s0 = buf.getSnapshot();
    expect(s0.stdout).toEqual([]);
    expect(s0.stdoutText).toBe('');
    expect(s0.truncated).toBe(false);
    expect(Object.isFrozen(s0.stdout)).toBe(true);

    buf.append('');
    const s1 = buf.getSnapshot();
    expect(s1).toBe(s0);
  });

  it('matches standard join/split semantics for normal output and tricky newline chunks', () => {
    const buf = new StdoutBuffer();
    buf.append('hello');
    expect(buf.getSnapshot()).toEqual({
      stdout: ['hello'],
      stdoutText: 'hello',
      truncated: false,
    });

    buf.append(' world\nline2');
    expect(buf.getSnapshot()).toEqual({
      stdout: ['hello world', 'line2'],
      stdoutText: 'hello world\nline2',
      truncated: false,
    });

    buf.append('\n\n');
    expect(buf.getSnapshot()).toEqual({
      stdout: ['hello world', 'line2', '', ''],
      stdoutText: 'hello world\nline2\n\n',
      truncated: false,
    });

    // Unchanged snapshot returns exact cached object
    expect(buf.getSnapshot()).toBe(buf.getSnapshot());
  });

  it('truncates oversized line-heavy stdout cleanly while preserving newest lines', () => {
    const buf = new StdoutBuffer(10, 4096);
    for (let i = 0; i < 25; i++) {
      buf.append(`row-${i}\n`);
    }
    const snap = buf.getSnapshot();
    expect(snap.truncated).toBe(true);
    expect(snap.stdout[0]).toContain('stdout truncated');
    expect(snap.stdout[0]).toContain('omitted 15 earlier lines');
    expect(snap.stdoutText).toContain('row-24');
    expect(snap.stdoutText).toContain('row-15');
    expect(snap.stdoutText).not.toContain('row-0\n');
    expect(snap.stdoutText).not.toContain('row-14\n');
  });

  it('truncates single massive lines exceeding character budget while preserving newest tail', () => {
    const buf = new StdoutBuffer(200, 128);
    buf.append('A'.repeat(200) + 'TAIL_END');
    const snap = buf.getSnapshot();
    expect(snap.truncated).toBe(true);
    expect(snap.stdout[0]).toContain('stdout truncated');
    expect(snap.stdout[0]).toContain('earlier chars');
    expect(snap.stdoutText.endsWith('TAIL_END')).toBe(true);
  });

  it('preserves exact frame.stdout and frame.stdoutText across Python, JavaScript, and Java traces', () => {
    const py = getLanguageConfig('python').trace(`i = 0\nwhile i < 5:\n    print("py", i)\n    i += 1`);
    const js = getLanguageConfig('javascript').trace(`for (let i = 0; i < 5; i++) { console.log("js", i); }`);
    const java = getLanguageConfig('java').trace(`public class Main {
  public static void main(String[] args) {
    System.out.print("A");
    System.out.print("B");
    System.out.println("C");
    System.out.println("D");
  }
}`);
    const pyLast = py.frames[py.frames.length - 1];
    expect(pyLast.stdoutText).toBe('py 0\npy 1\npy 2\npy 3\npy 4\n');
    expect(pyLast.stdout).toEqual(['py 0', 'py 1', 'py 2', 'py 3', 'py 4', '']);

    const jsLast = js.frames[js.frames.length - 1];
    expect(jsLast.stdoutText).toBe('js 0\njs 1\njs 2\njs 3\njs 4\n');
    expect(jsLast.stdout).toEqual(['js 0', 'js 1', 'js 2', 'js 3', 'js 4', '']);

    const javaLast = java.frames[java.frames.length - 1];
    expect(javaLast.stdoutText).toBe('ABC\nD\n');
    expect(javaLast.stdout).toEqual(['ABC', 'D', '']);

    // Long loop within 400 steps stays completely intact (< 200 lines & < 8192 chars)
    const pyLong = getLanguageConfig('python').trace(`i = 0\nwhile i < 120:\n    print("row", i)\n    i += 1`);
    const lastLong = pyLong.frames[pyLong.frames.length - 1];
    expect(lastLong.stdoutText.startsWith('row 0\n')).toBe(true);
    expect(lastLong.stdoutText.endsWith('row 119\n')).toBe(true);
    expect(lastLong.stdoutText).not.toContain('stdout truncated');
  });
});
