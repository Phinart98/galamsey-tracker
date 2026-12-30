// Both pictures of a place are published as one file, before on the left and after on the right. Half as many
// files as two separate pictures, because each Cloudflare Pages project takes at most 20,000. The site
// shows each half in its own square box (lib/format.ts chipSrc, global.css img[data-half]).
// Used by prepare-data.mjs (local builds) and deploy-pictures.mjs (the weekly run).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PICTURE_SHARDS, pairRel, retiredBefore, shardOf } from '../src/lib/pictures.mjs';

const SIDE = 720;

// Writes the pair for one place into `root` (keeping the chips/<id>/ path) from the pictures under `from`.
// Returns the pair's path, or null when a picture is missing on disk.
export async function writePair(from, chips, root) {
  const [before, after] = [chips.before.files['720.webp'], chips.after.files['720.webp']].map((rel) => path.join(from, rel));
  if (!fs.existsSync(before) || !fs.existsSync(after)) return null;
  const rel = pairRel(chips.before.files['720.webp']);
  const dest = path.join(root, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const [b, a] = await Promise.all([before, after].map((f) => sharp(f).resize(SIDE, SIDE).toBuffer()));
  await sharp({ create: { width: SIDE * 2, height: SIDE, channels: 3, background: '#000' } })
    .composite([{ input: b, left: 0, top: 0 }, { input: a, left: SIDE, top: 0 }])
    .webp({ quality: 80 })
    .toFile(dest);
  return rel;
}

// Every place with both pictures and not retired, a few at a time. Returns how many pairs were written and missed.
// A picture that cannot be read is told and passed over: the rest must still be published.
export async function writePairs(from, index, root, dataDate, say = console.log) {
  const cutoff = retiredBefore(dataDate);
  const todo = Object.values(index).filter((p) => p.chips?.before && p.chips?.after && (!cutoff || p.last_seen >= cutoff));
  let written = 0;
  let missing = 0;
  for (let i = 0; i < todo.length; i += 16) {
    const done = await Promise.all(todo.slice(i, i + 16).map((p) => writePair(from, p.chips, root).catch((e) => {
      say(`::warning::The pictures of ${p.id} could not be read and are left out: ${e.message}`);
      fs.rmSync(path.join(root, pairRel(p.chips.before.files['720.webp'])), { force: true });
      return null;
    })));
    for (const rel of done) rel ? written++ : missing++;
  }
  return { written, missing };
}

// A publish replaces everything that was there, so one with many pictures missing would take good ones down.
const MOST_MISSING = 0.02;
export function checkPairs({ written, missing }) {
  if (!written) throw new Error('There are no pictures to publish: was pipeline/out restored?');
  if (missing > MOST_MISSING * (written + missing)) throw new Error(`${missing} of ${written + missing} places have no pictures on disk. Nothing was published`);
}

// Shares the pairs in `dir` (chips/<id>/) out over one folder per picture project, by the same rule as the pages
// (lib/pictures.mjs shardOf). Copies, so `dir` keeps every pair. Returns the folders, project 1 first.
export function splitPairs(dir, root) {
  const folders = Array.from({ length: PICTURE_SHARDS }, (_, i) => path.join(root, String(i + 1)));
  for (const f of folders) fs.mkdirSync(path.join(f, 'chips'), { recursive: true });
  const chips = path.join(dir, 'chips');
  for (const id of fs.existsSync(chips) ? fs.readdirSync(chips) : []) {
    fs.cpSync(path.join(chips, id), path.join(folders[shardOf(id) - 1], 'chips', id), { recursive: true });
  }
  return folders;
}
