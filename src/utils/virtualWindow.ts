export const TIMELINE_ROW_HEIGHT = 42;
export const TIMELINE_ROW_GAP = 6;
export const TIMELINE_ROW_STRIDE = TIMELINE_ROW_HEIGHT + TIMELINE_ROW_GAP;
export const TIMELINE_OVERSCAN = 6;
export const DEFAULT_TIMELINE_VIEWPORT_HEIGHT = 240;

export interface VirtualWindowInput {
  totalItems: number;
  itemStride?: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}

export interface VirtualWindowRange {
  startIndex: number;
  endIndex: number;
  totalHeight: number;
}

/**
 * Computes the inclusive [startIndex, endIndex] slice of rows to mount for a fixed-stride
 * virtualized list, clamping safely for empty lists, zero viewport height, and overscroll.
 */
export function computeVirtualWindow({
  totalItems,
  itemStride = TIMELINE_ROW_STRIDE,
  scrollTop,
  viewportHeight,
  overscan = TIMELINE_OVERSCAN,
}: VirtualWindowInput): VirtualWindowRange {
  if (totalItems <= 0 || itemStride <= 0) {
    return { startIndex: 0, endIndex: -1, totalHeight: 0 };
  }

  const totalHeight = Math.max(0, totalItems * itemStride - TIMELINE_ROW_GAP);
  const effectiveViewport =
    viewportHeight > 0 ? viewportHeight : DEFAULT_TIMELINE_VIEWPORT_HEIGHT;
  const maxScroll = Math.max(0, totalHeight - effectiveViewport);
  const clampedScroll = Math.min(Math.max(0, scrollTop), maxScroll);

  const visibleStart = Math.floor(clampedScroll / itemStride);
  const visibleEnd = Math.ceil((clampedScroll + effectiveViewport) / itemStride) - 1;

  const startIndex = Math.max(0, visibleStart - overscan);
  const endIndex = Math.min(totalItems - 1, Math.max(startIndex, visibleEnd + overscan));

  return { startIndex, endIndex, totalHeight };
}

/**
 * Returns the target scrollTop needed to ensure `stepIndex` is comfortably visible inside the
 * scrollable viewport, or null if it is already completely in view.
 */
export function computeStepScrollTop(
  stepIndex: number,
  totalItems: number,
  scrollTop: number,
  viewportHeight: number,
  itemStride = TIMELINE_ROW_STRIDE,
  itemHeight = TIMELINE_ROW_HEIGHT
): number | null {
  if (totalItems <= 0 || stepIndex < 0 || stepIndex >= totalItems) return null;

  const effectiveViewport =
    viewportHeight > 0 ? viewportHeight : DEFAULT_TIMELINE_VIEWPORT_HEIGHT;
  const totalHeight = Math.max(0, totalItems * itemStride - TIMELINE_ROW_GAP);
  const maxScroll = Math.max(0, totalHeight - effectiveViewport);

  const itemTop = stepIndex * itemStride;
  const itemBottom = itemTop + itemHeight;
  const viewTop = Math.max(0, scrollTop);
  const viewBottom = viewTop + effectiveViewport;

  if (itemTop >= viewTop && itemBottom <= viewBottom) {
    return null;
  }

  const target =
    itemTop < viewTop
      ? Math.max(0, itemTop - TIMELINE_ROW_GAP)
      : itemBottom - effectiveViewport + TIMELINE_ROW_GAP;

  return Math.min(maxScroll, Math.max(0, target));
}
