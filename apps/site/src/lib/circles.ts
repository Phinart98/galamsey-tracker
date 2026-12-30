// The circles on the map: their size, and which one a tap or the mouse means. Runs in the browser.

// Pixels, from the size of the patch: 3 at 1 hectare to 20 at 121 and more, by its square root
export const SIZES = [[1, 3], [11, 20]] as const;
export function radius(ha: number) {
  const [[from, small], [to, large]] = SIZES;
  const t = Math.min(1, Math.max(0, (Math.sqrt(ha) - from) / (to - from)));
  return small + t * (large - small);
}

// The circle under the point (the one whose middle is closest, where they overlap), or else the one whose edge is closest
export function nearestCircle<T extends { x: number; y: number; ha: number }>(pt: { x: number; y: number }, circles: T[]): T | null {
  let best: T | null = null;
  let least = Infinity;
  for (const c of circles) {
    const d = Math.hypot(c.x - pt.x, c.y - pt.y);
    const r = radius(c.ha);
    const score = d <= r ? d - 1000 : d - r; // under the point always wins
    if (score < least) { least = score; best = c; }
  }
  return best;
}
