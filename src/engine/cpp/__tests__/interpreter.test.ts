import { describe, expect, it } from 'vitest';
import { traceCppExecution } from '../interpreter';
import { CPP_PRESETS } from '../presets';

describe('CodeRay C / C++ Execution Tracer', () => {
  it('runs all C/C++ presets deterministically without parse errors', () => {
    for (const preset of CPP_PRESETS) {
      const res = traceCppExecution(preset.code);
      expect(res.parseError).toBeUndefined();
      expect(res.frames.length).toBeGreaterThan(2);
    }
  });

  it('supports C malloc(), array indexing, printf(), and free()', () => {
    const preset = CPP_PRESETS.find((p) => p.id === 'cpp-malloc-free')!;
    const res = traceCppExecution(preset.code);
    const last = res.frames[res.frames.length - 1];
    expect(last.halted).toBe(false);
    expect(last.stdoutText).toContain('arr[1] = 20 at 0x55a012c0');
    expect(last.heapBlocks).toHaveLength(1);
    expect(last.heapBlocks[0].status).toBe('FREED');
    expect(last.heapBlocks[0].values).toEqual(['10', '20', '30']);
  });

  it('detects leaks when malloc() is not freed', () => {
    const code = `
      int main() {
        int* p = (int*)malloc(sizeof(int));
        *p = 55;
        return 0;
      }
    `;
    const res = traceCppExecution(code);
    const last = res.frames[res.frames.length - 1];
    expect(last.heapBlocks[0].status).toBe('LEAKED');
    expect(last.diagnostics.some((d) => d.code === 'MEMORY_LEAK')).toBe(true);
  });

  it('detects double free on free(ptr)', () => {
    const code = `
      int main() {
        int* p = (int*)malloc(4);
        free(p);
        free(p);
        return 0;
      }
    `;
    const res = traceCppExecution(code);
    const last = res.frames[res.frames.length - 1];
    expect(last.halted).toBe(true);
    expect(last.diagnostics.some((d) => d.code === 'DOUBLE_FREE')).toBe(true);
  });

  it('handles basic pointers, dereferencing, references, and nullptr', () => {
    const code = `
      int main() {
        int x = 10;
        int* p = &x;
        int& ref = x;
        *p = 25;
        std::cout << x << " " << ref << std::endl;
        p = nullptr;
        return 0;
      }
    `;
    const res = traceCppExecution(code);
    const last = res.frames[res.frames.length - 1];
    expect(last.halted).toBe(false);
    expect(last.stdoutText).toBe('25 25\n');
    const vars = last.stackFrames[0].variables;
    expect(vars.find((v) => v.name === 'x')?.value).toBe('25');
    expect(vars.find((v) => v.name === 'ref')?.value).toBe('25');
    expect(vars.find((v) => v.name === 'p')?.value).toBe('nullptr');
    expect(vars.find((v) => v.name === 'p')?.pointerTargetStatus).toBe('null');
  });

  it('detects memory leaks on pointer overwrite, scope exit, and program exit', () => {
    const preset = CPP_PRESETS.find((p) => p.id === 'cpp-memory-leak')!;
    const res = traceCppExecution(preset.code);
    const last = res.frames[res.frames.length - 1];
    const leaked = last.heapBlocks.filter((b) => b.status === 'LEAKED');
    expect(leaked).toHaveLength(2);
    expect(last.diagnostics.filter((d) => d.code === 'MEMORY_LEAK')).toHaveLength(2);
  });

  it('detects dangling pointer warning after delete and halts on Use-After-Free', () => {
    const preset = CPP_PRESETS.find((p) => p.id === 'cpp-dangling-pointer')!;
    const res = traceCppExecution(preset.code);
    const last = res.frames[res.frames.length - 1];
    expect(last.halted).toBe(true);
    expect(last.diagnostics.some((d) => d.code === 'DANGLING_POINTER')).toBe(true);
    expect(last.diagnostics.some((d) => d.code === 'SEGFAULT_UAF')).toBe(true);
  });

  it('traces double pointers (int**) and pointer redirection via *pp', () => {
    const preset = CPP_PRESETS.find((p) => p.id === 'cpp-double-pointer')!;
    const res = traceCppExecution(preset.code);
    const last = res.frames[res.frames.length - 1];
    expect(last.halted).toBe(false);
    expect(last.stdoutText).toContain('a is now: 250');
    expect(last.stdoutText).toContain('*p is now: 777');
  });
});
