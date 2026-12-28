// Adds the newsrooms' new reports of illegal mining to data/news.json, for the News page. Runs every Monday inside
// weekly.yml. Kept: the newsroom's headline as it wrote it, the outlet, date, link, place and the address of its preview picture
// (pipeline/tracker/newspics.py decides if that may be shown, and makes the small copy). No text of the story.
// Which stories count, and where they are, is decided in src/lib/reports.mjs. A newsroom that cannot be read is
// skipped until next week, so nothing here ever stops the update.
//   node scripts/collect-news.mjs [--since YYYY-MM-DD]   (how far back to look, 45 days when not given)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countsIn, isGalamsey, isReport, placeText, sameEvent, whereFinder } from '../src/lib/reports.mjs';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.resolve(SITE, '../../data/news.json');
const DAY = 864e5;
const KEEP_DAYS = 730;
const MAX_PAGES = 12;
const AGENT = 'Mozilla/5.0 (compatible; news-link-checker)';
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const ENTITY = { amp: '&', quot: '"', apos: "'", nbsp: ' ', hellip: ' ', lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', ndash: '–', mdash: '—' };
const CODE = { 8216: "'", 8217: "'", 8220: '"', 8221: '"', 8230: ' ', 160: ' ' };
export const clean = (html) => html.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ')
  .replace(/&#(x?)([\da-f]+);/gi, (_, hex, n) => { const c = parseInt(n, hex ? 16 : 10); return CODE[c] ?? (c < 0x110000 ? String.fromCodePoint(c) : ' '); })
  .replace(/&(\w+);/g, (all, name) => ENTITY[name] ?? all).replace(/\s+/g, ' ').trim();

export const fromRss = (xml) => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
  const tag = (t) => clean(item.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? '');
  const at = Date.parse(tag('pubDate'));
  return { title: tag('title'), lead: tag('description').replace(/The post .*/, '').trim(), link: tag('link'), date: Number.isNaN(at) ? '' : day(at) };
});
export const fromJson = (text) => JSON.parse(text).map((a) => ({ title: clean(a.title.rendered), lead: clean(a.excerpt.rendered), link: a.link, date: String(a.date).slice(0, 10) }));

// Top newsrooms only, free to read, each through a feed its own robots.txt allows. `wait`: seconds it asks for between calls
const OUTLETS = [
  { outlet: '3News', host: '3news.com', page: (n) => `https://3news.com/tag/galamsey/feed/${n > 1 ? `?paged=${n}` : ''}`, read: fromRss, wait: 1 },
  { outlet: 'MyJoyOnline', host: 'myjoyonline.com', page: (n) => `https://www.myjoyonline.com/tag/galamsey/feed/${n > 1 ? `?paged=${n}` : ''}`, read: fromRss, wait: 1 },
  { outlet: 'Citi Newsroom', host: 'citinewsroom.com', page: (n) => `https://citinewsroom.com/wp-json/wp/v2/posts?search=galamsey&per_page=100&page=${n}&_fields=date,link,title,excerpt`, read: fromJson, wait: 1 },
  { outlet: 'Mongabay', host: 'mongabay.com', page: (n) => `https://news.mongabay.com/feed/?post_type=post&location=ghana${n > 1 ? `&paged=${n}` : ''}`, read: fromRss, wait: 10 },
];
// A link is shown on the site, so it must be a web page of the newsroom it came from
export const ownLink = (link, host) => {
  if (!URL.canParse(link)) return false;
  const u = new URL(link);
  return u.protocol === 'https:' && (u.hostname === host || u.hostname.endsWith(`.${host}`));
};

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res.text();
}

// Anyone must be able to read the story for free. Newsrooms with a paywall say so to search engines in the page
export const isPaywalled = (html) => /"isAccessibleForFree"\s*:\s*"?false/i.test(html);
/** The picture a newsroom gives each story for link previews (og:image), or null. */
export function previewPicture(html) {
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    if (!/\b(?:property|name)\s*=\s*["']og:image(?::secure_url)?["']/i.test(tag)) continue;
    const url = (tag.match(/\bcontent\s*=\s*"([^"]*)"/i) ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i))?.[1].replace(/&(?:amp|#0*38);/g, '&').trim();
    if (url && URL.canParse(url) && new URL(url).protocol === 'https:') return url;
  }
  return null;
}
async function open(link) {
  try {
    const html = await get(link);
    return isPaywalled(html) ? { free: false } : { free: true, image: previewPicture(html) };
  } catch { return { free: false }; }
}

async function stories({ outlet, host, page, read, wait }, since) {
  const all = [];
  try {
    for (let n = 1; n <= MAX_PAGES; n++) {
      if (n > 1) await sleep(wait * 1000);
      const items = read(await get(page(n))).filter((i) => i.date);
      const fresh = items.filter((i) => !all.some((a) => a.link === i.link));
      all.push(...fresh);
      if (!fresh.length || fresh.every((i) => i.date < since)) break;
    }
  } catch (e) {
    // The pages read before it stopped still count (asking for a page past the last one is also an error)
    console.log(`${outlet}: stopped after ${all.length} stories, ${e.message}`);
  }
  return all.filter((i) => i.date >= since && i.date <= day(Date.now() + DAY) && ownLink(i.link, host)).map((i) => ({ ...i, outlet }));
}

/** The reports among `items` that are not told already, oldest first. */
export function pick(items, known, findPlace) {
  const told = [...known], links = new Set(known.map((k) => k.link)), out = [];
  for (const i of [...items].sort((a, b) => a.date.localeCompare(b.date))) {
    if (links.has(i.link) || !isGalamsey(`${i.title} ${i.lead}`) || !isReport(i.title)) continue;
    const where = findPlace(i.title, i.lead);
    if (!where) continue;
    const counts = countsIn(i.title);
    const r = { date: i.date, outlet: i.outlet, title: i.title, link: i.link, where, ...(counts.length && { counts }) };
    if (told.some((t) => sameEvent(t, r))) continue;
    told.push(r);
    out.push(r);
  }
  return out;
}

async function main() {
  const at = process.argv.indexOf('--since');
  const since = at > 0 ? process.argv[at + 1] : day(Date.now() - 45 * DAY);
  // A file that is there but cannot be read stops the job here, so it is never replaced by a nearly empty one
  // To take a story down, add its link to `removed` and leave its report in the list: the site hides it, and here it still counts as
  // told, so another newsroom's story of the same event does not take its place
  const { reports: known, removed = [] } = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { reports: [] };
  // The investigations have their own part of the page
  const listed = JSON.parse(fs.readFileSync(path.join(SITE, 'src/data/reporting.json'), 'utf8')).map((i) => i.link);
  const chosen = new Set(listed), skip = new Set([...removed, ...listed]);
  const { districts } = JSON.parse(fs.readFileSync(path.join(SITE, 'src/data/ghana-names.json'), 'utf8'));
  const findPlace = whereFinder(districts);
  const found = (await Promise.all(OUTLETS.map((o) => stories(o, since)))).flat().filter((i) => !skip.has(i.link));

  // Each round opens the pages of the reports it would add. A page that does not open drops out, which can let
  // another newsroom's report of the same event in, so that one is opened too
  const checked = new Map();
  let fresh;
  for (;;) {
    fresh = pick(found.filter((i) => checked.get(i.link)?.free !== false), known, findPlace);
    const next = fresh.filter((r) => !checked.has(r.link));
    if (!next.length) break;
    await Promise.all(OUTLETS.map(async ({ outlet, wait }) => {
      for (const r of next.filter((x) => x.outlet === outlet)) {
        await sleep(wait * 1000);
        checked.set(r.link, await open(r.link));
        if (!checked.get(r.link).free) console.log(`left out, does not open for everyone: ${r.link}`);
      }
    }));
  }

  // The place in the file stays the same: image after link
  fresh = fresh.map(({ where, ...r }) => ({ ...r, ...(checked.get(r.link).image && { image: checked.get(r.link).image }), where }));

  const oldest = day(Date.now() - KEEP_DAYS * DAY);
  const reports = [...known, ...fresh].filter((r) => r.date >= oldest && !chosen.has(r.link)).sort((a, b) => b.date.localeCompare(a.date) || a.link.localeCompare(b.link));
  fs.writeFileSync(FILE, `${JSON.stringify({ reports, removed }, null, 1)}\n`);
  console.log(`${found.length} stories read, ${fresh.length} new reports, ${reports.length} kept`);
  for (const r of fresh) console.log(`  ${r.date} ${r.outlet}: ${placeText(r.where)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
