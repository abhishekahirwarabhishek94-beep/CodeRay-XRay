import { FlowchartEdge, FlowchartGraph, FlowchartNode, LanguageId } from '../types';

export function buildFlowchart(source: string, language: LanguageId): FlowchartGraph {
  const lines = source.split(/\r?\n/);
  const nodes: FlowchartNode[] = [];
  const edges: FlowchartEdge[] = [];

  let seq = 1;
  let y = 24;
  const centerX = 200;
  const stepY = 76;

  const pushNode = (
    kind: FlowchartNode['kind'],
    label: string,
    line: number,
    x = centerX
  ): FlowchartNode => {
    const node: FlowchartNode = {
      id: `fc_${seq++}`,
      kind,
      label: label.length > 34 ? label.slice(0, 31) + '...' : label,
      line,
      x,
      y,
    };
    nodes.push(node);
    y += stepY;
    return node;
  };

  const link = (from: string, to: string, label?: string, isLoopBack = false) => {
    edges.push({
      id: `fce_${edges.length + 1}`,
      from,
      to,
      label,
      isLoopBack,
    });
  };

  const startNode = pushNode('start', language === 'htmlcss' ? 'Start: Parse HTML/CSS' : 'Start Program', 1);
  let prevId = startNode.id;

  if (language === 'htmlcss') {
    const parseDom = pushNode('process', 'Build DOM Tree & Styles', 1);
    link(prevId, parseDom.id);
    const renderNode = pushNode('output', 'Render Sandboxed Preview', Math.max(1, lines.length));
    link(parseDom.id, renderNode.id);
    const endNode = pushNode('end', 'Inspect Box Model', Math.max(1, lines.length));
    link(renderNode.id, endNode.id);
    return { nodes, edges };
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const trimmed = lines[i].trim();

    if (
      !trimmed ||
      trimmed.startsWith('//') ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('using ') ||
      trimmed === '{' ||
      trimmed === '}' ||
      trimmed === '};'
    ) {
      continue;
    }

    // Skip boilerplate class/main headers to keep flowchart focused on execution flow
    if (/^(public\s+class|class\s+\w+\s*\{|int\s+main\s*\(|public\s+static\s+void\s+main)/.test(trimmed)) {
      const fnLabel = trimmed.replace(/\{$/, '').trim();
      const n = pushNode('process', `Enter ${fnLabel}`, lineNum);
      link(prevId, n.id);
      prevId = n.id;
      continue;
    }

    if (/^(if|elif|else\s+if)\b/.test(trimmed)) {
      const cond = trimmed.replace(/^(if|elif|else\s+if)\s*\(?/, '').replace(/\)?\s*[:{]?\s*$/, '');
      const dec = pushNode('decision', `${cond}?`, lineNum);
      link(prevId, dec.id);
      prevId = dec.id;
      continue;
    }

    if (/^(for|while)\b/.test(trimmed)) {
      const cond = trimmed.replace(/^(for|while)\s*\(?/, '').replace(/\)?\s*[:{]?\s*$/, '');
      const dec = pushNode('decision', `Loop: ${cond || 'condition'}`, lineNum);
      link(prevId, dec.id);
      // Show loop back-edge visually on the decision node
      link(dec.id, dec.id, 'Repeat', true);
      prevId = dec.id;
      continue;
    }

    if (/\b(std::cout|cout|printf|print\s*\(|System\.out\.|console\.log)/.test(trimmed)) {
      const out = pushNode('output', `Output: ${trimmed.replace(/;$/, '')}`, lineNum);
      link(prevId, out.id);
      prevId = out.id;
      continue;
    }

    if (/\b(cin|scanf|input\s*\(|Scanner)/.test(trimmed)) {
      const inp = pushNode('input', `Input: ${trimmed.replace(/;$/, '')}`, lineNum);
      link(prevId, inp.id);
      prevId = inp.id;
      continue;
    }

    if (/^return\b/.test(trimmed)) {
      const ret = pushNode('process', trimmed.replace(/;$/, ''), lineNum);
      link(prevId, ret.id);
      prevId = ret.id;
      continue;
    }

    const proc = pushNode('process', trimmed.replace(/;$/, ''), lineNum);
    link(prevId, proc.id);
    prevId = proc.id;

    // Guard very long files so SVG flowchart stays clean and snappy
    if (nodes.length >= 24) break;
  }

  const endNode = pushNode('end', 'End Execution', Math.max(1, lines.length));
  link(prevId, endNode.id);

  return { nodes, edges };
}
