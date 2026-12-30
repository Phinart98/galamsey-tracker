// Posts that show real places: new clearing, the shape of one patch, twelve shapes, check it yourself, licensed to
// explore, ten towns and the newest patches. Every place they picture or name is Likely galamsey (rules.ts).
import { summary } from '../../../src/lib/data';
import { DAY_MS, LICENCE_SENTENCE, count, hectares, longDate, nearLabel, num, placeName, shortDate, tidyDistrict } from '../../../src/lib/format';
import { explorePost, findPost, platePost, shapePost, sheetPost, townPost, townsPost } from '../designs';
import * as words from '../words';
import { SITE, WEEK, compose, dataDate, likely, likelyLand, near, newest, outlines, photo, pick, pitches, reviewMonth, townTotals, type Post } from './rules';
import waterMap from '../../../src/data/water-map.json';

export const placePosts: Post[] = [];

// New clearing: the largest pictured patch first seen in the last two (or four) months, skipping the month in
// review's picture so the two posts never show the same place
if (summary) {
  const end = Date.parse(summary.data_date);
  const since = (days: number) => photo.filter((p) => p.ha >= 3 && Date.parse(p.first_seen) >= end - days * DAY_MS);
  // New places often wait a while for a cloud-free picture, so look back four months when two find nothing
  const notMonth = (list: typeof photo) => list.filter((p) => p.id !== reviewMonth?.top?.id);
  const days = notMonth(since(60)).length ? 60 : 120;
  const months = days === 60 ? 'two' : 'four';
  const [fresh] = notMonth(since(days));
  // The largest may have no picture yet, or be the month in review's, and then the words say so
  const largest = likely.find((p) => Date.parse(p.first_seen) >= end - days * DAY_MS);
  const rank = fresh && largest?.id !== fresh.id ? 'one of the largest patches' : 'the largest patch';
  if (fresh) {
    const where = placeName(fresh);
    placePosts.push({
      slug: 'new',
      kind: 'New clearing',
      title: `New clearing ${where}`,
      alt: `Two satellite pictures of the same land ${where}: before, ${longDate(fresh.chips.before.date)}, and after, ${longDate(fresh.chips.after.date)}.`,
      text: compose(words.newClearing({
        where, ha: hectares(fresh.ha), seen: longDate(fresh.first_seen), rank, months,
        before: longDate(fresh.chips.before.date), after: longDate(fresh.chips.after.date),
      }), [`${SITE}/places/${fresh.id}/`], WEEK),
      render: () => townPost({
        headline: `${hectares(fresh.ha)} of land newly cleared ${near(fresh)}`,
        sub: `First seen by satellite on ${longDate(fresh.first_seen)}, ${rank} with signs of mining first seen in the last ${months} months. ${LICENCE_SENTENCE[fresh.licence]}`,
        before: fresh.chips.before, after: fresh.chips.after,
      }),
    });
  }
}

// The largest Likely galamsey patches that have an outline, for the shape posts
const shaped = likely.filter((p) => outlines.has(p.id));

// The shape of it: one of the ten largest, its real outline beside a football pitch at the same scale
if (shaped.length && summary) {
  const top = shaped.slice(0, 10);
  const rank = WEEK % top.length;
  const p = top[rank];
  // "The largest" only when no bigger Likely galamsey patch lacks an outline
  const standing = rank === 0 && likely[0]?.id === p.id ? 'the largest patch we track with signs of mining' : `one of the ${count(top.length)} largest patches we track with signs of mining`;
  placePosts.push({
    slug: 'shape', kind: 'The shape of it', title: `The shape of it: ${hectares(p.ha)} ${near(p)}`,
    alt: `The outline of one cleared patch ${near(p)}, ${hectares(p.ha)}, drawn in pink beside a football pitch at the same scale. The patch is about ${num(pitches(p.ha))} times bigger.`,
    text: compose(words.shape({ where: placeName(p), ha: hectares(p.ha), pitches: num(pitches(p.ha)) }), [`${SITE}/places/${p.id}/`], WEEK),
    render: () => shapePost({ title: `One patch ${near(p)}`, big: `${num(Math.round(p.ha))} ha`, line: `cleared in one piece, about ${num(pitches(p.ha))} football pitches`, sub: `Its real outline, traced from NASA land-change data. ${standing.charAt(0).toUpperCase() + standing.slice(1)}.`, rings: outlines.get(p.id)! }),
  });
}

// Twelve shapes: the twelve largest at one shared scale, like a page of a field guide
const plate = shaped.slice(0, 12);
if (plate.length === 12) {
  placePosts.push({
    slug: 'plate', kind: 'Twelve shapes', title: 'Twelve shapes of galamsey',
    alt: `Twelve black outlines of cleared patches, all at the same scale: ${plate.map((p) => `${hectares(p.ha)} ${near(p)}`).join(', ')}.`,
    text: compose(words.twelveShapes(), [`${SITE}/map?likely=1`]),
    render: () => platePost({ title: 'Twelve shapes of galamsey', line: 'The largest patches with no licence to mine and signs of mining, traced from satellite data, all at one scale.', items: plate.map((p) => ({ rings: outlines.get(p.id)!, label: `${hectares(p.ha)}, ${nearLabel(p) ?? tidyDistrict(p.district ?? '')}` })) }),
  });
}

// Check it yourself: a patch by its coordinates, so anyone can look it up in Google Maps
const findable = photo.filter((p) => p.near).slice(0, 30);
if (findable.length) {
  const p = pick(findable, 4);
  placePosts.push({
    slug: 'find', kind: 'Check it yourself', title: `Check it yourself: ${near(p)}`,
    alt: `The coordinates ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} in large pink type, a small map of southern Ghana with a pin, and a satellite picture of the cleared land ${near(p)}.`,
    text: compose(words.find({ coords: `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`, where: placeName(p), ha: hectares(p.ha), after: longDate(p.chips.after.date) }), [`${SITE}/places/${p.id}/`], WEEK + 1),
    render: () => findPost({ lat: p.lat, lon: p.lon, line: `${hectares(p.ha)} of cleared land ${placeName(p)}. Paste the numbers into Google Maps.`, sub: 'Open water in the patch, as in mining pits, and no licence to mine on the register. Google\'s pictures may be older than ours.', frame: waterMap.frame, land: waterMap.land as number[][][][], after: p.chips.after }),
  });
}

// Licensed to explore, not to mine: the register on the left, the satellite on the right
const explore = photo.filter((p) => p.licence === 'prospecting only').slice(0, 20);
if (explore.length) {
  const p = pick(explore, 5);
  placePosts.push({
    slug: 'explore', kind: 'Licensed to explore, not to mine', title: `Licensed to explore, not to mine: ${near(p)}`,
    alt: `Left, the register: licence on this land, prospecting only. It allows searching for minerals, not mining. Right, satellite pictures ${near(p)}, before and after.`,
    text: compose(words.explore({ where: placeName(p), ha: hectares(p.ha) }), [`${SITE}/places/${p.id}/`], WEEK),
    render: () => explorePost({ place: placeName(p), ha: hectares(p.ha), after: p.chips.after, before: p.chips.before }),
  });
}

// Ten towns, ranked by land cleared with no licence to mine within 1 km. A town is named only if some of that
// land shows signs of mining
const tenTowns = townTotals.filter((r) => r.mine.some(likelyLand)).slice(0, 10);
if (tenTowns.length === 10) {
  placePosts.push({
    slug: 'towns', kind: 'Ten towns', title: 'Ten towns, ranked by land cleared with no licence to mine',
    alt: `A ranked table of ten towns by land cleared within 1 km with no licence to mine: ${tenTowns.map((r, i) => `${i + 1}, ${r.town.name}, ${num(r.town.ha)} hectares`).join('. ')}.`,
    text: compose(words.tenTowns({ first: tenTowns[0].town.name, ha: hectares(tenTowns[0].town.ha) }), [`${SITE}/#others`]),
    render: () => townsPost({ title: 'Ten towns, ranked', line: 'Land cleared within 1 km of each, with no licence to mine, in 12 months', rows: tenTowns.map((r) => ({ name: r.town.name, district: r.town.district ? tidyDistrict(r.town.district) : '', ha: `${num(r.town.ha)} ha` })), sub: `Up to ${dataDate}. Town points from OpenStreetMap, licences from the Minerals Commission's register.` }),
  });
}

// The six newest pictured patches as a contact sheet
if (newest.length === 6) {
  placePosts.push({
    slug: 'sheet', kind: 'Newest patches', title: 'The six newest patches',
    alt: `Six satellite pictures of newly cleared land with signs of mining and no licence to mine: ${newest.map((p) => `${hectares(p.ha)} ${near(p)}`).join(', ')}.`,
    text: compose(words.newest({ since: longDate(newest[5].first_seen) }), [`${SITE}/map?likely=1&pics=1&sort=new`]),
    render: () => sheetPost({ title: 'The six newest patches', line: `Signs of mining and no licence to mine, 2 hectares or more, first seen between ${shortDate(newest[5].first_seen)} and ${shortDate(newest[0].first_seen)}.`, places: newest.map((p) => ({ label: `${hectares(p.ha)}, ${nearLabel(p) ?? 'unnamed place'}`, after: p.chips.after })) }),
  });
}
