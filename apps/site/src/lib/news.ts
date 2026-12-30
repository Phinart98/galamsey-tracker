// The News page: newsrooms' reports of illegal mining from the last 12 months (data/news.json, added to every Monday by
// scripts/collect-news.mjs), gathered by place, each place with our own pictures and hectares over the same 12 months.
import fs from 'node:fs';
import path from 'node:path';
import names from '../data/ghana-names.json';
import reporting from '../data/reporting.json';
import { active, hasPair, read, DATA, type Chip, type Place } from './data';
import { noLicenceToMine } from './format';
import { namesSomeone, notMeasured, placeText, saysPlace, type Where } from './reports.mjs';
import { placesOn, rivers } from './rivers';
import { inSources } from './sources';

// The newsroom's own preview picture of a story, as a small copy. A story without one is shown as text
export interface Photo { src: string; w: number; h: number }
const photos = read<Record<string, Photo>>(path.join(process.cwd(), '.data/news-pictures.json'), {});
export const photoOf = (link: string): Photo | null => photos[link] ?? null;

export interface Report { date: string; outlet: string; title: string; link: string; where: Where }
interface Investigation { about: string; text: string; outlet: string; date: string; link: string; minutes?: number }
export const investigations = reporting as Investigation[];
/** Films play on the page from YouTube, in the newsroom's own channel. `minutes` marks one. */
export const films = investigations.filter((i) => i.minutes).map((i) => ({ ...i, minutes: i.minutes!, video: new URL(i.link).searchParams.get('v')! }));
export type Film = (typeof films)[number];

const listed = new Set(investigations.map((i) => i.link));
const yearAgo = new Date();
yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
const from = yearAgo.toISOString().slice(0, 10);
// Edited by hand to take a story down, so a typing mistake in it must stop the build instead of emptying the page
const file = path.join(DATA, 'news.json');
const news: { reports: Report[]; removed?: string[] } = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { reports: [] };
const removed = new Set(news.removed);
export const reports = news.reports
  .filter((r) => r.date >= from && !listed.has(r.link) && !removed.has(r.link) && /^https:\/\//.test(r.link))
  .sort((a, b) => b.date.localeCompare(a.date));

type Pictured = Place & { chips: { before: Chip; after: Chip } };
export interface InNews { name: string; reports: Report[]; ha: number; where: string; href: string | null; picture: Pictured | null }

// Our patches in a place with no licence to mine, largest first. None for a forest (we have no outlines of them) or a river we do
// not walk. A region is only measured, not pictured: one patch says little about something so large
const regionOf = names.districts as Record<string, string>;
const noLicence = active.filter((p) => noLicenceToMine(p.licence));
function patchesIn({ kind, name }: Where): { patches: Place[]; where: string; href: string | null } {
  if (kind === 'river') {
    const r = rivers.find((x) => x.name === name);
    return { patches: r ? placesOn(r.slug).filter((p) => noLicenceToMine(p.licence)).sort((a, b) => b.ha - a.ha) : [], where: 'within 1 km of the water', href: r ? `/rivers/${r.slug}/` : null };
  }
  if (kind === 'forest') return { patches: [], where: '', href: null };
  // licence=alarm: the map then shows the same patches the hectares count
  return kind === 'district'
    ? { patches: noLicence.filter((p) => p.district === name), where: 'in the district', href: `/map?district=${encodeURIComponent(name)}&licence=alarm` }
    : { patches: noLicence.filter((p) => p.district && regionOf[p.district] === name), where: 'in the region', href: '/map?licence=alarm' };
}

// Each place once, the one reported on last coming first
const byPlace = new Map<string, Report[]>();
for (const r of reports) {
  const key = placeText(r.where);
  byPlace.set(key, [...(byPlace.get(key) ?? []), r]);
}
const used = new Set<string>();
const all: InNews[] = [...byPlace].map(([name, told]) => {
  const { kind } = told[0].where, { patches, where, href } = patchesIn(told[0].where);
  // The picture is the largest Likely galamsey patch there that no other place on the page shows (a river and a district can share one)
  const picture = kind === 'region' ? undefined : patches.find((p): p is Pictured => hasPair(p) && !!p.likely_galamsey && !used.has(p.id));
  if (picture) used.add(picture.id);
  return { name, reports: told, ha: patches.reduce((a, p) => a + p.ha, 0), where, href: patches.length ? href : null, picture: picture ?? null };
});
export const pictured = all.filter((p): p is InNews & { picture: Pictured } => !!p.picture);
export const measured = all.filter((p) => p.ha > 0).sort((a, b) => b.ha - a.ha);

// How much of each district we count, written by the weekly run beside the outline
const shares: Record<string, number> = read<any>(path.join(DATA, 'covered.geojson'), null)?.features[0].properties.districts ?? {};

// Every patch we counted in a district or region or along a river we walk, licensed or not
function countedIn({ kind, name }: Where): number {
  const walk = kind === 'river' && rivers.find((r) => r.name === name);
  const found = walk ? placesOn(walk.slug) : active.filter((p) => p.district && (kind === 'district' ? p.district === name : kind === 'region' && regionOf[p.district] === name));
  return found.reduce((a, p) => a + p.ha, 0);
}

// The newsroom's headline leads. The place is added when the headline does not say it, and stands in for a headline that names someone
export const stories = reports.map((r) => {
  const place = placeText(r.where), headline = r.title && !namesSomeone(r.title) ? r.title : null;
  return { ...r, place, headline, also: headline && !saysPlace(headline, r.where) ? place : null, photo: photoOf(r.link), unmeasured: notMeasured(r.where, shares, regionOf, countedIn(r.where)) };
});
export type Story = (typeof stories)[number];
// /method lists examples checked by hand. Any other report from a place we cannot measure is added under them by itself
export const moreUnmeasured = stories.filter((s) => s.unmeasured && !inSources(s.link)).slice(0, 6);
/** What we measured in a story's place. */
export const placeOf = (story: Story) => all.find((p) => p.name === story.place)!;
