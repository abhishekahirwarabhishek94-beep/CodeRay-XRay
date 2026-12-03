export const DEFAULT_CONTAINER_PREVIEW_LIMIT = 48;
export const MAX_OVERFLOW_UPDATED_PINS = 8;

export interface ContainerPreviewPlan {
  total: number;
  visibleCount: number;
  hiddenCount: number;
  isTruncated: boolean;
  overflowUpdatedIndices: number[];
  extraUpdatedCount: number;
}

/**
 * Extracts a trailing/targeted array index hint like `[75]` from step explanations
 * or statement text as a fallback when no previous frame is provided.
 */
export function extractIndexHint(text?: string): number | null {
  if (!text) return null;
  const match = text.match(/\[(\d+)\]\s*(?:[+\-*/%]?=)/) ?? text.match(/\[(\d+)\]/);
  if (!match) return null;
  const idx = Number(match[1]);
  return Number.isInteger(idx) && idx >= 0 ? idx : null;
}

/**
 * Computes a bounded preview window [0..visibleCount) plus recently updated
 * indices falling outside the initial preview so modifications stay discoverable.
 */
export function computeContainerPreviewPlan(params: {
  totalItems: number;
  isExpanded: boolean;
  maxPreview?: number;
  prevItemsCount?: number;
  getValueAt: (index: number) => string;
  getPrevValueAt?: (index: number) => string;
  hintText?: string;
  justUpdated?: boolean;
}): ContainerPreviewPlan {
  const {
    totalItems,
    isExpanded,
    maxPreview = DEFAULT_CONTAINER_PREVIEW_LIMIT,
    prevItemsCount,
    getValueAt,
    getPrevValueAt,
    hintText,
    justUpdated,
  } = params;

  if (totalItems <= maxPreview || isExpanded) {
    return {
      total: totalItems,
      visibleCount: totalItems,
      hiddenCount: 0,
      isTruncated: false,
      overflowUpdatedIndices: [],
      extraUpdatedCount: 0,
    };
  }

  const updatedSet = new Set<number>();

  if (prevItemsCount !== undefined && getPrevValueAt) {
    const commonCount = Math.min(totalItems, prevItemsCount);
    for (let i = maxPreview; i < commonCount; i++) {
      if (getValueAt(i) !== getPrevValueAt(i)) {
        updatedSet.add(i);
      }
    }
    if (totalItems > prevItemsCount) {
      const firstNew = Math.max(maxPreview, prevItemsCount);
      for (let i = firstNew; i < totalItems; i++) {
        updatedSet.add(i);
      }
    }
  } else if (justUpdated) {
    const hint = extractIndexHint(hintText);
    if (hint !== null && hint >= maxPreview && hint < totalItems) {
      updatedSet.add(hint);
    }
  }

  const sorted = Array.from(updatedSet).sort((a, b) => a - b);
  const extraUpdatedCount =
    sorted.length > MAX_OVERFLOW_UPDATED_PINS
      ? sorted.length - MAX_OVERFLOW_UPDATED_PINS
      : 0;
  const overflowUpdatedIndices =
    sorted.length > MAX_OVERFLOW_UPDATED_PINS
      ? sorted.slice(-MAX_OVERFLOW_UPDATED_PINS)
      : sorted;

  return {
    total: totalItems,
    visibleCount: maxPreview,
    hiddenCount: totalItems - maxPreview,
    isTruncated: true,
    overflowUpdatedIndices,
    extraUpdatedCount,
  };
}
