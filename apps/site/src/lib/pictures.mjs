// Rules shared by the site (lib/format.ts, lib/data.ts) and the scripts that publish the pictures (scripts/pairs.mjs),
// so the pages and the pictures site always agree. Plain JavaScript with no imports: Node runs it as is.

// A place's two pictures are published as one file, before on the left and after on the right:
// chips/<id>/before-720.webp and chips/<id>/after-720.webp become chips/<id>/pair-720.webp
export const pairRel = (rel) => rel.replace(/(before|after)-720\.webp$/, 'pair-720.webp');

// Does a place have a pair to show? A picture taken on or after the day the clearing was first seen is no "before": the
// weekly run looks for an earlier one, and until then the place has no pictures.
export const hasPictures = (p) => !!p.chips && 'before' in p.chips && p.chips.before.date < p.first_seen;

// A steady number for a place id, the same in Node and on Cloudflare. NEVER change it or PICTURE_SHARDS: they decide which
// project holds each picture, so a change would move pictures away from the pages that point at them.
export function hashId(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

// Cloudflare Pages takes at most 20,000 files per project, so the place pictures are shared out over four projects,
// <pictures project>-1 to -4. River walks and the pictures over the years stay on <pictures project> itself.
export const PICTURE_SHARDS = 4;
export const shardOf = (id) => (hashId(id) % PICTURE_SHARDS) + 1;
// Where a picture is published, from CHIPS_BASE_URL. Only a pages.dev address is shared out: a local copy is one folder.
export function pictureBase(base, rel) {
  const id = /^chips\/([^/]+)\//.exec(rel)?.[1];
  return id ? base.replace(/^(https:\/\/[^./]+)(\.pages\.dev)$/, `$1-${shardOf(id)}$2`) : base;
}

// A place leaves the site (page, share card, pictures) two years after its land last changed. The place index never
// shrinks, so without this the site and its pictures would grow for ever.
export const RETIRE_YEARS = 2;
// The first last_seen date that still keeps a place, or null when there is no data date yet
export const retiredBefore = (dataDate) =>
  dataDate ? `${Number(dataDate.slice(0, 4)) - RETIRE_YEARS}${dataDate.slice(4)}` : null;

// River walk tiles: rivers/<slug>/<version>/tile-NNN.webp. The version is the UTC minute the pictures were made
// (pipeline/out/rivers/<slug>.json), never reused even by two runs on one day, so a browser never mixes tiles from two
// sets and the tiles can be cached for good.
export const tileRel = (slug, version, i) => `rivers/${slug}/${version}/tile-${String(i).padStart(3, '0')}.webp`;
