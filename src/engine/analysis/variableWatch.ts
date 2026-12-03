import { HeapBlock, HeapObjectSnapshot, StackVariable, VisualizerFrame, WatchedVariable } from '../types';

interface FrameLookupIndex {
  stackTargetByAddress: Map<string, StackVariable>;
  heapBlockByAddress: Map<string, HeapBlock>;
  heapObjectById: Map<string, HeapObjectSnapshot>;
}

function buildFrameLookupIndex(frame: VisualizerFrame): FrameLookupIndex {
  const stackTargetByAddress = new Map<string, StackVariable>();
  for (const sf of frame.stackFrames) {
    for (const sv of sf.variables) {
      if (!sv.isReference && !stackTargetByAddress.has(sv.address)) {
        stackTargetByAddress.set(sv.address, sv);
      }
    }
  }

  const heapBlockByAddress = new Map<string, HeapBlock>();
  for (const b of frame.heapBlocks) {
    heapBlockByAddress.set(b.address, b);
  }

  const heapObjectById = new Map<string, HeapObjectSnapshot>();
  if (frame.heapObjects) {
    for (const o of frame.heapObjects) {
      heapObjectById.set(o.id, o);
    }
  }

  return { stackTargetByAddress, heapBlockByAddress, heapObjectById };
}

function resolveDisplayWithTarget(
  frame: VisualizerFrame,
  index: FrameLookupIndex,
  stackVar: StackVariable
): { value: string; mem: string } {
  const baseValue = stackVar.value;

  if (frame.mode === 'raw-memory') {
    const status = stackVar.pointerTargetStatus;
    if (stackVar.isPointer) {
      if (status === 'null') {
        return { value: baseValue, mem: `${stackVar.address} -> nullptr (0x0)` };
      }
      if (status === 'uninitialized') {
        return { value: baseValue, mem: `${stackVar.address} (uninitialized)` };
      }
      const heapHit = index.heapBlockByAddress.get(baseValue);
      if (heapHit) {
        const preview = heapHit.isArray ? `[${heapHit.values.join(', ')}]` : heapHit.values[0];
        return {
          value: baseValue,
          mem: `${stackVar.address} -> ${baseValue} [${heapHit.status}: ${preview}]`,
        };
      }
      const stackTarget = index.stackTargetByAddress.get(baseValue);
      if (stackTarget) {
        return {
          value: baseValue,
          mem: `${stackVar.address} -> ${stackTarget.name} (${baseValue})`,
        };
      }
      if (status === 'dangling') {
        return { value: baseValue, mem: `${stackVar.address} -> DANGLING (${baseValue})` };
      }
      return { value: baseValue, mem: `${stackVar.address} -> ${baseValue}` };
    }
    if (stackVar.isReference) {
      return { value: baseValue, mem: `alias @ ${stackVar.address}` };
    }
    return { value: baseValue, mem: `stack @ ${stackVar.address}` };
  }

  // Object-graph mode (Python, Java, JS)
  if (stackVar.targetObjectId) {
    const obj = index.heapObjectById.get(stackVar.targetObjectId);
    if (obj) {
      const preview = obj.scalarPreview ?? obj.entries.map((e) => `${e.key}:${e.value}`).join(', ');
      return {
        value: `${obj.typeName} (${preview})`,
        mem: `${obj.label} · refs:${obj.refCount}`,
      };
    }
  }

  return { value: baseValue, mem: stackVar.address };
}

export function buildVariableWatch(frames: VisualizerFrame[], stepIndex: number): WatchedVariable[] {
  const current = frames[stepIndex];
  if (!current) return [];
  const prev = stepIndex > 0 ? frames[stepIndex - 1] : undefined;

  const currentIndex = buildFrameLookupIndex(current);
  const prevMap = new Map<string, { value: string; mem: string }>();
  if (prev) {
    const prevIndex = buildFrameLookupIndex(prev);
    for (const sf of prev.stackFrames) {
      for (const v of sf.variables) {
        const resolved = resolveDisplayWithTarget(prev, prevIndex, v);
        prevMap.set(`${sf.name}::${v.name}`, resolved);
      }
    }
  }

  const watched: WatchedVariable[] = [];
  for (const sf of current.stackFrames) {
    for (const v of sf.variables) {
      const resolved = resolveDisplayWithTarget(current, currentIndex, v);
      const key = `${sf.name}::${v.name}`;
      const prevEntry = prevMap.get(key);
      const isNew = prev ? !prevEntry : true;
      const changed = Boolean(
        v.justUpdated ||
          (prevEntry && (prevEntry.value !== resolved.value || prevEntry.mem !== resolved.mem))
      );

      watched.push({
        id: v.id,
        name: v.name,
        type: v.type,
        currentValue: resolved.value,
        previousValue: prevEntry ? prevEntry.value : null,
        changed,
        isNew: Boolean(prev && isNew),
        scope: sf.name,
        memoryInfo: resolved.mem,
      });
    }
  }

  return watched;
}
