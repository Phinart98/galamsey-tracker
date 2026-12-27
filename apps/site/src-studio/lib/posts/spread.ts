// The same land over the years: the same 5 km square in four years, as four pictures to swipe through on X. The squares are the ones
// on the site (src/lib/spread.ts), and each has Likely galamsey land inside and no mining lease touching it.
import { num, longDate } from '../../../src/lib/format';
import { MIN_HA, likelyHa, mainPatch, spreadHeading, spreadWhere, spreads, yearOf } from '../../../src/lib/spread';
import { spreadPicture } from '../designs';
import * as words from '../words';
import { SITE, WEEK, compose, round, type Post } from './rules';

export const spreadPosts: Post[] = [];

// Only a square with enough land still in the last 12 months (src/lib/spread.ts MIN_HA)
const ready = spreads.filter((s) => likelyHa(s) >= MIN_HA);

// The kind comes round every 2 or 3 weeks (plan.ts), so a step every 2 weeks never shows a place twice in a row
const s = ready.length ? ready[round(2) % ready.length] : undefined;
if (s) {
  const where = spreadWhere(s);
  const years = s.pictures.map((p) => yearOf(p.date));
  const [first, ...more] = s.pictures.map((p, i) => ({
    slug: i ? `spread-${i + 1}` : 'spread',
    alt: `Satellite picture of 5 km of land ${where}, taken on ${longDate(p.date)}. Picture ${i + 1} of ${s.pictures.length} of the same land.`,
    render: () => spreadPicture({ file: p.file, year: years[i], taken: longDate(p.date), where: spreadHeading(s) }),
  }));
  spreadPosts.push({
    ...first, more,
    kind: 'Over the years',
    title: `The same land over the years, ${where}`,
    text: compose(words.spread({ where, years: `${years.slice(0, -1).join(', ')} and ${years.at(-1)}`, first: years[0], ha: num(Math.round(likelyHa(s))) }),
      [`${SITE}/places/${mainPatch(s)!.id}/`], WEEK),
  });
}
