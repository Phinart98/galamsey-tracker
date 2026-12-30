// Distances on a river walk, shared by the pages (at build time) and the walk's script (in the browser).
// A walk's picture follows the river's valley, so it is shorter than the river: "km N" in a link (#km-N) is
// picture km, and what readers see is real river km still to go, read from km_left (one value per 0.5 km of
// picture, made by the pipeline, tracker/rivers.py km_left).

export interface WalkGeo { length_km: number; river_km: number; km_left: number[] }

// River km still to go from a point `km` down the picture
export function leftOf(r: WalkGeo, km: number): number {
  const a = r.km_left;
  if (!a?.length) return Math.max(0, r.length_km - km);
  const j = Math.max(0, Math.min(a.length - 2, Math.floor(km / 0.5)));
  const p0 = j * 0.5, p1 = Math.min((j + 1) * 0.5, r.length_km);
  const f = Math.min(1, Math.max(0, (km - p0) / (p1 - p0 || 1)));
  return Math.max(0, a[j] + (a[j + 1] - a[j]) * f);
}

// The picture km where `left` river km are still to go (the inverse of leftOf)
export function pictureKm(r: WalkGeo, left: number): number {
  let lo = 0, hi = r.length_km;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (leftOf(r, mid) > left) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// Metres on the ground between two lon/lat points (flat-earth, fine over a few km)
export function groundM(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111_320;
}

// Distances read as "4.5 km" under 10 km and "62 km" above
export const kmText = (k: number) => (k < 10 ? `${k.toFixed(1)} km` : `${Math.round(k)} km`);

// How long a stretch of river is, from the km still to go at its top and its bottom, both as a reader sees them: 5 km of
// picture can hold 6 km of winding river
export const stretchText = (top: number, bottom: number) => kmText(parseFloat(kmText(top)) - parseFloat(kmText(bottom))).replace('.0 ', ' ');

// Towns are labelled before villages
export const TOWN_ORDER: Record<string, number> = { city: 0, town: 1, village: 2 };
// A town's name runs away from the river, except near the picture's edge, where it turns inward so it is not cut off.
// off_m is positive on the picture's left. True: the name sits to the left of its dot
export const labelOnLeft = (offM: number) => (Math.abs(offM) > 400 ? offM < 0 : offM > 0);

// How a walk ends, in the words each part of the site needs. `ends` is the pipeline's (rivers.json): the sea, a river
// we walk or not (joins_to), Ghana's border, or a lagoon
export function ending(r: { name: string; ends: string; joins_to: string | null }) {
  const kind = r.joins_to ? 'river' : /sea/.test(r.ends) ? 'sea' : /border/.test(r.ends) ? 'border' : 'lagoon';
  return {
    kind,
    short: kind === 'sea' ? 'the sea' : kind === 'border' ? 'the border' : r.ends,
    title: kind === 'sea' ? `The ${r.name}, all the way to the sea` : `The ${r.name}, down to ${r.ends}`,
    finish: `The ${r.name} ${{ sea: 'meets the sea', river: `joins ${r.ends}`, border: 'leaves Ghana', lagoon: `reaches ${r.ends}` }[kind]}`,
    label: `${kind === 'river' ? 'Into' : 'To'} ${r.ends}`,
  };
}

// The cleared land a walk has passed, said at its end. `words` is n written out, `size` its hectares (lib/format.ts)
export const passedLine = (n: number, words: string, size: string) =>
  n === 0 ? 'We found no land cleared within 1 km of it in the last 12 months.'
    : `${words} ${n === 1 ? 'patch' : 'patches'} of land cleared in the last 12 months ${n === 1 ? 'lies' : 'lie'} within 1 km of it on the way, ${size} in all.`;

// The rivers a river's water runs down after its own end, by the river list (pipeline/rivers.json): the Offin and then
// the Pra for the Oda
export function downstream<T extends { slug: string; joins_to?: string | null }>(slug: string, list: T[]): T[] {
  const to = list.find((r) => r.slug === slug)?.joins_to;
  const next = to ? list.find((r) => r.slug === to) : undefined;
  return next ? [next, ...downstream(next.slug, list)] : [];
}

// A narrow river mostly hidden under trees, marked in the river list. Where a walk starts does not tell: the Mansi's
// starts as high up, but its valley is bare
export const hardToSee = (slug: string, list: { slug: string; hard_to_see?: boolean }[]) =>
  !!list.find((r) => r.slug === slug)?.hard_to_see;

// The way on from where a walk joins another river, down to where the last one ends: "64 km down the Offin and 110 km
// down the Pra to the sea". The last is not always at the sea: a river whose pictures are missing cuts the chain short
export const downTo = (chain: { name: string; ends: string; joins_to: string | null; left: number }[]) =>
  `${chain.map((c) => `${Math.round(c.left)} km down the ${c.name}`).join(' and ')} to ${ending(chain.at(-1)!).short}`;

// The label where a river joins: a link to its walk, or the clearing along a smaller one ("47 patches, 160 hectares")
export const joinLine = (name: string, o: { walk?: boolean; along?: string | null } = {}) =>
  `The ${name} joins here${o.walk ? `. Follow the ${name}` : o.along ? `. Cleared along it in 12 months: ${o.along}` : ''}`;

// The land a river drains where its walk starts: the usual 500 km², then the rivers that start higher up or lower down
export function startsAt(rivers: { name: string; visible_km2: number }[], usual = 500): string {
  const and = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a.join(''));
  const others = [...new Set(rivers.map((r) => r.visible_km2))].filter((k) => k !== usual).sort((a, b) => a - b)
    .map((k) => `${k.toLocaleString('en-GB')} km² for ${and(rivers.filter((r) => r.visible_km2 === k).map((r) => `the ${r.name}`))}`);
  return `${usual} km²${others.length ? ` (${and(others)})` : ''}`;
}
