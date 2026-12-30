// This week's galamsey news, read when the studio is built (every day by .github/workflows/studio.yml).
// The newsrooms' own galamsey feeds come first. Google News search covers the ones with no working feed (Citi, GNA,
// Graphic and others). Only reports of harm count (src/lib/news-rules.mjs). A story that clearly names a town (src/lib/town-match.mjs) or
// district we cover gets a ready "In the news" post of that place's largest pictured patch with signs of mining. If a feed
// fails, the studio still builds.
import names from '../../src/data/ghana-names.json';
import { active, placeById, towns } from '../../src/lib/data';
import { DAY_MS, closeTo, tidyDistrict } from '../../src/lib/format';
import { isBadNews } from '../../src/lib/news-rules.mjs';
import { districtFinder, officialArrested } from '../../src/lib/reports.mjs';
import { townFinder } from '../../src/lib/town-match.mjs';
import { viaGoogle, worthPosting } from './news-links';
import { newsPlacePost, showable, type Pictured, type Post } from './posts';

const DAYS = 7;
// A place that was in the news in the days before a story is not shown again: newsrooms tell one event for days
const REST_DAYS = 10;
const FEEDS = [
  'https://3news.com/tag/galamsey/feed/',
  'https://www.myjoyonline.com/tag/galamsey/feed/',
  'https://www.adomonline.com/tag/galamsey/feed/',
  `https://news.google.com/rss/search?q=galamsey+when:${DAYS + REST_DAYS}d&hl=en-GH&gl=GH&ceid=GH:en`,
];
// The clean-up after the mining, not the harm
const REPAIR = /\b(?:commits?|reclaim(?:s|ed|ing)?|reclamation|restor(?:e|es|ed|ing))\b/i;
// Feeds that do not name themselves per item
const OUTLET: Record<string, string> = { '3news.com': '3News', 'www.myjoyonline.com': 'MyJoyOnline', 'www.adomonline.com': 'Adomonline' };
const MAX_POSTS = 4;
// Town names that are also everyday words or regions in news copy
const SKIP = new Set(['Ghana', 'Gold', 'Central', 'Western', 'Eastern', 'Ashanti', 'Mining', 'River', 'Forest', 'Police', 'Army', 'Station', 'Junction', 'Camp', 'Asafo',
  // also people's names, foreign places or words common in news copy
  'James', 'Baku', 'Tete', 'Pano', 'Kwahu', 'Bank', 'Market', 'Church', 'School', 'Town', 'Village', 'Lake', 'Hill', 'Mile', 'Zongo', 'Ahenkro', 'Krom', 'Fante', 'Akim', 'Wassa', 'Denkyira', 'Adansi', 'Amansie', 'Atwima', 'Sefwi']);

export interface NewsItem { title: string; link: string; source: string; date: string; post: Post }

const text = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|&#821[67];/g, "'").replace(/&#821[12];/g, '–').replace(/&quot;|&#8220;|&#8221;/g, '"').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim() : '';
};

async function read(url: string) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'galamsey-tracker-studio' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return [];
    const xml = await res.text();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
      // Google News titles end with " - Outlet"
      const raw = text(item, 'title');
      const from = text(item, 'source') || OUTLET[new URL(url).hostname] || new URL(url).hostname.replace(/^www\./, '');
      // "CitiNewsroom.com" would turn into a link in the post
      const source = from.replace(/\.(com|org|net|com\.gh)(\.gh)?$/i, '');
      const title = raw.endsWith(` - ${from}`) ? raw.slice(0, -(from.length + 3)) : raw;
      // An item without a readable date is left out on its own, so it cannot drop the rest of the feed
      const when = Date.parse(text(item, 'pubDate'));
      return Number.isNaN(when) ? null : { title, link: text(item, 'link'), source, date: new Date(when).toISOString(), lead: text(item, 'description').replace(/The post .*/, ''),
        // Without the links to other stories, which name other places
        body: text(item, 'content:encoded').replace(/(?:Read also|Also read|(?<![\w-])Related(?: \w+)?:).{0,200}/gi, ' ') };
    }).filter((i) => i !== null);
  } catch {
    return [];
  }
}

// The picture is the town's or district's largest Likely galamsey patch, by the same rule as every post (posts/rules.ts showable)
const findTown = townFinder(towns, names, SKIP);
const findDistrict = districtFinder(names.districts);
interface Hit { name: string; label: string; district: string | null; place: Pictured }
function match(title: string, lead: string, body: string): Hit | null {
  const town = findTown(`${title}. ${lead}`, body);
  const atTown = town?.ids.map((id) => placeById.get(id)).find((p): p is Pictured => !!p && p.active && showable(p));
  if (town && atTown) return { name: town.name, label: town.name, district: town.district, place: atTown };
  // Otherwise the district it names: its largest pictured patch close to a town, so the post can say "near" it
  const where = town?.district ?? findDistrict(`${title}. ${lead}`);
  if (!where) return null;
  const place = active.find((p): p is Pictured => p.district === where && showable(p) && closeTo(p) != null);
  return place ? { name: tidyDistrict(where), label: closeTo(place)!, district: where, place } : null;
}

async function load(): Promise<NewsItem[]> {
  const since = Date.now() - DAYS * DAY_MS;
  // Older stories are read too, only to know which towns were just in the news
  const lookBack = since - REST_DAYS * DAY_MS;
  const seen = new Set<string>();
  const items = (await Promise.all(FEEDS.map(read))).flat()
    // Feeds are outside data: keep only web links, so a bad feed cannot put a script link on the page
    .filter((i) => i.title && /^https?:\/\//i.test(i.link) && URL.canParse(i.link) && Date.parse(i.date) >= lookBack)
    .filter((i) => worthPosting(i) && isBadNews(i.title) && !REPAIR.test(i.title) && !officialArrested(i.title))
    // The same story from its newsroom and from Google News: the newsroom's own copy is kept
    .sort((a, b) => Number(viaGoogle(a.link)) - Number(viaGoogle(b.link)))
    .filter((i) => {
      const key = i.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const last = new Map<string, number>();
  const hits: { item: Omit<NewsItem, 'post'>; hit: Hit }[] = [];
  for (const { lead, body, ...item } of items) {
    const hit = match(item.title, lead, body);
    if (!hit) continue;
    const at = Date.parse(item.date);
    // Counted from the last story about it, shown or not, so the answer is the same on every day the studio is built
    const rested = at - (last.get(hit.place.id) ?? -Infinity) > REST_DAYS * DAY_MS;
    last.set(hit.place.id, at);
    if (rested && at >= since) hits.push({ item, hit });
  }
  return hits.reverse().slice(0, MAX_POSTS)
    .map(({ item, hit }, n) => ({ ...item, post: newsPlacePost(item, hit.name, hit.label, hit.district, hit.place, `news-${n + 1}`) }));
}

// Stories with a post, newest first
export const news = await load();
export const newsPosts = news.map((n) => n.post);
