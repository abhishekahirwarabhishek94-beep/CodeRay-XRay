import { HeapBlock, HeapObjectSnapshot, StackVariable, VisualizerFrame, WatchedVariable } from '../types';

const MAX_WATCH_PREVIEW_ENTRIES = 12;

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

function formatBoundedArrayPreview(values: string[]): string {
  if (values.length <= MAX_WATCH_PREVIEW_ENTRIES) {
    return `[${values.join(', ')}]`;
  }
  const head = values.slice(0, MAX_WATCH_PREVIEW_ENTRIES).join(', ');
  return `[${head}, ... +${values.length - MAX_WATCH_PREVIEW_ENTRIES} more]`;
}

function formatBoundedObjectPreview(obj: HeapObjectSnapshot): string {
  if (obj.scalarPreview !== undefined) return obj.scalarPreview;
  if (obj.entries.length <= MAX_WATCH_PREVIEW_ENTRIES) {
    return obj.entries.map((e) => `${e.key}:${e.value}`).join(', ');
  }
  const head = obj.entries
    .slice(0, MAX_WATCH_PREVIEW_ENTRIES)
    .map((e) => `${e.key}:${e.value}`)
    .join(', ');
  return `${head}, ... +${obj.entries.length - MAX_WATCH_PREVIEW_ENTRIES} more`;
}

function findFirstChangedOverflowLabel(
  mode: VisualizerFrame['mode'],
  cur: StackVariable,
  curIdx: FrameLookupIndex,
  prevIdx?: FrameLookupIndex
): { targetUpdated: boolean; overflowNote?: string } {
  if (mode === 'raw-memory') {
    if (!cur.isPointer) return { targetUpdated: false };
    const block = curIdx.heapBlockByAddress.get(cur.value);
    if (!block) return { targetUpdated: false };
    const prevBlock = prevIdx?.heapBlockByAddress.get(cur.value);
    const targetUpdated = Boolean(
      block.justUpdated ||
        (prevBlock && (block.status !== prevBlock.status || block.values.length !== prevBlock.values.length))
    );
    if (block.isArray && prevBlock && block.values.length > MAX_WATCH_PREVIEW_ENTRIES) {
      const common = Math.min(block.values.length, prevBlock.values.length);
      for (let i = MAX_WATCH_PREVIEW_ENTRIES; i < common; i++) {
        if (block.values[i] !== prevBlock.values[i]) {
          return {
            targetUpdated: true,
            overflowNote: ` @ [${i}]=${block.values[i]}`,
          };
        }
      }
    }
    return { targetUpdated };
  }

  if (cur.targetObjectId) {
    const obj = curIdx.heapObjectById.get(cur.targetObjectId);
    if (!obj) return { targetUpdated: false };
    const prevObj = prevIdx?.heapObjectById.get(cur.targetObjectId);
    const targetUpdated = Boolean(
      obj.justUpdated ||
        (prevObj &&
          (obj.entries !== prevObj.entries ||
            obj.refCount !== prevObj.refCount ||
            obj.typeName !== prevObj.typeName))
    );
    if (
      prevObj &&
      obj.entries !== prevObj.entries &&
      obj.entries.length > MAX_WATCH_PREVIEW_ENTRIES
    ) {
      const common = Math.min(obj.entries.length, prevObj.entries.length);
      for (let i = MAX_WATCH_PREVIEW_ENTRIES; i < common; i++) {
        if (obj.entries[i].value !== prevObj.entries[i].value || obj.entries[i].key !== prevObj.entries[i].key) {
          return {
            targetUpdated: true,
            overflowNote: ` @ ${obj.entries[i].key}:${obj.entries[i].value}`,
          };
        }
      }
      if (obj.entries.length > prevObj.entries.length) {
        const last = obj.entries[obj.entries.length - 1];
        return {
          targetUpdated: true,
          overflowNote: ` @ ${last.key}:${last.value}`,
        };
      }
    }
    return { targetUpdated };
  }

  return { targetUpdated: false };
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
        const preview = heapHit.isArray
          ? formatBoundedArrayPreview(heapHit.values)
          : heapHit.values[0];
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
      const preview = formatBoundedObjectPreview(obj);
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
  const prevIndex = prev ? buildFrameLookupIndex(prev) : undefined;
  const prevMap = new Map<string, { value: string; mem: string }>();
  if (prev && prevIndex) {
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
      const { targetUpdated, overflowNote } = findFirstChangedOverflowLabel(
        current.mode,
        v,
        currentIndex,
        prevIndex
      );
      const key = `${sf.name}::${v.name}`;
      const prevEntry = prevMap.get(key);
      const isNew = prev ? !prevEntry : true;
      const changed = Boolean(
        v.justUpdated ||
          targetUpdated ||
          (prevEntry && (prevEntry.value !== resolved.value || prevEntry.mem !== resolved.mem))
      );

      watched.push({
        id: v.id,
        name: v.name,
        type: v.type,
        currentValue: overflowNote ? `${resolved.value}${overflowNote}` : resolved.value,
        previousValue: prevEntry ? prevEntry.value : null,
        changed,
        isNew: Boolean(prev && isNew),
        scope: sf.name,
        memoryInfo: overflowNote ? `${resolved.mem}${overflowNote}` : resolved.mem,
      });
    }
  }

  return watched;
}
