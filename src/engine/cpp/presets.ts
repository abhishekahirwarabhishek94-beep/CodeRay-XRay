import { PresetSnippet } from '../types';

export const CPP_PRESETS: PresetSnippet[] = [
  {
    id: 'cpp-basic-pointers',
    language: 'cpp',
    title: 'Basic Pointers & Dereferencing',
    badge: 'FUNDAMENTALS',
    description: 'Explore stack addresses, pointer storage (&x), dereferencing (*p), and reference aliases (int&).',
    code: `#include <iostream>

int main() {
    int x = 10;
    int* p = &x;
    int& ref = x;

    std::cout << "Before: x = " << x << std::endl;
    *p = 25;
    std::cout << "After *p = 25: ref = " << ref << std::endl;

    p = nullptr;
    return 0;
}`,
  },
  {
    id: 'cpp-malloc-free',
    language: 'cpp',
    title: 'C Dynamic Memory (malloc & free)',
    badge: 'C HEAP',
    description: 'Trace C-style heap allocation with malloc(), array indexing, printf(), and manual free().',
    code: `#include <stdio.h>
#include <stdlib.h>

int main() {
    int* arr = (int*)malloc(3 * sizeof(int));
    arr[0] = 10;
    arr[1] = 20;
    arr[2] = 30;

    printf("arr[1] = %d at %p\\n", arr[1], arr);

    free(arr);
    arr = NULL;
    return 0;
}`,
  },
  {
    id: 'cpp-stack-vs-heap',
    language: 'cpp',
    title: 'Stack vs. Heap (new & delete)',
    badge: 'DYNAMIC MEMORY',
    description: 'Compare automatic stack variables with dynamic heap allocations (new int, new int[3]) and proper cleanup.',
    code: `#include <iostream>

int main() {
    int stackVal = 7;
    int* heapInt = new int(42);
    int* arr = new int[3]{10, 20, 30};

    *heapInt = *heapInt + stackVal;
    arr[1] = 99;

    std::cout << "Heap int: " << *heapInt << std::endl;
    std::cout << "arr[1]: " << arr[1] << std::endl;

    delete heapInt;
    heapInt = nullptr;
    delete[] arr;
    arr = nullptr;

    return 0;
}`,
  },
  {
    id: 'cpp-memory-leak',
    language: 'cpp',
    title: 'Memory Leak Trap',
    badge: 'BUG: LEAK',
    description: 'See how overwriting a pointer or exiting a scope without calling delete orphans heap memory.',
    code: `#include <iostream>

int main() {
    int* ptr = new int(100);
    std::cout << "Allocated: " << *ptr << std::endl;

    // Trap 1: Overwriting ptr leaks 100!
    ptr = new int(200);

    {
        // Trap 2: Leaving scope leaks 300!
        int* temp = new int(300);
        *temp += 50;
    }

    delete ptr;
    ptr = nullptr;
    return 0;
}`,
  },
  {
    id: 'cpp-dangling-pointer',
    language: 'cpp',
    title: 'Dangling Pointer & Use-After-Free',
    badge: 'BUG: SEGFAULT',
    description: 'Watch a pointer remain aimed at FREED memory after delete, then trigger a Use-After-Free fault.',
    code: `#include <iostream>

int main() {
    int* ptr = new int(77);
    int* alias = ptr;

    std::cout << "Valid value: " << *ptr << std::endl;

    delete ptr;
    // ptr and alias are now DANGLING!

    std::cout << "Attempting Use-After-Free..." << std::endl;
    *alias = 999;

    return 0;
}`,
  },
  {
    id: 'cpp-double-pointer',
    language: 'cpp',
    title: 'Double Pointer (int**)',
    badge: 'INDIRECTION',
    description: 'Visualize multi-level pointer indirection (pp -> p -> val) and redirecting p through *pp.',
    code: `#include <iostream>

int main() {
    int a = 100;
    int b = 500;

    int* p = &a;
    int** pp = &p;

    **pp = 250;
    std::cout << "a is now: " << a << std::endl;

    // Redirect p to point at b via *pp
    *pp = &b;
    **pp = 777;

    std::cout << "*p is now: " << *p << std::endl;
    return 0;
}`,
  },
];
