// How much of an outline lies inside a box, for a figure that must only count the land shown in a picture
type Ring = number[][];

const area = (ring: Ring) => ring.reduce((sum, [x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  return sum + x * ny - nx * y;
}, 0) / 2;

// Cuts away everything past one edge (Sutherland and Hodgman): `axis` 0 is longitude, `side` 1 keeps what is above the edge
function cut(ring: Ring, axis: number, edge: number, side: number): Ring {
  const inside = (p: number[]) => side * (p[axis] - edge) >= 0;
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length], out = inside(p) ? [p] : [];
    if (inside(p) === inside(q)) return out;
    const t = (edge - p[axis]) / (q[axis] - p[axis]);
    return [...out, [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]];
  });
}

// `rings` is one polygon as GeoJSON has it: the outline first, then its holes. Box is west, south, east, north
export function shareInside(rings: Ring[], [west, south, east, north]: number[]) {
  const total = (list: Ring[]) => list.reduce((sum, r, i) => sum + (i ? -1 : 1) * Math.abs(area(r)), 0);
  if (!rings.length) return 0;
  return total(rings.map((r) => cut(cut(cut(cut(r, 0, west, 1), 0, east, -1), 1, south, 1), 1, north, -1))) / total(rings);
}
