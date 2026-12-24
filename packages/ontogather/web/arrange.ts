/** How people are laid out in the meeting: tiles of one size that fill the space, whatever shape each camera has. */
export const GAP = 8;
/** Smaller tiles than this are no use, so more people go to a next page. */
const LEAST = { width: 150, height: 104 }, MOST = 30;

export const perPage = (width: number, height: number) =>
  Math.min(MOST, Math.max(1, Math.floor((width + GAP) / (LEAST.width + GAP))) * Math.max(1, Math.floor((height + GAP) / (LEAST.height + GAP))));

export interface Spot { x: number; y: number; width: number; height: number }
/** The spots of `count` tiles, as large as they can be. The last row stands in the middle. */
export function arrange(width: number, height: number, count: number): Spot[] {
  // A phone held upright gets squarer tiles, and nobody becomes a narrow strip.
  const narrowest = width > height ? 4 / 3 : count === 1 ? 0.7 : 0.95, widest = 16 / 9;
  let best = { columns: 1, width: 0, height: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns), w = (width - GAP * (columns - 1)) / columns, h = (height - GAP * (rows - 1)) / rows;
    if (w <= 0 || h <= 0) continue;
    const tile = { columns, width: Math.min(w, h * widest), height: Math.min(h, w / narrowest) };
    if (tile.width * tile.height > best.width * best.height) best = tile;
  }
  const rows = Math.ceil(count / best.columns), top = (height - rows * best.height - (rows - 1) * GAP) / 2;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / best.columns), inRow = row === rows - 1 ? count - row * best.columns : best.columns;
    const left = (width - inRow * best.width - (inRow - 1) * GAP) / 2;
    return { x: left + (i % best.columns) * (best.width + GAP), y: top + row * (best.height + GAP), width: best.width, height: best.height };
  });
}

/** One large picture, a shared screen or a chosen person, with a strip of the others beside or below it. */
export function spotlight(width: number, height: number, others: number): { large: Spot; strip: Spot[] } {
  if (!others) return { large: { x: 0, y: 0, width, height }, strip: [] };
  const beside = width > height * 1.1, w = beside ? Math.min(220, width * 0.2) : Math.min(150, (width - GAP) / 2.5), h = beside ? w * 9 / 16 : w * 3 / 4;
  const room = beside ? height : width, step = (beside ? h : w) + GAP, shown = Math.min(others, Math.max(1, Math.floor((room + GAP) / step))), start = (room - shown * step + GAP) / 2;
  return {
    large: beside ? { x: 0, y: 0, width: width - w - GAP, height } : { x: 0, y: 0, width, height: height - h - GAP },
    strip: Array.from({ length: shown }, (_, i) => (beside ? { x: width - w, y: start + i * step, width: w, height: h } : { x: start + i * step, y: height - h, width: w, height: h })),
  };
}

/** Brings someone who speaks out of sight to the front, in the place of whoever among those in sight was silent longest. */
export function takePlace(order: string[], speaker: string, inSight: string[], spoke: (id: string) => number): string[] {
  if (inSight.includes(speaker) || !order.includes(speaker) || !inSight.length) return order;
  const quiet = inSight.reduce((a, b) => (spoke(b) < spoke(a) ? b : a));
  return order.map((id) => (id === speaker ? quiet : id === quiet ? speaker : id));
}
