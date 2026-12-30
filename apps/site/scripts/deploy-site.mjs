// Build the site and publish it on Cloudflare Pages.
// Usage: npm run deploy:site -- <project-name>   (after `npm run wrangler -- login` once)
// PREVIEW=1 makes a hidden test copy instead: kept out of search engines, and it does not promise weekly updates.
// The noindex files are written into dist only, never into the source.
// On a slow upload link wrangler's 40 MB batches get cut off: set WRANGLER to a copy patched for smaller batches.
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { bundleSite } from './bundle.mjs';

const LIVE = 'galamsey-tracker';
// The tag Cloudflare Web Analytics adds to the live site's plain pages. The token is public, it is in every page.
const COUNTER = `<script defer src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "0bfe0533690c4541ae09c4e71c6b536c"}'></script>`;
const project = process.argv[2];
// The build treats any non-empty PREVIEW as a preview, so this script does too
const preview = !!process.env.PREVIEW;
if (!project) throw new Error('Name the Cloudflare Pages project: npm run deploy:site -- <project-name>');
// A hidden copy on the live project would take galamseytracker.org out of search engines
if (preview && project === LIVE) throw new Error(`PREVIEW is set: deploy the hidden copy to another project, not ${LIVE}`);
const site = path.resolve(import.meta.dirname, '..');
const dist = path.join(site, 'dist');
const run = (cmd, env = {}) => execSync(cmd, { cwd: site, stdio: 'inherit', env: { ...process.env, ...env } });

// Pictures live on their own Pages project (deploy-pictures.mjs), never inside this site
const pictures = process.env.CHIPS_BASE_URL ?? 'https://galamsey-tracker-pictures.pages.dev';
// Canonical and share links use the real domain, which serves this same Pages project
const siteUrl = process.env.SITE_URL ?? 'https://galamseytracker.org';
run('npm run build', { SITE_URL: siteUrl, CHIPS_BASE_URL: pictures });
if (preview) {
  fs.writeFileSync(path.join(dist, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n');
  fs.writeFileSync(path.join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
}
// Place pages and their share cards go in bundles, or there would be more files than Pages takes
const build = crypto.randomUUID();
const packed = await bundleSite(dist, { noindex: preview, build, counter: project === LIVE ? COUNTER : '' });
console.log(`site: ${packed.pages} place pages and ${packed.cards} share cards in ${packed.bundles} bundles`);
// A build that found no place index still succeeds, with an empty map
if (project === LIVE && !packed.pages) throw new Error('The build has no place pages: was pipeline/out/places restored? Nothing was published');
// Pages refuses more than 20,000 files per site: stop with a clear message before that happens
const count = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
const files = count(dist);
console.log(`site: ${files} files${preview ? ' (hidden preview)' : ''}`);
// A warning on the run page long before the hard stop
if (files > 16000) console.log(`::warning::${files} site files, close to Cloudflare Pages' 20,000. Put more pages in each bundle (scripts/bundle.mjs PER_BUNDLE).`);
if (files > 19000) throw new Error(`${files} files is over 19,000: Cloudflare Pages takes at most 20,000 per site`);
run(`${process.env.WRANGLER ?? 'npm run --silent wrangler --'} pages deploy dist --project-name ${project} --branch main --commit-dirty=true`);

// Place pages and cards come through a script, so ask the published site for one of each and for a place it does not
// have. A new version can take a minute to reach every Cloudflare city, so each gets a few tries. The old version
// answers these too, so pages and cards must also carry this publish's own stamp, asked for under an address no cache has seen.
const live = project === LIVE ? siteUrl : `https://${project}.pages.dev`;
async function expect(address, status, stamp) {
  const want = stamp ? `${status} from this publish` : `${status}`;
  let got;
  for (let i = 0; i < 12; i++) {
    if (i) await new Promise((r) => setTimeout(r, 10_000));
    got = await fetch(new URL(stamp ? `${address}?check=${stamp}-${i}` : address, live), { signal: AbortSignal.timeout(20_000) }).then((r) => `${r.status}${stamp ? (r.headers.get('x-site-build') === stamp ? ' from this publish' : ' from another version') : ''}`, (e) => e.message);
    if (got === want) return console.log(`live check: ${address} answers ${want}`);
  }
  throw new Error(`Live check failed: ${live}${address} answers ${got}, not ${want}. Roll back in the Cloudflare dashboard if place pages are down`);
}
if (packed.samplePage) await expect(`/places/${packed.samplePage}/`, 200, build);
if (packed.sampleCard) await expect(`/og/places/${packed.sampleCard}.jpg`, 200, build);
await expect('/places/no-such-place/', 404);
// The counter must be on a place page exactly once, and be the one Cloudflare puts on the home page. The site is up by
// now, so this only ever warns.
if (project === LIVE && packed.samplePage) try {
  const tags = async (address) => (await (await fetch(new URL(address, live), { signal: AbortSignal.timeout(20_000) })).text()).match(/data-cf-beacon='[^']*'/g) ?? [];
  const [home, place] = [await tags('/'), await tags(`/places/${packed.samplePage}/`)];
  if (place.length !== 1 || place[0] !== home[0]) console.log(`::warning::Visits to place pages may be counted wrongly: the home page has ${home.length} counter(s) and a place page ${place.length}, or they differ (scripts/deploy-site.mjs COUNTER)`);
} catch (e) {
  console.log(`::warning::Could not check the visit counter on place pages: ${e.message}`);
}
