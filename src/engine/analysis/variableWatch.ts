import { VisualizerFrame, WatchedVariable } from '../types';

function resolveDisplayWithTarget(frame: VisualizerFrame, varId: string, baseValue: string, targetObjectId?: string): { value: string; mem: string } {
  const stackVar = frame.stackFrames.flatMap((f) => f.variables).find((v) => v.id === varId);
  if (!stackVar) return { value: baseValue, mem: 'stack' };

  if (frame.mode === 'raw-memory') {
    const status = stackVar.pointerTargetStatus;
    if (stackVar.isPointer) {
      const mem =
        status === 'null'
          ? `${stackVar.address} -> nullptr`
          : status === 'dangling'
            ? `${stackVar.address} -> DANGLING (${baseValue})`
            : `${stackVar.address} -> ${baseValue}`;
      return { value: baseValue, mem };
    }
    if (stackVar.isReference) {
      return { value: baseValue, mem: `alias @ ${stackVar.address}` };
    }
    return { value: baseValue, mem: `stack @ ${stackVar.address}` };
  }

  // Object-graph mode (Python, Java, JS)
  if (targetObjectId && frame.heapObjects) {
    const obj = frame.heapObjects.find((o) => o.id === targetObjectId);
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

  const prevMap = new Map<string, { value: string }>();
  if (prev) {
    for (const sf of prev.stackFrames) {
      for (const v of sf.variables) {
        const resolved = resolveDisplayWithTarget(prev, v.id, v.value, v.targetObjectId);
        prevMap.set(`${sf.name}::${v.name}`, { value: resolved.value });
      }
    }
  }

  const watched: WatchedVariable[] = [];
  for (const sf of current.stackFrames) {
    for (const v of sf.variables) {
      const resolved = resolveDisplayWithTarget(current, v.id, v.value, v.targetObjectId);
      const key = `${sf.name}::${v.name}`;
      const prevEntry = prevMap.get(key);
      const isNew = prev ? !prevEntry : true;
      const changed = Boolean(v.justUpdated || (prevEntry && prevEntry.value !== resolved.value));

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
