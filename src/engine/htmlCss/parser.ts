import { BoxModelMetrics, DomNodeSnapshot } from '../types';

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const SKIP_CHILDREN_ELEMENTS = new Set(['style', 'script']);

interface RawNode {
  tagName: string;
  attributes: Record<string, string>;
  textParts: string[];
  children: RawNode[];
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = val;
  }
  return attrs;
}

export interface HtmlParseResult {
  root: DomNodeSnapshot;
  warnings: { line: number; message: string }[];
}

export function parseHtmlDomTreeWithDiagnostics(source: string): HtmlParseResult {
  const root: RawNode = {
    tagName: 'body',
    attributes: {},
    textParts: [],
    children: [],
  };

  const cleaned = source
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const stack: { node: RawNode; line: number }[] = [{ node: root, line: 1 }];
  const warnings: { line: number; message: string }[] = [];
  const seenIds = new Map<string, number>();
  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g;

  const lineAt = (idx: number) => cleaned.slice(0, idx).split('\n').length;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    const textChunk = cleaned.slice(lastIndex, match.index).trim();
    const top = stack[stack.length - 1]?.node;
    if (textChunk && top && !SKIP_CHILDREN_ELEMENTS.has(top.tagName)) {
      top.textParts.push(textChunk.replace(/\s+/g, ' '));
    }

    const fullTag = match[0];
    const tagName = match[1].toLowerCase();
    const rawAttrs = match[2] ?? '';
    const selfClosing = match[3] === '/' || VOID_ELEMENTS.has(tagName);
    const isClosing = fullTag.startsWith('</');
    const lineNum = lineAt(match.index);

    if (isClosing) {
      if (VOID_ELEMENTS.has(tagName)) {
        warnings.push({
          line: lineNum,
          message: `Void element <${tagName}> does not take a closing tag </${tagName}>.`,
        });
      } else if (tagName !== 'html' && tagName !== 'head' && tagName !== 'body') {
        let matchedIdx = -1;
        for (let k = stack.length - 1; k >= 1; k--) {
          if (stack[k].node.tagName === tagName) {
            matchedIdx = k;
            break;
          }
        }
        if (matchedIdx === -1) {
          warnings.push({ line: lineNum, message: `Unexpected closing tag </${tagName}> with no matching opening tag.` });
        } else {
          if (matchedIdx < stack.length - 1) {
            const unclosed = stack[stack.length - 1];
            warnings.push({ line: unclosed.line, message: `Tag <${unclosed.node.tagName}> opened on line ${unclosed.line} was not closed before </${tagName}>.` });
          }
          stack.length = matchedIdx;
        }
      }
      lastIndex = tagRegex.lastIndex;
      continue;
    }

    if (tagName === 'html' || tagName === 'head') {
      lastIndex = tagRegex.lastIndex;
      continue;
    }
    if (tagName === 'body') {
      root.attributes = parseAttributes(rawAttrs);
      lastIndex = tagRegex.lastIndex;
      continue;
    }

    const attrs = parseAttributes(rawAttrs);
    if (attrs.id) {
      const firstSeenLine = seenIds.get(attrs.id);
      if (firstSeenLine !== undefined) {
        warnings.push({
          line: lineNum,
          message: `Duplicate id="${attrs.id}" on <${tagName}> (already declared on line ${firstSeenLine}). Element IDs should be unique in HTML.`,
        });
      } else {
        seenIds.set(attrs.id, lineNum);
      }
    }
    const node: RawNode = {
      tagName,
      attributes: attrs,
      textParts: [],
      children: [],
    };

    if (SKIP_CHILDREN_ELEMENTS.has(tagName)) {
      const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
      const rest = cleaned.slice(tagRegex.lastIndex);
      const closeMatch = closeRe.exec(rest);
      if (closeMatch) {
        if (tagName === 'style') {
          const cssBody = rest.slice(0, closeMatch.index);
          let braceBalance = 0;
          for (let ci = 0; ci < cssBody.length; ci++) {
            if (cssBody[ci] === '{') braceBalance++;
            else if (cssBody[ci] === '}') braceBalance--;
            if (braceBalance < 0) {
              warnings.push({ line: lineNum, message: 'CSS syntax warning: unexpected "}" inside <style> block.' });
              break;
            }
          }
          if (braceBalance > 0) {
            warnings.push({ line: lineNum, message: 'CSS syntax warning: unclosed "{" inside <style> block.' });
          }
        }
        tagRegex.lastIndex += closeMatch.index + closeMatch[0].length;
      } else {
        warnings.push({ line: lineNum, message: `Unclosed <${tagName}> block.` });
        tagRegex.lastIndex = cleaned.length;
      }
      lastIndex = tagRegex.lastIndex;
      continue;
    }

    stack[stack.length - 1].node.children.push(node);
    if (!selfClosing) {
      stack.push({ node, line: lineNum });
    }

    lastIndex = tagRegex.lastIndex;
  }

  const trailingText = cleaned.slice(lastIndex).trim();
  if (trailingText && stack[stack.length - 1]) {
    stack[stack.length - 1].node.textParts.push(trailingText.replace(/\s+/g, ' '));
  }

  for (let k = 1; k < stack.length; k++) {
    warnings.push({
      line: stack[k].line,
      message: `Unclosed <${stack[k].node.tagName}> tag opened on line ${stack[k].line}.`,
    });
  }

  const toSnapshot = (raw: RawNode, xrayId: string): DomNodeSnapshot => {
    const classStr = raw.attributes['class'] ?? '';
    const classList = classStr
      .split(/\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    const textPreview = raw.textParts.join(' ').trim();
    return {
      xrayId,
      tagName: raw.tagName,
      idAttr: raw.attributes['id'],
      classList,
      attributes: raw.attributes,
      textPreview: textPreview ? textPreview.slice(0, 48) : undefined,
      children: raw.children.map((child, idx) => toSnapshot(child, `${xrayId}.${idx}`)),
    };
  };

  return { root: toSnapshot(root, 'root'), warnings };
}

export function parseHtmlDomTree(source: string): DomNodeSnapshot {
  return parseHtmlDomTreeWithDiagnostics(source).root;
}

export const SANDBOX_HTML_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "child-src 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

function buildCspMetaTag(): string {
  return `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_HTML_CSP}" />`;
}

function injectInspectorAndCspIntoHtmlShell(source: string, inspectorScript: string): string {
  const cspMeta = buildCspMetaTag();
  let output = source;

  if (/<head[^>]*>/i.test(output)) {
    output = output.replace(/<head[^>]*>/i, (match) => `${match}\n${cspMeta}`);
  } else if (/<html[^>]*>/i.test(output)) {
    output = output.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${cspMeta}</head>`);
  } else {
    output = `${cspMeta}\n${output}`;
  }

  if (/<\/body>/i.test(output)) {
    return output.replace(/<\/body>/i, `${inspectorScript}</body>`);
  }
  return `${output}${inspectorScript}`;
}

export function buildSandboxedHtmlSrcDoc(source: string): string {
  const inspectorScript = `
<script>
(function() {
  const overlay = document.createElement('div');
  overlay.id = '__coderay_overlay';
  overlay.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;display:none;box-sizing:border-box;';

  const marginBox = document.createElement('div');
  marginBox.style.cssText = 'position:fixed;pointer-events:none;background:rgba(245,158,11,0.22);border:1px dashed rgba(245,158,11,0.75);box-sizing:border-box;';
  const paddingBox = document.createElement('div');
  paddingBox.style.cssText = 'position:fixed;pointer-events:none;background:rgba(16,185,129,0.22);border:1px solid rgba(16,185,129,0.7);box-sizing:border-box;';
  const contentBox = document.createElement('div');
  contentBox.style.cssText = 'position:fixed;pointer-events:none;background:rgba(56,189,248,0.26);border:1px solid rgba(56,189,248,0.9);box-sizing:border-box;';
  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;pointer-events:none;background:#0F1624;color:#38BDF8;font:600 11px monospace;padding:2px 6px;border-radius:4px;border:1px solid #1E293B;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.45);';

  overlay.appendChild(marginBox);
  overlay.appendChild(paddingBox);
  overlay.appendChild(contentBox);
  overlay.appendChild(label);

  function stampIds() {
    if (!document.body) return;
    document.body.setAttribute('data-xray-id', 'root');
    function walk(el, prefix) {
      let idx = 0;
      for (let i = 0; i < el.children.length; i++) {
        const child = el.children[i];
        if (child.id === '__coderay_overlay' || child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
        const cid = prefix + '.' + idx;
        idx++;
        child.setAttribute('data-xray-id', cid);
        walk(child, cid);
      }
    }
    walk(document.body, 'root');
  }

  function px(v) { return Math.round((parseFloat(v) || 0) * 10) / 10; }

  function inspectElement(el, postMetrics) {
    if (!el || !el.getBoundingClientRect) {
      overlay.style.display = 'none';
      return;
    }
    if (!overlay.parentNode && document.body) {
      document.body.appendChild(overlay);
    }
    const r = el.getBoundingClientRect();
    const cs = window.getComputedStyle(el);
    const mt = px(cs.marginTop), mr = px(cs.marginRight), mb = px(cs.marginBottom), ml = px(cs.marginLeft);
    const bt = px(cs.borderTopWidth), br = px(cs.borderRightWidth), bb = px(cs.borderBottomWidth), bl = px(cs.borderLeftWidth);
    const pt = px(cs.paddingTop), pr = px(cs.paddingRight), pb = px(cs.paddingBottom), pl = px(cs.paddingLeft);

    overlay.style.display = 'block';
    marginBox.style.left = (r.left - ml) + 'px';
    marginBox.style.top = (r.top - mt) + 'px';
    marginBox.style.width = (r.width + ml + mr) + 'px';
    marginBox.style.height = (r.height + mt + mb) + 'px';

    paddingBox.style.left = (r.left + bl) + 'px';
    paddingBox.style.top = (r.top + bt) + 'px';
    paddingBox.style.width = Math.max(0, r.width - bl - br) + 'px';
    paddingBox.style.height = Math.max(0, r.height - bt - bb) + 'px';

    const cw = Math.max(0, r.width - bl - br - pl - pr);
    const ch = Math.max(0, r.height - bt - bb - pt - pb);
    contentBox.style.left = (r.left + bl + pl) + 'px';
    contentBox.style.top = (r.top + bt + pt) + 'px';
    contentBox.style.width = cw + 'px';
    contentBox.style.height = ch + 'px';

    const tag = el.tagName.toLowerCase();
    const idPart = el.id ? '#' + el.id : '';
    const clsPart = typeof el.className === 'string' && el.className.trim()
      ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
      : '';
    const selectorLabel = tag + idPart + clsPart;

    label.textContent = selectorLabel + ' · ' + Math.round(r.width) + '×' + Math.round(r.height);
    label.style.left = Math.max(4, r.left) + 'px';
    label.style.top = (r.top > 26 ? r.top - 24 : r.bottom + 4) + 'px';

    if (postMetrics) {
      window.parent.postMessage({
        type: 'XRAY_METRICS',
        metrics: {
          xrayId: el.getAttribute('data-xray-id') || 'root',
          tagName: tag,
          selectorLabel: selectorLabel,
          width: Math.round(cw * 10) / 10,
          height: Math.round(ch * 10) / 10,
          margin: { top: mt, right: mr, bottom: mb, left: ml },
          border: { top: bt, right: br, bottom: bb, left: bl },
          padding: { top: pt, right: pr, bottom: pb, left: pl },
          display: cs.display,
          position: cs.position,
          boxSizing: cs.boxSizing
        }
      }, '*');
    }
  }

  window.addEventListener('message', function(e) {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'XRAY_INSPECT') {
      stampIds();
      if (!e.data.xrayId) {
        overlay.style.display = 'none';
        return;
      }
      if (typeof e.data.xrayId !== 'string' || !/^root(\\.\\d+){0,20}$/.test(e.data.xrayId)) {
        return;
      }
      const el = document.querySelector('[data-xray-id="' + e.data.xrayId + '"]');
      inspectElement(el, true);
    }
  });

  document.addEventListener('DOMContentLoaded', function() {
    stampIds();
    document.body.addEventListener('mouseover', function(e) {
      const target = e.target;
      if (target && target.getAttribute && target.getAttribute('data-xray-id')) {
        inspectElement(target, false);
      }
    });
    document.body.addEventListener('mouseleave', function() {
      overlay.style.display = 'none';
    });
    document.body.addEventListener('click', function(e) {
      const target = e.target;
      if (target && target.getAttribute && target.getAttribute('data-xray-id')) {
        e.preventDefault();
        inspectElement(target, true);
        window.parent.postMessage({
          type: 'XRAY_NODE_CLICKED',
          xrayId: target.getAttribute('data-xray-id')
        }, '*');
      }
    });
  });
})();
</script>`;

  const hasHtmlShell = /<html[\s>]/i.test(source);
  if (hasHtmlShell) {
    return injectInspectorAndCspIntoHtmlShell(source, inspectorScript);
  }

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
${buildCspMetaTag()}
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 16px;
    font-family: Inter, system-ui, -apple-system, sans-serif;
    background: #0B0F19;
    color: #E2E8F0;
  }
</style>
</head>
<body>
${source}
${inspectorScript}
</body>
</html>`;
}

export type ParsedSandboxMessage =
  | { type: 'XRAY_NODE_CLICKED'; xrayId: string }
  | { type: 'XRAY_METRICS'; metrics: BoxModelMetrics };

const SAFE_XRAY_ID_RE = /^root(\.\d+){0,20}$/;

function parseEdgeSizes(
  raw: unknown
): { top: number; right: number; bottom: number; left: number } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const top = obj.top;
  const right = obj.right;
  const bottom = obj.bottom;
  const left = obj.left;
  if (
    typeof top !== 'number' ||
    !Number.isFinite(top) ||
    typeof right !== 'number' ||
    !Number.isFinite(right) ||
    typeof bottom !== 'number' ||
    !Number.isFinite(bottom) ||
    typeof left !== 'number' ||
    !Number.isFinite(left)
  ) {
    return null;
  }
  return { top, right, bottom, left };
}

/**
 * Validates postMessage payloads coming from the sandboxed HTML/CSS iframe.
 * Returns null for any malformed, unexpected, or out-of-schema payload.
 */
export function parseSandboxMessage(data: unknown): ParsedSandboxMessage | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const msg = data as Record<string, unknown>;

  if (msg.type === 'XRAY_NODE_CLICKED') {
    if (typeof msg.xrayId !== 'string' || !SAFE_XRAY_ID_RE.test(msg.xrayId)) return null;
    return { type: 'XRAY_NODE_CLICKED', xrayId: msg.xrayId };
  }

  if (msg.type === 'XRAY_METRICS') {
    const raw = msg.metrics;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const m = raw as Record<string, unknown>;
    if (typeof m.xrayId !== 'string' || !SAFE_XRAY_ID_RE.test(m.xrayId)) return null;
    if (typeof m.tagName !== 'string' || !/^[a-z0-9-]{1,32}$/i.test(m.tagName)) return null;
    if (typeof m.selectorLabel !== 'string' || m.selectorLabel.length > 160) return null;
    if (typeof m.width !== 'number' || !Number.isFinite(m.width) || m.width < 0) return null;
    if (typeof m.height !== 'number' || !Number.isFinite(m.height) || m.height < 0) return null;

    const margin = parseEdgeSizes(m.margin);
    const border = parseEdgeSizes(m.border);
    const padding = parseEdgeSizes(m.padding);
    if (!margin || !border || !padding) return null;

    if (
      typeof m.display !== 'string' ||
      m.display.length > 48 ||
      typeof m.position !== 'string' ||
      m.position.length > 48 ||
      typeof m.boxSizing !== 'string' ||
      m.boxSizing.length > 48
    ) {
      return null;
    }

    return {
      type: 'XRAY_METRICS',
      metrics: {
        xrayId: m.xrayId,
        tagName: m.tagName,
        selectorLabel: m.selectorLabel,
        width: m.width,
        height: m.height,
        margin,
        border,
        padding,
        display: m.display,
        position: m.position,
        boxSizing: m.boxSizing,
      },
    };
  }

  return null;
}
