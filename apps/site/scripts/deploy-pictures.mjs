// Publishes the before/after pictures to Cloudflare Pages. The site links to them through CHIPS_BASE_URL. A project
// takes at most 20,000 files, so the place pictures are shared out over four projects, <project-name>-1 to -4
// (src/lib/pictures.mjs shardOf). River walks and the pictures over the years are on <project-name> itself.
// Each place with both pictures is published as one pair file (scripts/pairs.mjs), except places retired from
// the site two years after their last change. Older runs also made single, 360 px and AVIF copies: never published.
// Usage: node scripts/deploy-pictures.mjs <project-name>   (after `npm run wrangler -- login` once, or with
// CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set, as in the weekly workflow).
// The projects were made once (the first on 2026-10-29) with `wrangler pages project create <name> --production-branch main --force`:
// newer wrangler versions otherwise try to make a Workers project instead of a classic Pages one.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkPairs, splitPairs, writePairs } from './pairs.mjs';
import { copyRiverTiles } from './rivers.mjs';
import { copySpread } from './spread.mjs';

const project = process.argv[2] ?? 'galamsey-tracker-pictures';
const LIMIT = 19000; // Pages refuses more than 20,000: stop with a clear message before that happens
const site = path.resolve(import.meta.dirname, '..');
const out = path.resolve(site, '../../pipeline/out');
const wrangler = process.env.WRANGLER ?? 'npm run --silent wrangler --';

const index = JSON.parse(fs.readFileSync(path.join(out, 'places/index.json'), 'utf8'));
const dataDate = JSON.parse(fs.readFileSync(path.resolve(site, '../../data/summary/latest.json'), 'utf8')).data_date;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pictures-'));
const { written, missing } = await writePairs(out, index, dir, dataDate);
const tiles = copyRiverTiles(out, dir);
const spread = copySpread(out, dir);
console.log(`pictures: ${written} pairs, ${tiles} river tiles, ${spread} pictures over the years, ${missing} places listed with pictures not on disk`);
checkPairs({ written, missing });
if (missing) console.log(`::warning::${missing} places are listed with pictures that are not on disk or cannot be read. Their pages show an empty picture`);

// Until every page people have open points at the four projects, the main one keeps a copy of every pair as well, for
// as long as there is room.
const shards = splitPairs(dir, fs.mkdtempSync(path.join(os.tmpdir(), 'picture-shards-')));
const sites = [...shards.map((folder, i) => ({ name: `${project}-${i + 1}`, folder })), { name: project, folder: dir }];

const count = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
// Only once the published site takes its pictures from the four projects. If it does not, or cannot be asked, the
// count below stops the run as usual.
const siteUrl = process.env.SITE_URL ?? 'https://galamseytracker.org';
const usesShards = () => fetch(new URL('/places.geojson', siteUrl), { signal: AbortSignal.timeout(60_000) })
  .then(async (r) => r.ok && (await r.text()).includes(`https://${project}-1.pages.dev/`)).catch(() => false);
if (count(dir) > LIMIT && await usesShards()) {
  console.log(`::warning::The copies of the place pictures no longer fit on ${project}, so they are left out. The site does not use them.`);
  fs.rmSync(path.join(dir, 'chips'), { recursive: true });
}
// All of them are counted before any is published
for (const { name, folder } of sites) {
  const files = count(folder);
  console.log(`pictures: ${files} files for ${name}`);
  // A warning on the run page long before the hard stop
  if (files > 16000 && !(folder === dir && fs.existsSync(path.join(dir, 'chips')))) console.log(`::warning::${files} picture files in ${name}, close to Cloudflare Pages' 20,000. The place pictures need more room: R2 storage, or retiring places sooner (src/lib/pictures.mjs).`);
  if (files > LIMIT) throw new Error(`${files} picture files in ${name} is over ${LIMIT}: Cloudflare Pages takes at most 20,000 per site`);
}

for (const { name, folder } of sites) {
  // Pictures are never meant for search results. A retake overwrites the same file name, so no long cache, except
  // river tiles: a new set gets a new folder, so a tile never changes once published.
  fs.writeFileSync(path.join(folder, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n/rivers/*\n  Cache-Control: public, max-age=31536000, immutable\n');
  fs.writeFileSync(path.join(folder, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  execSync(`${wrangler} pages deploy "${folder}" --project-name ${name} --branch main --commit-dirty=true`, { stdio: 'inherit' });
}
