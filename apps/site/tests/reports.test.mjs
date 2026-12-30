// Which stories get a line on the News page, and which place the line names. Real headlines from 2022 to 2026
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fromJson, fromRss, isPaywalled, ownLink, pick, previewPicture } from '../scripts/collect-news.mjs';
import { copyNewsPictures } from '../scripts/news-pictures.mjs';
import { countsIn, districtFinder, isReport, namesSomeone, notMeasured, placeText, sameEvent, saysPlace, whereFinder } from '../src/lib/reports.mjs';
import { standsAlone, townFinder } from '../src/lib/town-match.mjs';

const names = JSON.parse(fs.readFileSync(new URL('../src/data/ghana-names.json', import.meta.url), 'utf8'));
const where = whereFinder(names.districts);
const place = (title, lead = '') => { const w = where(title, lead); return w && placeText(w); };

for (const h of [
  'Galamsey: Four arrested for illegal mining in Subri Forest Reserve',
  'Twifo Praso: Twin toddlers tragically drown in abandoned galamsey pit',
  'Blue Water Guards destroy galamsey equipment on Mansi River',
  'Mfantseman: Galamsey destroys access to cocoa farms, farmers count losses',
  'Galamsey: Ayensu river pollution forces Winneba residents to find new water sources',
  'Police arrested 12 illegal miners at Bekwai',
  '20 galamseyers arrested by soldiers in Atewa Forest',
]) test(`a report: ${h}`, () => assert.equal(isReport(h), true));
for (const h of [
  'Savannah Region: Mentally challenged man kills 4 persons at Banda-Nkwanta', // near a mine, not about mining
  'Galamsey is destroying our rivers – Kwame Mensah',
  'Minister vows to end galamsey in Atewa Forest',
  'Soldiers arrested over galamsey bribe',
  'Seized excavators to be auctioned',
  'Galamsey: Two police officers arrested for aiding miners',
  'Soldiers arrested at galamsey site',
  'Two arrested for cocaine at airport',
]) test(`not a report: ${h}`, () => assert.equal(isReport(h), false));

test('the place is the river, forest, district or region the story names', () => {
  assert.equal(place('Galamsey: 5 arrested, 40 changfans burnt on Birim River'), 'River Birim');
  assert.equal(place('10 persons arrested in Atiwa Range Forest'), 'Atewa Forest');
  assert.equal(place('20 arrested', 'near the Roman Missionary House in the Birim North District.'), 'Birim North district');
  assert.equal(place('Four arrested', 'in the Twifo Atti-Morkwa District of the Central Region'), 'Twifo Atti-Morkwa district');
  assert.equal(place('One dead in pit collapse', 'at Nkonteng in the Ashanti Region'), 'Ashanti Region');
});
test('a story about any river with a walk names that river, so the News page can link to its walk', () => {
  const walks = JSON.parse(fs.readFileSync(new URL('../../../pipeline/rivers.json', import.meta.url), 'utf8')).filter((r) => r.pictures !== false);
  assert.ok(walks.some((r) => r.name === 'Tano'));
  for (const { name } of walks) assert.deepEqual(where(`NAIMOS raids six galamsey sites along River ${name}`, ''), { kind: 'river', name, region: null });
});
test('two places, or only a town, give no place', () => {
  assert.equal(place('Raids on River Pra and River Offin'), null);
  assert.equal(place('Galamsey pit collapses at Tarkwa'), null);
});
test('a forest is named only when it is a known reserve', () => {
  assert.equal(place('Illegal Miners Destroy Forest'), null);
  assert.equal(place('NAIMOS Raids Atewa Forest'), 'Atewa Forest');
  assert.equal(place('Raid in Oda River Forest Reserve'), 'Oda River Forest');
});
test('several rivers or forests give no place, even when one is not on our list', () => {
  for (const t of ['Raids on Rivers Pra, Offin, and Birim', 'Miners arrested on Subin and Offin rivers', 'Miners arrested on Offin River and Subin River',
    'Arrests in Subri and Atewa Forest Reserves', 'Raids in Atewa Forest and on River Birim']) assert.equal(place(t), null, t);
});
test('a river or forest in the story does not hide its district', () => {
  const district = districtFinder(names.districts);
  assert.equal(district('Raid on the River Offin in the Amansie West District'), 'Amansie West');
  assert.equal(district('Raids in Amansie West and Amansie South'), null);
});
test('counts tell one raid from another, ages do not', () => {
  assert.deepEqual(countsIn('25-year-old drowns, 86 machines burnt'), [86]);
  const at = (name, region) => ({ kind: 'district', name, region });
  assert.ok(!sameEvent({ date: '2026-10-01', where: at('Bole', 'Savannah'), counts: [12] }, { date: '2026-10-02', where: at('Mpohor', 'Western'), counts: [12] }));
});
test('one event told twice is one line', () => {
  const pra = { kind: 'river', name: 'Pra', region: null }, west = { kind: 'region', name: 'Western', region: 'Western' };
  assert.ok(sameEvent({ date: '2026-10-01', where: pra }, { date: '2026-10-11', where: pra }));
  assert.ok(!sameEvent({ date: '2026-10-01', where: pra }, { date: '2026-10-12', where: pra }));
  assert.ok(sameEvent({ date: '2026-10-01', where: west, counts: [86] }, { date: '2026-10-02', where: pra, counts: [86] }));
  assert.ok(!sameEvent({ date: '2026-10-01', where: west }, { date: '2026-10-02', where: pra }));
});

test('the job keeps only the headline, outlet, date, link and place, and never adds a story twice', () => {
  const story = { title: 'Galamsey: 5 arrested on Birim River', lead: 'By A Person', link: 'https://www.citinewsroom.com/a/', date: '2026-10-01', outlet: 'Citi Newsroom' };
  const [r] = pick([story], [], where);
  assert.deepEqual(r, { date: '2026-10-01', outlet: 'Citi Newsroom', title: story.title, link: story.link, where: { kind: 'river', name: 'Birim', region: null } });
  assert.deepEqual(pick([story], [r], where), []);
});
test('a story taken down still counts as told, so another newsroom does not bring it back', () => {
  const raid = (outlet, date) => ({ title: 'Galamsey: 5 arrested on Birim River', lead: '', link: `https://${outlet}/a`, date, outlet });
  const [first] = pick([raid('citinewsroom.com', '2026-10-01')], [], where);
  assert.deepEqual(pick([raid('3news.com', '2026-10-02')], [first], where), []);
});
test('feeds are read, entities and all', () => {
  const [a] = fromRss('<item><title><![CDATA[Farmers&#8217; land &amp; water]]></title><link>https://3news.com/a</link><pubDate>Thu, 01 Oct 2026 08:00:00 +0000</pubDate><description>Lead. The post X appeared</description></item>');
  assert.deepEqual(a, { title: "Farmers' land & water", lead: 'Lead.', link: 'https://3news.com/a', date: '2026-10-01' });
  assert.equal(fromRss('<item><title>No date</title></item>')[0].date, '');
  assert.equal(fromJson('[{"title":{"rendered":"A"},"excerpt":{"rendered":"<p>B</p>"},"link":"l","date":"2026-10-01T08:00:00"}]')[0].lead, 'B');
});
test('only the newsroom’s own web pages, free to read', () => {
  assert.ok(ownLink('https://www.citinewsroom.com/x', 'citinewsroom.com'));
  assert.ok(!ownLink('https://evilcitinewsroom.com/x', 'citinewsroom.com'));
  assert.ok(!ownLink('javascript:alert(1)', 'citinewsroom.com'));
  assert.ok(isPaywalled('{"isAccessibleForFree": "False"}'));
  assert.ok(!isPaywalled('{"isAccessibleForFree": true}'));
});

const towns = [{ name: 'Praso', district: 'Assin North' }, { name: 'Samreboi', district: 'Wassa Amenfi West' }, { name: 'Nsuta', district: 'Tarkwa Nsuaem' }, { name: 'Bole', district: 'Bole' }, { name: 'Bogoso', district: 'Prestea/huni Valley' }];
const town = townFinder(towns, { districts: names.districts, repeated: ['Praso', 'Nsuta'] });
test('a town needs its own district, or its region when the name is the only one', () => {
  assert.equal(town('Pit collapses at Samreboi in the Western Region.')?.name, 'Samreboi');
  assert.equal(town('Pit collapses at Samreboi.'), null);
  assert.equal(town('Pit collapses at Samreboi in the Western North Region.'), null);
  assert.equal(town('Two dead at Nsuta in the Western Region.'), null);
  assert.equal(town('Two dead at Nsuta.', 'The town is in the Tarkwa-Nsuaem Municipality.')?.name, 'Nsuta');
  assert.equal(town('Raid at Bole in the Bole District'), null); // the district, not surely the town
});
test('a district written with a slash is found', () => assert.equal(town('Raid at Bogoso in the Prestea-Huni Valley Municipality')?.name, 'Bogoso'));
test('a name inside a longer name is not the town', () => {
  assert.equal(standsAlone('Drowned at Twifo Praso today', 'Praso'), -1);
  assert.equal(town('Drowned at Twifo Praso in Assin North'), null);
  assert.ok(standsAlone('Raid in Praso Township', 'Praso') > 0);
});

test('a headline that names a company or a person is not shown', () => {
  for (const t of ['Raid at Heritage Imperial Limited site', 'Mr Mensah arrested for galamsey', 'Soldiers storm Akonta Mining site',
    'NAIMOS raids galamsey site of Chief Kwame Mensah on River Pra', 'Raid on Mensah Group galamsey site', 'Miners arrested on Xtra Gold concession', 'Raid at Mensah & Sons site']) assert.ok(namesSomeone(t), t);
  for (const t of ['NAIMOS raids six galamsey sites along River Tano', 'Illegal Mining destroys farms', 'Stop Galamsey Mining raid in Bole',
    'NAIMOS Seizes Mining Equipment on River Offin', 'Police Destroy Mining Equipment at Bole', 'Chinese Mining Camp Burnt on River Pra']) assert.ok(!namesSomeone(t), t);
});
test('every report in the list has its headline', () => {
  const { reports } = JSON.parse(fs.readFileSync(new URL('../../../data/news.json', import.meta.url), 'utf8'));
  for (const r of reports) assert.match(r.title ?? '', /\S/);
});
test('the place is added only when the headline does not say it', () => {
  assert.ok(saysPlace('Raid in Atiwa Forest', { kind: 'forest', name: 'Atewa' }));
  assert.ok(saysPlace('Arrests in Mpohor-Fiase', { kind: 'district', name: 'Mpohor Fiase Municipal' }));
  assert.ok(!saysPlace('Pit collapses at Sefwi Datano', { kind: 'district', name: 'Bodi' }));
  assert.ok(!saysPlace('Soldiers burn 12 machines today', { kind: 'river', name: 'Oda' }));
});
test('the preview picture is read from a story page, https only', () => {
  assert.equal(previewPicture('<meta property="og:image" content="https://a.com/x.jpg?w=1&amp;h=2" />'), 'https://a.com/x.jpg?w=1&h=2');
  assert.equal(previewPicture("<meta content='https://a.com/y.jpg' property='og:image'>"), 'https://a.com/y.jpg');
  assert.equal(previewPicture('<meta property="og:image:width" content="800"><meta property="og:image" content="http://a.com/x.jpg">'), null);
  assert.equal(previewPicture('<p>none</p>'), null);
});
test('the films and stories chosen for the page are complete', () => {
  const list = JSON.parse(fs.readFileSync(new URL('../src/data/reporting.json', import.meta.url), 'utf8'));
  assert.equal(new Set(list.map((i) => i.link)).size, list.length);
  for (const i of list) {
    assert.ok(i.about && i.text && i.outlet && /^\d{4}-\d\d-\d\d$/.test(i.date), i.link);
    if (i.minutes) assert.match(new URL(i.link).searchParams.get('v') ?? '', /^[\w-]{11}$/);
    if (i.image) assert.match(i.image, /^https:/);
  }
});
test('only pictures that may be shown are copied, and old copies go', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-')), out = path.join(dir, 'out'), site = path.join(dir, 'site');
  fs.mkdirSync(path.join(out, 'news'), { recursive: true });
  fs.mkdirSync(path.join(site, 'public/news'), { recursive: true });
  fs.writeFileSync(path.join(site, 'public/news/old.webp'), '');
  fs.writeFileSync(path.join(out, 'news/a.webp'), 'a');
  fs.writeFileSync(path.join(out, 'news/pictures.json'), JSON.stringify({ x: { image: 'i', file: 'a.webp', w: 8, h: 6 }, y: { image: 'j', no: 'shows a face' }, z: { image: 'k', file: 'lost.webp', w: 1, h: 1 } }));
  assert.equal(copyNewsPictures(out, site), 1);
  assert.deepEqual(fs.readdirSync(path.join(site, 'public/news')), ['a.webp']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(site, '.data/news-pictures.json'), 'utf8')), { x: { src: '/news/a.webp', w: 8, h: 6 } });
  assert.equal(copyNewsPictures(out, site, { removed: ['x'] }), 0);
  assert.equal(copyNewsPictures(out, site, { removed: ['i'] }), 0);
  assert.deepEqual(fs.existsSync(path.join(site, 'public/news')), false);
  assert.equal(copyNewsPictures(out, site, { reports: [{ link: 'x', title: 'Raid on Akonta Mining site' }] }), 0);
  assert.equal(copyNewsPictures(path.join(dir, 'none'), site), 0);
  fs.rmSync(dir, { recursive: true });
});

// Where we do not measure: from the share of each district's land that data/covered.geojson says we count
const { districts: shares } = JSON.parse(fs.readFileSync(new URL('../../../data/covered.geojson', import.meta.url), 'utf8')).features[0].properties;
const unmeasured = (kind, name, s = shares) => notMeasured({ kind, name, region: null }, s, names.districts);
test('a report from a place we do not measure is marked', () => {
  assert.equal(unmeasured('district', 'Bole'), true);
  assert.equal(unmeasured('region', 'Savannah'), true);
  assert.equal(unmeasured('region', 'Upper East'), true);
});
test('a report from a place we measure, even in part, is not marked', () => {
  assert.equal(unmeasured('district', 'Dormaa Municipal'), false);
  assert.equal(unmeasured('district', 'Berekum West'), false); // a third counted, and Amomaso lies in that part
  assert.equal(unmeasured('region', 'Western North'), false);
  assert.equal(unmeasured('region', 'Bono'), false);
});
test('a place is never marked when we show hectares there, even if we count only a sliver of it', () => {
  const sliver = { kind: 'district', name: 'Kwahu Afram Plains South', region: null };
  assert.equal(notMeasured(sliver, shares, names.districts, 0), true);
  assert.equal(notMeasured(sliver, shares, names.districts, 3.2), false);
});
test('a river or forest is marked only when we know it lies outside the land we count', () => {
  const at = (kind, name, region) => notMeasured({ kind, name, region }, shares, names.districts);
  assert.equal(at('river', 'Black Volta', null), true);
  assert.equal(at('river', 'White Volta', null), true);
  assert.equal(at('forest', 'Tilli', 'Upper East'), true);
  assert.equal(at('river', 'Kulpawn', 'North East'), true);
  assert.equal(at('river', 'Tano', 'Bono'), false); // part of Bono is counted
  assert.equal(notMeasured({ kind: 'river', name: 'Tano', region: 'Bono East' }, shares, names.districts, 535), false); // we walk it
  assert.equal(at('river', 'Offin', null), false);
  assert.equal(at('forest', 'Atewa', null), false);
  assert.equal(at('forest', 'Atewa', 'Eastern'), false);
});
test('a headline about the Black Volta is found and marked', () => {
  const w = where('NAIMOS destroys 12 changfans on Black Volta River in Kintampo North', '');
  assert.equal(w?.name, 'Black Volta');
  assert.equal(placeText(w), 'Black Volta River');
  assert.equal(notMeasured(w, shares, names.districts), true);
});
test('nothing is marked when the shares are not known', () => {
  assert.equal(unmeasured('river', 'Black Volta', {}), false);
  assert.equal(unmeasured('district', 'Bole', {}), false);
  assert.equal(unmeasured('region', 'Savannah', {}), false);
});
test('every district a report can name has a share', () => {
  assert.deepEqual(Object.keys(names.districts).filter((d) => !(d in shares)), []);
});
