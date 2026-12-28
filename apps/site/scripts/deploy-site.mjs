// Build the site and publish it on Cloudflare Pages.
// Usage: npm run deploy:site -- <project-name>   (after `npx wrangler@4 login` once)
// PREVIEW=1 makes a hidden test copy instead: kept out of search engines, and it does not promise weekly updates.
// The noindex files are written into dist only, never into the source.
// On a slow upload link wrangler's 40 MB batches get cut off: set WRANGLER to a copy patched for smaller batches.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { bundleSite } from './bundle.mjs';

const LIVE = 'galamsey-tracker';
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
const packed = await bundleSite(dist, { noindex: preview });
console.log(`site: ${packed.pages} place pages and ${packed.cards} share cards in ${packed.bundles} bundles`);
// Pages refuses more than 20,000 files per site: stop with a clear message before that happens
const count = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
const files = count(dist);
console.log(`site: ${files} files${preview ? ' (hidden preview)' : ''}`);
// A warning on the run page long before the hard stop
if (files > 16000) console.log(`::warning::${files} site files, close to Cloudflare Pages' 20,000. Put more pages in each bundle (scripts/bundle.mjs PER_BUNDLE).`);
if (files > 19000) throw new Error(`${files} files is over 19,000: Cloudflare Pages takes at most 20,000 per site`);
run(`${process.env.WRANGLER ?? 'npx --yes wrangler@4'} pages deploy dist --project-name ${project} --branch main --commit-dirty=true`);

// Place pages and cards come through a script, so ask the published site for one of each and for a place it does not
// have. A new version can take a minute to reach every Cloudflare city, so each gets a few tries.
const live = project === LIVE ? siteUrl : `https://${project}.pages.dev`;
async function expect(address, status) {
  let got;
  for (let i = 0; i < 12; i++) {
    if (i) await new Promise((r) => setTimeout(r, 10_000));
    got = await fetch(new URL(address, live), { signal: AbortSignal.timeout(20_000) }).then((r) => r.status, (e) => e.message);
    if (got === status) return console.log(`live check: ${address} answers ${status}`);
  }
  throw new Error(`Live check failed: ${live}${address} answers ${got}, not ${status}. Roll back in the Cloudflare dashboard if place pages are down`);
}
if (packed.samplePage) await expect(`/places/${packed.samplePage}/`, 200);
if (packed.sampleCard) await expect(`/og/places/${packed.sampleCard}.jpg`, 200);
await expect('/places/no-such-place/', 404);
