// Posts about one place: the town of the week, the one-place sample for news days, and a place in the news
import { summary } from '../../../src/lib/data';
import { LICENCE_SENTENCE, hectares, longDate, num, shortDate, tidyDistrict } from '../../../src/lib/format';
import { newsPost, townPost } from '../designs';
import * as words from '../words';
import { SITE, WEEK, compose, lead, pitches, second, type Pictured, type Post } from './rules';

export const townPosts: Post[] = [];

// Town of the week: land with no licence to mine within 1 km of one of the top towns, and its largest such patch
if (lead && summary) {
  const { town, place, rank } = lead;
  // "Ayensuano district" when the district has the town's name, so no line reads "Ayensuano in Ayensuano"
  const district = town.district ? ((d) => (d === town.name ? `${d} district` : d))(tidyDistrict(town.district)) : null;
  const where = `${town.name}${district ? `, ${district}` : ''}`;
  // Its largest patch, unless a bigger town nearby already showed that one
  const which = lead.largest ? 'its largest patch' : 'one of its largest patches';
  townPosts.push({
    slug: 'town',
    kind: 'Town of the week',
    title: `Town of the week: ${town.name}`,
    alt: `Two satellite pictures of the same land near ${where}: before, ${longDate(place.chips.before.date)}, and after, ${longDate(place.chips.after.date)}.`,
    text: compose(words.town({
      town: town.name, where, ha: hectares(town.ha), pitches: num(pitches(town.ha)), largest: lead.largest, top: rank === 0,
      before: longDate(place.chips.before.date), after: longDate(place.chips.after.date),
    }), [`${SITE}/places/${place.id}/`], WEEK),
    render: () => townPost({
      headline: `${hectares(town.ha)} cleared within 1 km of ${town.name}`,
      sub: `Land with no licence to mine, in 12 months: about ${num(pitches(town.ha))} football pitches${district ? `, in ${district}` : ''}. The picture is ${which} with signs of mining that reaches within 1 km, ${hectares(place.ha)} in all.`,
      before: place.chips.before, after: place.chips.after,
    }),
  });
}

// One place, before and after, near a named town: the sample of what a news-day post looks like
export function placePost(name: string, districtName: string | null, place: Pictured, slug = 'place', kind = 'One place (news days)'): Post {
  const district = districtName ? tidyDistrict(districtName) : null;
  return {
    slug,
    kind,
    title: `One place: ${name}`,
    alt: `Two satellite pictures of the same land near ${name}: before, ${longDate(place.chips.before.date)}, and after, ${longDate(place.chips.after.date)}.`,
    text: compose(words.onePlace({
      where: `near ${name}${district ? `, ${district}` : ''}`, ha: hectares(place.ha), seen: longDate(place.first_seen),
      before: longDate(place.chips.before.date), after: longDate(place.chips.after.date),
    }), [`${SITE}/places/${place.id}/`], WEEK),
    render: () => townPost({
      headline: `${hectares(place.ha)} of land cleared near ${name}`,
      sub: `First seen by satellite on ${longDate(place.first_seen)}${district ? `, in ${district}` : ''}. ${LICENCE_SENTENCE[place.licence]}`,
      before: place.chips.before, after: place.chips.after,
    }),
  };
}
if (second && summary) townPosts.push(placePost(second.town.name, second.town.district, second.place));

// A place in the news (made by ../news.ts): the headline as the story told it, then what the satellite saw there.
// `subject` is the town or district the story names, `name` the town the picture is near (the same for a town).
export function newsPlacePost(story: { title: string; source: string; date: string; link: string }, subject: string, name: string, districtName: string | null, place: Pictured, slug: string): Post {
  const district = districtName ? tidyDistrict(districtName) : null;
  // When the story names the district, it is said once already
  const where = subject === name && district ? `${name}, ${district}` : name;
  return {
    slug,
    kind: 'In the news',
    title: `In the news: ${where}`,
    alt: `The headline "${story.title}" (${story.source}), then satellite pictures near ${name}: before, ${longDate(place.chips.before.date)}, and after, ${longDate(place.chips.after.date)}.`,
    // Reads right as a quote of the newsroom's post and on its own, because it names the story's subject itself
    text: compose(words.inTheNews({ outlet: story.source, subject, name, where, ha: hectares(place.ha), seen: longDate(place.first_seen) }),
      [`Story: ${story.link}`, `Pictures: ${SITE}/places/${place.id}/`]),
    render: () => newsPost({ headline: story.title, outlet: story.source, date: shortDate(story.date.slice(0, 10)), place: `near ${name}`, before: place.chips.before, after: place.chips.after, line: `${hectares(place.ha)} cleared, first seen ${shortDate(place.first_seen)}. ${LICENCE_SENTENCE[place.licence]}` }),
  };
}
