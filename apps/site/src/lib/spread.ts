// The same land over the years: four dated pictures of the same 5 km square, about three years apart. Chosen and made once a year by
// spread.yml (pipeline tracker/spread.py), which keeps pipeline/out/spread/places.json beside its pictures.
import fs from 'node:fs';
import path from 'node:path';
import { active, spreadLicensed, spreadPlaces, type Place, type SpreadPlace } from './data';
import { shareInside } from './clip';
import { DAY_MS, chipUrl, noLicenceToMine, tidyDistrict } from './format';
import { outlines } from './outlines';

const DIR = path.resolve(process.cwd(), '../../pipeline/out/spread');
export const HALF_DEG = 2.5 / 111.32; // half a square's side, as the pipeline cuts its pictures (chips.py _bbox)

export interface Spread extends SpreadPlace { inside: Place[] }

export const spreadFile = (file: string) => path.join(DIR, file);
export const spreadUrl = (file: string) => chipUrl(`spread/${file}`);
export const yearOf = (date: string) => date.slice(0, 4);

// The squares shown. Out go any with a picture missing from disk, any a mining lease has touched since they were made
// (the weekly run checks: data/spread-licensed.json), and any with no Likely galamsey patch left inside
export const spreads: Spread[] = spreadPlaces
  .filter((s) => !spreadLicensed.includes(s.id) && s.pictures.every((p) => fs.existsSync(spreadFile(p.file)) && fs.existsSync(spreadFile(p.small))))
  .map((s) => ({ ...s, inside: active.filter((p) => Math.abs(p.lat - s.lat) <= HALF_DEG && Math.abs(p.lon - s.lon) <= HALF_DEG) }))
  .filter((s) => mainPatch(s));

// The largest Likely galamsey patch in the square: where "on the map" goes. `inside` comes largest first
export function mainPatch(s: Spread) {
  return s.inside.find((p) => p.likely_galamsey && noLicenceToMine(p.licence));
}

// Likely galamsey in the square in the last 12 months. Only the part of each patch inside the pictures: a large one can
// reach well past their edge. Under MIN_HA no figure is given: patches leave the 12 months week by week, while the
// squares are chosen once a year
export const MIN_HA = 5;
export const likelyHa = (s: Spread) => s.inside.filter((p) => p.likely_galamsey && noLicenceToMine(p.licence))
  .reduce((sum, p) => sum + p.ha * shareInside(outlines.get(p.id) ?? [], [s.lon - HALF_DEG, s.lat - HALF_DEG, s.lon + HALF_DEG, s.lat + HALF_DEG]), 0);

// The squares in the order the home page shows them. Each week, Monday to Sunday, the next one comes first, and the first
// ones are from different districts, since most people only look at a few
const week = Math.floor((Date.now() / DAY_MS + 3) / 7);
export const spreadsInTurn: Spread[] = (() => {
  const from = week % (spreads.length || 1);
  const turn = [...spreads.slice(from), ...spreads.slice(0, from)];
  const isNew = (s: Spread, i: number) => turn.findIndex((t) => t.district === s.district) === i;
  return [...turn.filter(isNew), ...turn.filter((s, i) => !isNew(s, i))];
})();
// The square a patch is in. None for a patch reaching into a licence outside its square: the square's text says there is none
export const spreadAround = (p: Place) => (noLicenceToMine(p.licence) ? spreads.find((s) => s.inside.includes(p)) : undefined);

// "6 km from Wassa Dunkwa, in Aowin", measured from the middle of the square
export function spreadWhere(s: SpreadPlace) {
  const district = tidyDistrict(s.district);
  return s.near ? `${Math.max(1, Math.round(s.near_km!))} km from ${s.near}, in ${district}` : `in ${district}`;
}
// The same as a heading
export const spreadHeading = (s: SpreadPlace) => spreadWhere(s).replace(/^i/, 'I');
