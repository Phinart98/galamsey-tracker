// This week's galamsey news, read when the studio is built (every day by .github/workflows/studio.yml).
// The newsrooms' own galamsey feeds come first. Google News search covers the ones with no working feed (Citi, GNA,
// Graphic and others). Only reports of harm count (src/lib/news-rules.mjs). A story that names a town or district we
// cover gets a ready "In the news" post of that place's largest pictured patch with signs of mining. If a feed
// fails, the studio still builds.
import { active, placeById, towns } from '../../src/lib/data';
import { DAY_MS, closeTo, tidyDistrict } from '../../src/lib/format';
import { isBadNews } from '../../src/lib/news-rules.mjs';
import { viaGoogle } from './news-links';
import { newsPlacePost, showable, type Pictured, type Post } from './posts';

const FEEDS = [
  'https://3news.com/tag/galamsey/feed/',
  'https://www.myjoyonline.com/tag/galamsey/feed/',
  'https://www.adomonline.com/tag/galamsey/feed/',
  'https://news.google.com/rss/search?q=galamsey+when:7d&hl=en-GH&gl=GH&ceid=GH:en',
];
const DAYS = 7;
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
      return Number.isNaN(when) ? null : { title, link: text(item, 'link'), source, date: new Date(when).toISOString(), about: `${title} ${text(item, 'description')}` };
    }).filter((i) => i !== null);
  } catch {
    return [];
  }
}

// Towns first (largest cleared land first), then districts
// The picture is the town's largest Likely galamsey patch, by the same rule as every post (posts/rules.ts showable)
const pictured = (ids: string[]) => ids.map((id) => placeById.get(id)).find((p): p is Pictured => !!p && p.active && showable(p));
const nameCount = towns.reduce((m, t) => m.set(t.name, (m.get(t.name) ?? 0) + 1), new Map<string, number>());
const named: { name: string; label: string; district: string | null; place: ReturnType<typeof pictured>; shared?: boolean }[] = [
  // A name shared by several towns only counts when the story also names the town's district
  ...towns.filter((t) => t.name.length >= 4 && !SKIP.has(t.name)).map((t) => ({ name: t.name, label: t.name, district: t.district, place: pictured(t.ids), shared: (nameCount.get(t.name) ?? 0) > 1 })),
  // A district in the news: its largest pictured patch, named by the town nearest to it
  ...[...new Set(active.map((p) => p.district).filter(Boolean) as string[])].map((d) => {
    // Close to a town, so the post can say "near" it
    const place = active.find((p): p is Pictured => p.district === d && showable(p) && closeTo(p) != null);
    return { name: tidyDistrict(d), label: (place && closeTo(place)) ?? tidyDistrict(d), district: d, place };
  }),
].filter((n) => n.place);
const pattern = (name: string) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);

async function load(): Promise<NewsItem[]> {
  const since = Date.now() - DAYS * DAY_MS;
  const seen = new Set<string>();
  const items = (await Promise.all(FEEDS.map(read))).flat()
    // Feeds are outside data: keep only web links, so a bad feed cannot put a script link on the page
    .filter((i) => i.title && /^https?:\/\//i.test(i.link) && URL.canParse(i.link) && Date.parse(i.date) >= since)
    .filter((i) => isBadNews(i.title))
    // The same story from its newsroom and from Google News: the newsroom's own copy is kept
    .sort((a, b) => Number(viaGoogle(a.link)) - Number(viaGoogle(b.link)))
    .filter((i) => {
      const key = i.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const used = new Set<string>();
  const out: NewsItem[] = [];
  for (const { about, ...i } of items) {
    if (out.length === MAX_POSTS) break;
    const hit = named.find((n) => !used.has(n.place!.id) && pattern(n.name).test(about) && (!n.shared || (!!n.district && pattern(tidyDistrict(n.district)).test(about))));
    if (!hit?.place) continue;
    used.add(hit.place.id);
    out.push({ ...i, post: newsPlacePost(i, hit.name, hit.label, hit.district, hit.place, `news-${out.length + 1}`) });
  }
  return out;
}

// Stories with a post, newest first
export const news = await load();
export const newsPosts = news.map((n) => n.post);
