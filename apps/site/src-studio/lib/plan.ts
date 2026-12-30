// The posting calendar: one post every weekday at 13:00 GMT, worked out from the date so it needs no upkeep.
// Monday a stretch of a river. Wednesday a city's water. Tuesday and Thursday a place in the news, or else the next
// kind from the PLACE list. Friday the next kind from the NUMBERS list, and on the first Friday of a month the month
// in review. Weekends off. Each list moves on a step a week (PLACE two), so a river returns every 9 to 11 weeks, a city
// every 5 and a kind of place every 4 or 5 (the four pictures over the years every 2 or 3). Rivers, water, districts and the map of dots come round most often
// because they were shared most in December 2026.
import { status as runs } from '../../src/lib/data';
import { DAY_MS } from '../../src/lib/format';
import { viaGoogle } from './news-links';
import { sharePosts, type Post } from './posts';

// Rivers with no Likely galamsey patch by them have no post, and the others take turns without them
const RIVERS = ['river-pra', 'river-tano', 'river-offin', 'river-birim', 'river-bia', 'river-ankobra', 'river-anum', 'river-mansi', 'river-densu', 'river-oda', 'river-ayensu'];
const WATER = ['water-accra', 'water-kumasi', 'water-takoradi', 'water-winneba', 'plants'];
// Keep this an odd number: with 8 kinds, two a week, each returns every 4 weeks and only 2 of the 8 towns would ever show
const PLACE = ['spread', 'new', 'town', 'shape', 'spread', 'find', 'explore', 'sheet', 'towns'];
// Every other Friday a district, the map of dots or the districts compared, and the rest take turns in between
const NUMBERS = ['district', 'rate', 'map', 'licence', 'districts', 'sizes', 'district', 'explain-pictures', 'map', 'water-test', 'districts', 'plate', 'district', 'explain-licence', 'map', 'explain-satellites'];
const NEWS_DAYS = new Set([2, 4]);
// What each kind is called, so a day says what it is for even when this week's data could not make its post
const KIND: Record<string, string> = {
  town: 'Town of the week', month: 'Month in review',
  'water-accra': 'City water: Accra', 'water-kumasi': 'City water: Kumasi', 'water-takoradi': 'City water: Takoradi',
  'water-winneba': 'City water: Winneba', plants: 'All five water plants',
  'river-pra': 'River walk: the Pra', 'river-offin': 'River walk: the Offin', 'river-birim': 'River walk: the Birim',
  'river-oda': 'River walk: the Oda', 'river-anum': 'River walk: the Anum', 'river-tano': 'River walk: the Tano', 'river-bia': 'River walk: the Bia',
  'river-ankobra': 'River walk: the Ankobra', 'river-mansi': 'River walk: the Mansi', 'river-densu': 'River walk: the Densu', 'river-ayensu': 'River walk: the Ayensu',
  spread: 'Over the years', new: 'New clearing', shape: 'The shape of it', find: 'Check it yourself', explore: 'Licensed to explore, not to mine',
  sheet: 'Newest patches', towns: 'Ten towns', rate: 'Football pitches a day', licence: 'Licence split',
  districts: 'Districts compared', 'explain-pictures': 'How to read the pictures', sizes: 'Patch sizes', map: 'Where it is',
  district: 'District spotlight', 'water-test': 'The water test', plate: 'Twelve shapes',
  'explain-licence': 'How we check the licence', 'explain-satellites': 'How satellites see it',
};
// Kinds whose picture or numbers name a place: made from Monday's data, so not shown before it arrives
const NAMES_A_PLACE = new Set(['district', 'month', 'explain-pictures', 'water-test', 'plate', ...RIVERS, ...WATER.filter((k) => k !== 'plants'), ...PLACE]);
const EPOCH = Date.UTC(2026, 0, 5); // a Monday: weeks are counted from here, so the lists never restart in January
const FRESH_HOURS = 48; // a story older than this is not worth quoting
const DAY = DAY_MS;

const weekNo = (d: Date) => Math.floor((d.getTime() - EPOCH) / (7 * DAY));

// The kind at this step of a list, skipping any the data could not make this week
function fromList(list: string[], step: number, have: Set<string>, not = '') {
  for (let k = 0; k < list.length; k++) {
    const slug = list[(((step + k) % list.length) + list.length) % list.length];
    if (have.has(slug) && slug !== not) return slug;
  }
  return list[0];
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// True for the first Monday-to-Friday day of its month: the day of the monthly email
function firstWeekday(d: Date) {
  let x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  while (x.getUTCDay() === 0 || x.getUTCDay() === 6) x = new Date(x.getTime() + DAY);
  return x.getTime() === d.getTime();
}

export interface Story { date: string; title: string; link: string; source: string; post: Post }
export interface Slot {
  date: string;
  day: string;
  status: 'done' | 'today' | 'ahead';
  title: string;
  post: Post | null; // what to post; null when it is made from data that has not arrived yet
  story: Story | null; // on a news day: the story to quote
  note: string; // what may still change, in one sentence
  email: boolean;
}

// GitHub sometimes starts the Monday run hours late (9 hours on 2 November 2026)
const ranToday = (d: Date) => String(runs.weekly?.last_success ?? '').slice(0, 10) === d.toISOString().slice(0, 10);

export const mondayOf = (d: Date) => new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);

// The five weekdays from `monday`, seen from `today` (both at 00:00 UTC). `stories` are news posts, newest first
export function week(monday: Date, today: Date, stories: Story[]): Slot[] {
  const bySlug = new Map(sharePosts.map((p) => [p.slug, p]));
  // The weekly run on the next Monday brings new data. Posts that name a place are made from it then
  const nextRun = today.getTime() + (((8 - today.getUTCDay()) % 7) || 7) * DAY;
  const riversNow = RIVERS.filter((k) => bySlug.has(k));
  const used = new Set<string>(); // kinds already given to a day, so a stand-in does not repeat one
  const fresh = stories.filter((s) => today.getTime() + DAY - Date.parse(s.date) <= FRESH_HOURS * 3600e3);
  return [0, 1, 2, 3, 4].map((i): Slot => {
    const d = new Date(monday.getTime() + i * DAY);
    const wd = d.getUTCDay();
    const status = d.getTime() < today.getTime() ? 'done' : d.getTime() === today.getTime() ? 'today' : 'ahead';
    const w = weekNo(d);
    const have = new Set(bySlug.keys());
    const tuesday = fromList(PLACE, 2 * w, have);
    const firstFriday = wd === 5 && d.getUTCDate() <= 7;
    const newData = d.getTime() >= nextRun;
    const planned = wd === 1 ? fromList(riversNow.length ? riversNow : RIVERS, w, have)
      : wd === 2 ? tuesday
      : wd === 3 ? fromList(WATER, w, have)
      : wd === 4 ? fromList(PLACE, 2 * w + 1, have, tuesday)
      : firstFriday && have.has('month') ? 'month' : fromList(NUMBERS, w, have);
    // No day this week is left empty: if the data could not make the planned kind, one that can be made stands in
    const standIn = !newData && !have.has(planned)
      ? [...PLACE, ...NUMBERS].map((_, k, all) => all[(w + k) % all.length]).find((s) => have.has(s) && !used.has(s))
      : undefined;
    const slug = standIn ?? planned;
    used.add(slug);
    const plannedKind = KIND[planned] ?? 'The planned post';
    const known = bySlug.get(slug);
    const kind = KIND[slug] ?? known?.kind ?? 'Another post';
    const backupName = lower(kind);
    let post = newData && NAMES_A_PLACE.has(slug) ? null : known ?? null;
    let title = post?.title ?? (known || newData ? `${kind}, made from Monday's new data` : `${kind}: not ready this week`);
    let story: Story | null = null;
    let note = '';
    if (NEWS_DAYS.has(wd)) {
      title = `A place in the news, or ${backupName}`;
      if (status === 'today' && fresh.length) {
        // The newsroom's own link where there is one, because a Google News link has to be swapped by hand
        story = fresh.find((s) => !viaGoogle(s.link)) ?? fresh[0];
        post = story.post;
        title = post.title; // 'In the news: <place>'
      } else if (status === 'today') {
        note = `No story of galamsey harm from the last two days names a place we cover, so post ${backupName}.`;
      } else if (status === 'ahead') {
        note = `Decided that morning from the news. If no story of galamsey harm names a place we cover, post ${backupName}${post ? ', shown here' : ", made from Monday's new data"}.`;
      }
    } else if (standIn) {
      note = `${plannedKind} is not ready from the latest data, so this post stands in. It may change after the next weekly update.`;
    } else if (!known) {
      // After the next weekly run the post is made from its new data, so it may well exist by then
      note = newData ? 'It is made from the data that arrives on Monday morning, so it shows here from then.'
        : "This week's data could not make this kind of post. Use any post from another day, or skip the day.";
    } else if (wd === 1 && status === 'today' && !ranToday(d)) {
      note = "The weekly update has not finished yet, so this is made from last week's data. Check again after it runs, because the number may change a little.";
    } else if (!post) {
      note = 'It is made from the data that arrives on Monday morning, so it shows here from then.';
    } else if (newData) {
      note = "Shown with this week's numbers. Monday's update may change them a little.";
    }
    // A past day only says what kind of post it was: the rotation has moved on, so its name could be wrong
    if (status === 'done') { title = NEWS_DAYS.has(wd) ? `A place in the news, or ${backupName}` : kind; post = null; note = ''; story = null; }
    return {
      date: d.toISOString().slice(0, 10),
      day: d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }),
      status, title, post, story, note,
      email: firstWeekday(d),
    };
  });
}
