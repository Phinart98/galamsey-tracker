// Adds the newsrooms' new reports of illegal mining to data/news.json, for the News page. Runs every Monday inside
// weekly.yml. Kept: the newsroom's headline as it wrote it, the outlet, date, link, place and the address of its preview picture
// (pipeline/tracker/newspics.py decides if that may be shown, and makes the small copy). No text of the story.
// Which stories count, and where they are, is decided in src/lib/reports.mjs. A newsroom that cannot be read is
// skipped until next week, with a warning on the run's page on GitHub, so nothing here ever stops the update.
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
const MAX_OPENED = 40; // story pages opened for one newsroom in a run, so a run always ends in time
// The step in weekly.yml is stopped after 10 minutes, and the file is only written at the end. So one newsroom may take this long,
// and no story page is opened later than this after the start
const MAX_MS = 6 * 60e3;
const MAX_RUN_MS = 8 * 60e3;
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

// Some newsrooms have no feed of their galamsey stories, only the list of every page they give search engines (a sitemap)
const ABOUT_MINING = /\b(?:galamsey\w*|naimos|illegal-(?:small-scale-)?(?:gold-)?min(?:ing|ers?|es?)|min(?:ing|e)-pits?)\b/i;
/** The stories in such a list whose address is about illegal mining. `changed` is the last change, not the day it came out. */
export const fromList = (xml) => xml.split('<url>').slice(1).map((u) => {
  const tag = (t) => clean(u.match(new RegExp(`<${t}>([^]*?)</${t}>`))?.[1] ?? '');
  return { link: tag('loc'), changed: tag('lastmod').slice(0, 10) };
}).filter((i) => ABOUT_MINING.test(i.link));
/** A long list comes in numbered files. The two newest, because the last may have only just begun. */
export const newestLists = (xml) => (xml.includes('<sitemapindex')
  ? [...xml.matchAll(/<loc>([^<]*article[^<]*)<\/loc>/g)].map(([, l]) => l.trim()).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).slice(-2) : []);

const metas = (html, name) => [...html.matchAll(/<meta\s[^>]*>/gi)]
  .filter(([tag]) => [...tag.matchAll(/\b(?:property|name)\s*=\s*["']([^"']*)["']/gi)].some(([, n]) => n.toLowerCase() === name))
  .map(([tag]) => (tag.match(/\bcontent\s*=\s*"([^"]*)"/i) ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i))?.[1]).filter(Boolean);
const meta = (html, name) => metas(html, name)[0] ?? '';
/** Headline, day and opening words of a story page. The first 60 words, as a feed gives: further down, other places are named too. */
export function fromPage(html) {
  const at = Date.parse(meta(html, 'article:published_time') || (html.match(/<time[^>]*itemprop="datePublished"[^>]*>/)?.[0].match(/datetime="([^"]*)"/)?.[1] ?? ''));
  const body = html.split(/<[^>]*itemprop="articleBody"[^>]*>/)[1]?.slice(0, 20000).replace(/<(script|style)\b[^]*?<\/\1>/gi, ' ');
  return { title: clean(meta(html, 'og:title')), lead: clean(body ?? meta(html, 'og:description')).split(' ').slice(0, 60).join(' '), date: Number.isNaN(at) ? '' : day(at) };
}

// Top newsrooms only, free to read, each through a feed or list its own robots.txt allows. `wait`: seconds it asks for between calls
const OUTLETS = [
  { outlet: '3News', host: '3news.com', page: (n) => `https://3news.com/tag/galamsey/feed/${n > 1 ? `?paged=${n}` : ''}`, read: fromRss, wait: 1 },
  { outlet: 'MyJoyOnline', host: 'myjoyonline.com', page: (n) => `https://www.myjoyonline.com/tag/galamsey/feed/${n > 1 ? `?paged=${n}` : ''}`, read: fromRss, wait: 1 },
  { outlet: 'Citi Newsroom', host: 'citinewsroom.com', page: (n) => `https://citinewsroom.com/wp-json/wp/v2/posts?search=galamsey&per_page=100&page=${n}&_fields=date,link,title,excerpt`, read: fromJson, wait: 1 },
  { outlet: 'Mongabay', host: 'mongabay.com', page: (n) => `https://news.mongabay.com/feed/?post_type=post&location=ghana${n > 1 ? `&paged=${n}` : ''}`, read: fromRss, wait: 10 },
  { outlet: 'GBC', host: 'gbcghanaonline.com', page: (n) => `https://www.gbcghanaonline.com/wp-json/wp/v2/posts?search=galamsey&per_page=100&page=${n}&_fields=date,link,title,excerpt`, read: fromJson, wait: 10 },
  { outlet: 'Ghanaian Times', host: 'ghanaiantimes.com.gh', page: (n) => `https://ghanaiantimes.com.gh/wp-json/wp/v2/posts?search=galamsey&per_page=100&page=${n}&_fields=date,link,title,excerpt`, read: fromJson, wait: 1 },
  { outlet: 'Starr FM', host: 'starrfm.com.gh', page: (n) => `https://starrfm.com.gh/tag/galamsey/feed/${n > 1 ? `?paged=${n}` : ''}`, read: fromRss, wait: 1 },
  { outlet: 'Graphic Online', host: 'graphic.com.gh', list: 'https://www.graphic.com.gh/component/osmap/?view=xml&id=1&format=xml', wait: 8 },
  { outlet: 'Business & Financial Times', host: 'thebftonline.com', list: 'https://thebftonline.com/sitemap.xml', wait: 1 },
  { outlet: 'The Fourth Estate', host: 'thefourthestategh.com', list: 'https://thefourthestategh.com/sitemap.xml', wait: 1 },
];
// A link is shown on the site, so it must be a web page of the newsroom it came from
export const ownLink = (link, host) => {
  if (!URL.canParse(link)) return false;
  const u = new URL(link);
  return u.protocol === 'https:' && (u.hostname === host || u.hostname.endsWith(`.${host}`));
};

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res.text();
}

// Anyone must be able to read the story for free. Newsrooms with a paywall say so to search engines in the page
export const isPaywalled = (html) => /"isAccessibleForFree"\s*:\s*"?false/i.test(html);
/** The picture a newsroom gives each story for link previews (og:image), or null. */
export function previewPicture(html) {
  return [...metas(html, 'og:image'), ...metas(html, 'og:image:secure_url')].map((u) => u.replace(/&(?:amp|#0*38);/g, '&').trim())
    .find((u) => URL.canParse(u) && new URL(u).protocol === 'https:') ?? null;
}
const look = (html) => (isPaywalled(html) ? { free: false } : { free: true, image: previewPicture(html) });
async function open(link) {
  try { return look(await get(link)); } catch { return { free: false }; }
}

const LATE = 'it took too long';
async function fromFeed({ page, read, wait }, since, ask, end) {
  const items = [];
  let problem = null;
  try {
    for (let n = 1; n <= MAX_PAGES; n++) {
      if (n > 1) await sleep(wait * 1000);
      if (Date.now() > end) { problem = LATE; break; }
      const fresh = read(await ask(page(n))).filter((i) => i.date && !items.some((a) => a.link === i.link));
      items.push(...fresh);
      if (!fresh.length || fresh.every((i) => i.date < since)) break;
    }
  } catch (e) { problem = e.message; }
  // The pages read before it stopped still count. Asking for a page past the last one is answered 400 or 404
  return items.length ? { items, problem: null, partly: /^answered 40[04]$/.test(problem ?? '') ? null : problem } : { items, problem: problem ?? 'no stories in its answer', partly: null };
}

async function fromLinks({ host, list, wait }, since, skip, ask, end) {
  let links = [], opened = 0, problem = null, partly = null;
  const items = [];
  try {
    const first = await ask(list), more = newestLists(first);
    links = fromList(first);
    for (const l of more.filter((x) => ownLink(x, host))) { await sleep(wait * 1000); links.push(...fromList(await ask(l))); }
  } catch (e) { problem = e.message; }
  if (!links.length) return { items, problem: problem ?? 'no stories in its answer', partly };
  const next = links.filter((i) => ownLink(i.link, host) && !skip.has(i.link) && (!i.changed || i.changed >= since)).sort((a, b) => b.changed.localeCompare(a.changed));
  for (const { link } of next.slice(0, MAX_OPENED)) {
    await sleep(wait * 1000);
    if (Date.now() > end) { partly = LATE; break; }
    try {
      const html = await ask(link), told = fromPage(html);
      opened++;
      if (told.title && told.date) items.push({ ...told, link, page: look(html) });
    } catch (e) { partly = e.message; }
  }
  // A list with a file missing hides the newest stories, so that is a problem even when some were read
  if (!items.length) problem ??= opened ? 'its story pages give no headline or day' : partly;
  return { items, problem, partly };
}

/** A newsroom's stories since a day. `problem` says why it could not be read, `partly` why some of its stories are missing. */
export async function stories(o, since, skip, ask = get, ms = MAX_MS) {
  const end = Date.now() + ms, { items, problem, partly } = await (o.list ? fromLinks(o, since, skip, ask, end) : fromFeed(o, since, ask, end));
  return { problem, partly, items: items.filter((i) => i.date >= since && i.date <= day(Date.now() + DAY) && ownLink(i.link, o.host)).map((i) => ({ ...i, outlet: o.outlet })) };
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

/** The new reports, each opened to see that anyone can read it, and what was seen (`checked`). Those not opened by `end` wait for
 * next week, which looks back far enough to find them again. */
export async function openPicked(found, known, findPlace, end, openPage = open, outlets = OUTLETS) {
  // Each round opens the pages of the reports it would add. A page that does not open drops out, which can let
  // another newsroom's report of the same event in, so that one is opened too
  const checked = new Map(found.filter((i) => i.page).map((i) => [i.link, i.page]));
  for (;;) {
    const fresh = pick(found.filter((i) => checked.get(i.link)?.free !== false), known, findPlace);
    const next = fresh.filter((r) => !checked.has(r.link));
    if (!next.length) return { fresh, checked };
    await Promise.all(outlets.map(async ({ outlet, wait }) => {
      for (const r of next.filter((x) => x.outlet === outlet)) {
        if (Date.now() <= end) await sleep(wait * 1000);
        const late = Date.now() > end;
        checked.set(r.link, late ? { free: false } : await openPage(r.link));
        if (!checked.get(r.link).free) console.log(`left out, ${late ? 'no time left this week' : 'does not open for everyone'}: ${r.link}`);
      }
    }));
  }
}

async function main() {
  const end = Date.now() + MAX_RUN_MS;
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
  const have = new Set([...skip, ...known.map((k) => k.link)]);
  const found = (await Promise.all(OUTLETS.map(async (o) => {
    const { items, problem, partly } = await stories(o, since, have);
    // GitHub shows a line that starts like this at the top of the run
    if (problem) console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=A newsroom could not be read::' : ''}${o.outlet} could not be read this week: ${problem}`);
    else if (partly) console.log(`${o.outlet} was read only in part: ${partly}`);
    return items;
  }))).flat().filter((i) => !skip.has(i.link));

  const { fresh: picked, checked } = await openPicked(found, known, findPlace, end);
  // The place in the file stays the same: image after link
  const fresh = picked.map(({ where, ...r }) => ({ ...r, ...(checked.get(r.link).image && { image: checked.get(r.link).image }), where }));

  const oldest = day(Date.now() - KEEP_DAYS * DAY);
  const reports = [...known, ...fresh].filter((r) => r.date >= oldest && !chosen.has(r.link)).sort((a, b) => b.date.localeCompare(a.date) || a.link.localeCompare(b.link));
  fs.writeFileSync(FILE, `${JSON.stringify({ reports, removed }, null, 1)}\n`);
  console.log(`${found.length} stories read, ${fresh.length} new reports, ${reports.length} kept`);
  for (const r of fresh) console.log(`  ${r.date} ${r.outlet}: ${placeText(r.where)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
