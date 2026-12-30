// Everything the pages print comes through here, read once at build time.
import fs from 'node:fs';
import path from 'node:path';
import { countedTiles, type NewAreas } from './added';
import { count } from './format';
import { hasPictures, retiredBefore } from './pictures.mjs';

const SITE = process.cwd();
const REPO = path.resolve(SITE, '../..');
export const DATA = path.join(REPO, 'data');

export function read<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export type Licence = 'no licence' | 'prospecting only' | 'restricted lease' | 'small-scale licence' | 'large-scale lease';

export interface Chip { date: string; files: Record<'720.webp', string> }

export interface Place {
  id: string;
  active: boolean;
  ha: number;
  first_seen: string;
  last_seen: string;
  licence: Licence;
  near: string | null;
  near_km: number | null;
  district: string | null;
  lon: number;
  lat: number;
  tile: string;
  chips: null | { missing: true; checked: string } | { before: Chip; after: Chip };
  // Set by the weekly signs step: open water in or beside the patch on land with no licence to mine
  likely_galamsey?: boolean;
  // Set here: the closest town or village with this patch within 1 km of it (data/towns.json)
  close?: string;
  signs?: { water: number; scene: string } | { missing: true; checked: string };
  // Set by the weekly run: the river walks whose water is within 1 km, nearest first (pipeline tracker/rivers.py)
  rivers?: PlaceOnRiver[];
}

/** A place with both its pictures (hasPair). */
export type Pictured = Place & { chips: { before: Chip; after: Chip } };

// km is picture km on the walk (its #km-N link), off_m metres across (positive: the left of the picture), river_m
// how far the patch is from the water, in_picture whether it lies inside the walk's 2 km picture
export interface PlaceOnRiver { slug: string; km: number; off_m: number; river_m: number; in_picture: boolean }

export interface Summary {
  total_ha: number;
  football_pitches: number;
  patches: number;
  by_licence: Record<Licence, { ha: number; share: number }>;
  no_licence_to_mine: { ha: number; share: number | null };
  top_places: { id: string; ha: number }[];
  top_districts: { district: string; ha: number }[];
  data_date: string;
  window_days: number;
  tiles: string[];
  method_version: string;
  towns_near?: { radius_m: number; count: number; with_5ha: number };
  water?: WaterPlant[];
  // Only while an area switched on lately is still news (90 days)
  new_areas?: NewAreas;
  // The day a weekly run first counted each area, or null for those there from the start
  added?: Record<string, string | null>;
}

export interface TrendPoint {
  date: string;
  total_ha: number;
  no_licence_to_mine: { ha: number; share: number | null };
  covered: string[];
  settled?: boolean;
}

export interface Tile { enabled: boolean; place: string; area: string; checked: string; checked_patches: number; showed_mining: number; bounds: [number, number, number, number] }

export const summary = read<Summary | null>(path.join(DATA, 'summary/latest.json'), null);
export const status = read<Record<string, any>>(path.join(DATA, 'status.json'), {});
export const aliases = read<Record<string, string>>(path.join(DATA, 'places/aliases.json'), {});
export const trend = Object.values(
  read<{ points: Record<string, TrendPoint> }>(path.join(DATA, 'trend.json'), { points: {} }).points,
).sort((a, b) => a.date.localeCompare(b.date));
export const tiles = countedTiles(read<Record<string, Tile>>(path.join(REPO, 'pipeline/tiles.json'), {}), summary);
// A place leaves the site two years after its land last changed (lib/pictures.mjs, the same rule the pictures site
// uses): no page, share card or pictures. Its old link gets the 404 page, which says why.
const keepFrom = retiredBefore(summary?.data_date);
export const places = Object.values(read<Record<string, Place>>(path.join(SITE, '.data/places.json'), {}))
  .filter((p) => !keepFrom || p.last_seen >= keepFrom);
export const placeById = new Map(places.map((p) => [p.id, p]));
// A patch that merged into another keeps its old id in the index (ids are never reused), so its page would say it
// is no longer cleared. Instead it redirects to the place it joined. The weekly run writes aliases.json already
// resolved (pipeline identity.resolve_aliases); this only checks both ends against the place index.
export const redirects = new Map(Object.entries(aliases).filter(([from, to]) => !placeById.get(from)?.active && placeById.get(to)?.active));

export const bulletins = fs.existsSync(path.join(DATA, 'summary'))
  ? fs.readdirSync(path.join(DATA, 'summary'))
      .filter((f) => /^\d{4}-\d{2}\.json$/.test(f))
      .map((f) => ({ month: f.slice(0, 7), summary: read<Summary>(path.join(DATA, 'summary', f), null as never) }))
      .sort((a, b) => b.month.localeCompare(a.month))
  : [];

// The squares pictured over the years, made once a year (lib/spread.ts picks which are shown), and those a mining lease has
// touched since, which the weekly run looks for
export interface SpreadPlace {
  id: string; lon: number; lat: number; district: string; near: string | null; near_km: number | null; likely_ha: number;
  pictures: { date: string; file: string; small: string }[];
}
export const spreadPlaces = read<{ places: SpreadPlace[] }>(path.join(REPO, 'pipeline/out/spread/places.json'), { places: [] }).places;
export const spreadLicensed = read<string[]>(path.join(DATA, 'spread-licensed.json'), []);

export function hasPair(p: Place): p is Pictured {
  return hasPictures(p);
}

export const active = places.filter((p) => p.active).sort((a, b) => b.ha - a.ha);
// Copernicus asks for "Contains modified Copernicus Sentinel data [Year]": the years of every picture on the site,
// inactive places' pages included. Empty when there are no pictures.
const pictureYearList = places.filter(hasPair).flatMap((p) => [p.chips.before.date, p.chips.after.date])
  .concat(spreadPlaces.flatMap((s) => s.pictures.map((p) => p.date))).map((d) => d.slice(0, 4)).sort();
export const pictureYears = pictureYearList.length
  ? pictureYearList[0] === pictureYearList.at(-1) ? pictureYearList[0] : `${pictureYearList[0]}-${pictureYearList.at(-1)}`
  : '';
// Share cards for places of 3 ha or more (inactive ones keep their page, so they keep their card too).
// Drawing a card for every small place would make each build much longer; they share the home card.
export const CARD_MIN_HA = 3;
export const hasCard = (p: Place): p is Pictured => hasPair(p) && p.ha >= CARD_MIN_HA;
// (not for merged places: their page only redirects)
export const carded = places.filter(hasCard).filter((p) => !redirects.has(p.id));

export const coverage = Object.values(tiles).map((t) => t.area);
export const placeNames = Object.values(tiles).map((t) => t.place);
// Where the totals come from, short enough for a headline however many areas are switched on
export const where = coverage.length > 1
  ? `across ${count(coverage.length)} areas of Ghana's southern gold belt`
  : `around ${placeNames[0] ?? 'the area we cover'}`;
export const lastSuccess: string | null = status.weekly?.last_success ?? null;
// The day of the last good weekly run, which is also when the licence register was last read
export const lastSuccessDate: string | null = lastSuccess?.slice(0, 10) ?? null;
// Trend points counted over every area switched on now. A new area recounts every month, and until that has
// finished the older points cover fewer areas, so they are left off the chart rather than mixed in.
export const trendNow = trend.filter((p) => {
  const on = Object.keys(tiles);
  return p.covered?.length === on.length && on.every((t) => p.covered.includes(t));
});
export const STALE_DAYS = 14;

// no_licence_ha (Town and WaterPlant): the part with no licence to mine, from the weekly runs of 9 November 2026
// on, which the studio posts use
export interface Town { name: string; place: string; district: string | null; lat: number; lon: number; ha: number; no_licence_ha?: number; patches: number; ids: string[] }
export interface WaterPlant { plant: string; river: string; ha: number; no_licence_ha?: number }

const townFile = read<{ radius_m: number; towns: Town[] }>(path.join(DATA, 'towns.json'), { radius_m: 1000, towns: [] });
export const towns = townFile.towns;
// The pipeline names a patch after the nearest town up to 15 km away, before any village. A village the patch
// touches (within 1 km, towns.json) says more, so each patch also gets the closest one of those
{
  const best = new Map<string, number>();
  for (const t of towns) for (const id of t.ids) {
    const p = placeById.get(id);
    if (!p) continue;
    const d = (t.lat - p.lat) ** 2 + ((t.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180)) ** 2;
    if (d < (best.get(id) ?? Infinity)) { best.set(id, d); p.close = t.name; }
  }
}
// Every district with a patch, with its hectares and patches
export const activeDistricts = [...active.reduce((m, p) => {
  if (!p.district) return m;
  const d = m.get(p.district) ?? { name: p.district, ha: 0, patches: 0 };
  d.ha += p.ha; d.patches += 1;
  return m.set(p.district, d);
}, new Map<string, { name: string; ha: number; patches: number }>()).values()];
export const townsNear = summary?.towns_near ?? null;
export const water = (summary?.water ?? []).slice().sort((a, b) => b.ha - a.ha);

// One picture for each of the first n rows that has one: the first of its `candidates` (largest first) with a
// before and after pair. Neighbouring towns often share a patch, so each picture is used once. `rank` is the row's
// place in `rows`, and `largest` says whether the picture is the row's first candidate (it may have no clear
// picture yet, or a bigger town nearby may already show it), so the words never claim it when it is not.
export function onePictureEach<R>(rows: R[], candidates: (row: R) => Place[], n: number) {
  const used = new Set<string>();
  const out: { row: R; place: Pictured; rank: number; largest: boolean }[] = [];
  for (const [rank, row] of rows.entries()) {
    const list = candidates(row);
    const place = list.find((p) => hasPair(p) && !used.has(p.id));
    if (!place || !hasPair(place)) continue;
    used.add(place.id);
    out.push({ row, place, rank, largest: place === list[0] });
    if (out.length === n) break;
  }
  return out;
}

// The home page's towns: the most cleared land within 1 km first, each with its largest pictured patch
export const doorstep = (n: number) =>
  onePictureEach(towns, (t) => t.ids.map((id) => placeById.get(id)).filter((p): p is Place => !!p), n)
    .map(({ row, place, rank, largest }) => ({ town: row, place, rank, largest }));
