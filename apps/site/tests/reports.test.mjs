// Which stories get a line on the News page, and which place the line names. Real headlines from 2022 to 2026
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fromJson, fromList, fromPage, fromRss, isPaywalled, newestLists, ownLink, openPicked, pick, previewPicture, stories } from '../scripts/collect-news.mjs';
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
  'Ayensuano faces land grabs, displacement from illegal mining', // nobody was grabbed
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

test('one raid under two districts is one line when two newsrooms use nearly the same headline', () => {
  const at = (name, region) => ({ kind: 'district', name, region });
  const citi = { date: '2026-02-16', outlet: 'Citi Newsroom', title: 'Guns, excavators seized as NAIMOS raids galamsey sites in Ashanti Region', where: at('Bekwai Municipal', 'Ashanti') };
  const gbc = { date: '2026-02-16', outlet: 'GBC', title: 'NAIMOS seize guns and excavators in recent galamsey sites raids', where: at('Amansie Central', 'Ashanti') };
  assert.ok(sameEvent(citi, gbc));
  assert.ok(!sameEvent(citi, { ...gbc, date: '2026-02-20' }), 'days apart');
  assert.ok(!sameEvent(citi, { ...gbc, outlet: citi.outlet }), 'one newsroom telling two raids');
  assert.ok(!sameEvent(citi, { ...gbc, where: at('Mpohor', 'Western') }), 'two regions');
  assert.ok(!sameEvent({ ...citi, title: 'Guns, 86 excavators seized as NAIMOS raids galamsey sites' }, { ...gbc, title: 'NAIMOS seize guns and 92 excavators' }), 'two counts');
  const raid = (outlet, town) => ({ date: '2026-02-16', outlet, title: `NAIMOS raids galamsey sites in ${town}, seizes guns and excavators`, where: at(town, 'Ashanti') });
  assert.ok(!sameEvent(raid('GBC', 'Amansie Central'), raid('Starr FM', 'Bosome Freho')), 'each headline names its own place');
  assert.ok(!sameEvent({ ...citi, title: 'NAIMOS arrests 6 Chinese nationals in armed galamsey operation on Nyaase River' }, { ...gbc, title: '19 arrested at Droso in NAIMOS crackdown on galamsey' }), 'only the usual words');
  assert.ok(!sameEvent({ ...citi, title: 'NAIMOS arrests suspected illegal miners at Manso' }, { ...gbc, title: 'NAIMOS arrests suspected illegal miners at Droso' }), 'the usual words, even many of them');
  assert.ok(!sameEvent({ ...citi, title: 'Three excavators, guns seized near Edwinase' }, { ...gbc, title: 'NAIMOS seizes 5 excavators and guns' }), 'two small numbers');
  assert.ok(sameEvent({ ...citi, title: 'Galamsey: Ahafo Security Council disbands illegal mining site, seizes five excavators' }, { ...gbc, title: 'Ahafo security council dismantles galamsey site, seizes five excavators' }));
});

test('two events are never one line because of a headline when the places may differ', () => {
  const told = (outlet, title, where, date = '2026-02-16') => ({ outlet, title, where, date });
  const at = (name, region) => ({ kind: 'district', name, region });
  const chirano = told('MyJoyOnline', 'Man dies in galamsey pit collapse at Chirano', at('Bibiani-Anhwiaso-Bekwai Municipal', 'Western North'));
  assert.ok(!sameEvent(chirano, told('Citi Newsroom', 'Man killed as galamsey pit collapses at Juaso', at('Bodi', 'Western North'))), 'two deaths');
  assert.ok(!sameEvent(chirano, told('Citi Newsroom', 'Man dies in galamsey pit collapse', at('Bodi', 'Western North'))), 'the usual words of a death');
  assert.ok(!sameEvent(told('GBC', 'NAIMOS seizes guns and excavators at Manso', at('Bekwai Municipal', 'Ashanti')), told('Starr FM', 'Guns, excavators seized near Edwinase', at('Amansie Central', 'Ashanti'))), 'two towns');
  assert.ok(!sameEvent(told('Citi Newsroom', 'NAIMOS seizes guns, excavators on Tano River', { kind: 'river', name: 'Tano', region: null }), told('GBC', 'NAIMOS seizes guns and excavators', at('Amansie Central', 'Ashanti'))), 'a region not known');
  assert.ok(!sameEvent(told('GBC', 'NAIMOS raids galamsey site at Manso', at('Bekwai Municipal', 'Ashanti')), told('Starr FM', 'Galamsey: Man dies in pit at Manso', at('Amansie Central', 'Ashanti'))), 'a raid and a death in one town');
  const bekwai = at('Bekwai Municipal', 'Ashanti'), central = at('Amansie Central', 'Ashanti'), guns = 'NAIMOS seizes guns, excavators at Manso';
  for (const [a, b, there = central] of [
    ['NAIMOS Seizes Guns And Excavators At Manso In Night Raid', guns],
    [guns, 'Guns, excavators seized at Manso Nkwanta'],
    ['NAIMOS seizes guns, excavators in Ashanti', guns],
    ['NAIMOS seizes guns, excavators on Offin River', guns],
    ['Man dies in galamsey pit collapse at Manso', 'Man killed in galamsey pit collapse at Manso'],
    [guns, guns, { kind: 'river', name: 'Offin', region: null }],
  ]) assert.ok(sameEvent(told('GBC', a, bekwai), told('Citi Newsroom', b, there)), `${a} | ${b}`);
  for (const [a, b] of [
    ['Police arrest illegal miners at Droso', 'Illegal miners attack police at Droso'],
    ['Soldiers arrest illegal miners in Ghana', 'Police arrest illegal miners in Ghana'],
    ['Two Dead In Ashanti Region Galamsey Pit Collapse', 'Two Killed In Ashanti Region Galamsey Pit Collapse'],
    ['Man Drowns In Abandoned Galamsey Pit At Juaso', 'Boy Drowns In Abandoned Galamsey Pit At Jacobu'],
    ['NAIMOS Seizes Excavators In Night Raid At Juaso', 'NAIMOS Seizes Excavators In Night Operation At Jacobu'],
    ['Man Drowns In Uncovered Pit At Juaso', 'Boy Drowns In Uncovered Pit At Jacobu'],
    ['Two Dead In Pit Collapse At Obuasi', 'Two Killed In Pit Collapse At Konongo'],
    ["Three Killed in Ghana's Illegal Mining Pit Collapse", "Three Dead in Ghana's Galamsey Pit Collapse"],
    ['Guns, excavators seized on Monday', 'Man dies in pit collapse on Monday'],
    ['NAIMOS Seizes Guns, Excavators At Manso Mining Site', 'Guns, excavators seized near Edwinase'],
  ]) assert.ok(!sameEvent(told('GBC', a, bekwai), told('Starr FM', b, central)), `${a} | ${b}`);
  assert.ok(!sameEvent(told('GBC', 'NAIMOS Seizes Excavators In Dawn Raid At Juaso', bekwai), told('Starr FM', 'NAIMOS Seizes Two Excavators In Dawn Raid On Offin River', { kind: 'river', name: 'Offin', region: null })), 'dawn is not a town');
  // One raid of 21 May, filed under a district by one and under a river by the other: the headlines are nearly the same
  assert.ok(sameEvent(told('MyJoyOnline', 'Galamsey: Ahafo Security Council disbands illegal mining site, seizes five excavators', at('Tano North Municipal', 'Ahafo')), told('Citi Newsroom', 'Ahafo security council dismantles galamsey site, seizes five excavators', { kind: 'river', name: 'Tano', region: null })));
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
test('a list of links gives the stories whose address is about illegal mining', () => {
  const xml = `<urlset><url><loc><![CDATA[https://www.graphic.com.gh/news/eight-arrested-over-illegal-mining.html]]></loc><lastmod>2026-12-09T17:32:16+00:00</lastmod></url>
    <url><loc>https://x.com/article/galamsey-ravages-lands</loc></url><url><loc>https://x.com/article/mining-week-opens</loc><lastmod>2026-12-01</lastmod></url>
    <url><loc>https://x.com/article/a-day-to-remember-naimosa</loc></url></urlset>`;
  assert.deepEqual(fromList(xml), [{ link: 'https://www.graphic.com.gh/news/eight-arrested-over-illegal-mining.html', changed: '2026-12-09' }, { link: 'https://x.com/article/galamsey-ravages-lands', changed: '' }]);
});
test('a list of lists leads to its newest article files, a plain list to none', () => {
  const index = (names) => `<sitemapindex>${names.map((n) => `<sitemap><loc>https://x.com/${n}.xml</loc></sitemap>`).join('')}</sitemapindex>`;
  assert.deepEqual(newestLists(index(['core', 'articles-0', 'articles-2', 'articles-10', 'articles-9'])), ['https://x.com/articles-9.xml', 'https://x.com/articles-10.xml']);
  assert.deepEqual(newestLists('<urlset><url><loc>https://x.com/articles-1</loc></url></urlset>'), []);
});
test('a story page gives its headline, day and opening', () => {
  assert.deepEqual(fromPage('<meta property="og:title" content="Galamsey ravages Osino&#8217;s land"/><meta property="og:description" content="In the Eastern Region."/><meta property="article:published_time" content="2026-10-23T03:00:02.070Z"/>'),
    { title: "Galamsey ravages Osino's land", lead: 'In the Eastern Region.', date: '2026-10-23' });
  // Graphic: its description is about the newspaper, so the story's own first words are used, and only those
  const body = `<meta name="og:title" content="Eight arrested"><meta name="og:description" content="Daily news from Ghana"><time datetime="2026-12-09T17:32:16+00:00" itemprop="datePublished">
    <div itemprop="articleBody"><script>var a = "Bole District";</script><p><strong>Held in the Pra Anum Forest Reserve.</strong></p><p>${'word '.repeat(80)}Atewa Forest</p></div>`;
  const page = fromPage(body);
  assert.equal(page.date, '2026-12-09');
  assert.match(page.lead, /^Held in the Pra Anum Forest Reserve\. word/);
  assert.doesNotMatch(page.lead, /Bole|Atewa|Daily news/);
  assert.equal(fromPage('<p>nothing</p>').date, '');
});
const LISTED = { outlet: 'X', host: 'x.com', list: 'https://x.com/map.xml', wait: 0 };
const listOf = (...links) => `<urlset>${links.map(([l, d]) => `<url><loc>https://x.com/${l}</loc><lastmod>${d}</lastmod></url>`).join('')}</urlset>`;
const pageOf = (title, date) => `<meta property="og:title" content="${title}"><meta property="article:published_time" content="${date}T00:00:00Z"><meta property="og:image" content="https://x.com/a.jpg">`;
test('a newsroom without a feed is read from its list, and stories we have are not opened again', async () => {
  const asked = [], web = {
    'https://x.com/map.xml': listOf(['galamsey-new', '2026-12-20'], ['galamsey-known', '2026-12-20'], ['galamsey-old', '2026-01-01'], ['galamsey-edited', '2026-12-21']),
    'https://x.com/galamsey-new': pageOf('Galamsey pit collapses', '2026-12-19'),
    'https://x.com/galamsey-edited': pageOf('An old story, changed lately', '2024-02-01'),
  };
  const { items, problem } = await stories(LISTED, '2026-12-01', new Set(['https://x.com/galamsey-known']), async (u) => { asked.push(u); return web[u]; });
  assert.deepEqual(items.map((i) => [i.title, i.date, i.outlet, i.page]), [['Galamsey pit collapses', '2026-12-19', 'X', { free: true, image: 'https://x.com/a.jpg' }]]);
  assert.equal(problem, null);
  assert.ok(!asked.includes('https://x.com/galamsey-known') && !asked.includes('https://x.com/galamsey-old'));
});
test('a newsroom that cannot be read is reported, and never stops the others', async () => {
  const refuse = async () => { throw new Error('answered 403'); };
  const feed = { outlet: 'Y', host: 'y.com', page: (n) => `https://y.com/${n}`, read: fromRss, wait: 0 };
  for (const o of [LISTED, feed]) assert.deepEqual(await stories(o, '2026-12-01', new Set(), refuse), { items: [], problem: 'answered 403', partly: null });
  // Answers that hold no stories mean the feed has changed
  for (const o of [LISTED, feed]) assert.equal((await stories(o, '2026-12-01', new Set(), async () => '<html></html>')).problem, 'no stories in its answer');
  // The list opens but no story page does
  const half = await stories(LISTED, '2026-12-01', new Set(), async (u) => (u.endsWith('.xml') ? listOf(['galamsey-a', '2026-12-20']) : refuse()));
  assert.equal(half.problem, 'answered 403');
});
test('the end of a feed is not a problem', async () => {
  const item = '<item><title>Galamsey raid</title><link>https://y.com/a</link><pubDate>Sun, 20 Dec 2026 08:00:00 +0000</pubDate></item>';
  const feed = { outlet: 'Y', host: 'y.com', page: (n) => String(n), read: fromRss, wait: 0 };
  const { items, problem } = await stories(feed, '2026-12-01', new Set(), async (u) => { if (u === '1') return item; throw new Error('answered 400'); });
  assert.equal(items.length, 1);
  assert.equal(problem, null);
});
test('a newsroom read only in part says so', async () => {
  const item = '<item><title>Galamsey raid</title><link>https://y.com/a</link><pubDate>Sun, 20 Dec 2026 08:00:00 +0000</pubDate></item>';
  const feed = { outlet: 'Y', host: 'y.com', page: (n) => String(n), read: fromRss, wait: 0 };
  const cut = await stories(feed, '2026-12-01', new Set(), async (u) => { if (u === '1') return item; throw new Error('answered 500'); });
  assert.deepEqual([cut.items.length, cut.problem, cut.partly], [1, null, 'answered 500']);
  // One story page that does not open is only noted, but a missing file of the list hides every new story
  const page = pageOf('Galamsey pit collapses', '2026-12-19'), fail = () => { throw new Error('answered 500'); };
  const one = await stories(LISTED, '2026-12-01', new Set(), async (u) => (u.endsWith('.xml') ? listOf(['galamsey-a', '2026-12-20'], ['galamsey-b', '2026-12-20']) : u.endsWith('-a') ? page : fail()));
  assert.deepEqual([one.items.length, one.problem, one.partly], [1, null, 'answered 500']);
  const lists = '<sitemapindex><loc>https://x.com/articles-1.xml</loc><loc>https://x.com/articles-2.xml</loc></sitemapindex>';
  const half = await stories(LISTED, '2026-12-01', new Set(), async (u) => (u.endsWith('map.xml') ? lists : u.endsWith('-1.xml') ? listOf(['galamsey-a', '2026-12-20']) : u.endsWith('-2.xml') ? fail() : page));
  assert.deepEqual([half.items.length, half.problem], [1, 'answered 500']);
});
test('story pages that open but give no headline or day are a problem', async () => {
  const { problem } = await stories(LISTED, '2026-12-01', new Set(), async (u) => (u.endsWith('.xml') ? listOf(['galamsey-a', '2026-12-20']) : '<p>a new design</p>'));
  assert.equal(problem, 'its story pages give no headline or day');
});
test('a slow newsroom is stopped in time, and what was read is kept', async () => {
  const slow = async (u) => { await new Promise((done) => setTimeout(done, 30)); return u.endsWith('.xml') ? listOf(...'abcdefgh'.split('').map((x) => [`galamsey-${x}`, '2026-12-20'])) : pageOf('Galamsey pit collapses', '2026-12-19'); };
  const { items, partly } = await stories(LISTED, '2026-12-01', new Set(), slow, 100);
  assert.ok(items.length >= 1 && items.length < 8, String(items.length));
  assert.equal(partly, 'it took too long');
});
test('opening the picked reports stops in time, and the rest wait for next week', async () => {
  const story = (n, river) => ({ title: `Galamsey: ${n} arrested on ${river} River`, lead: '', link: `https://citinewsroom.com/${n}`, date: '2026-10-01', outlet: 'Citi Newsroom' });
  const found = [story(5, 'Birim'), story(6, 'Offin'), story(7, 'Pra')], opened = [];
  const slow = async (link) => { opened.push(link); await new Promise((done) => setTimeout(done, 60)); return { free: true, image: null }; };
  const outlets = [{ outlet: 'Citi Newsroom', wait: 0 }];
  assert.equal((await openPicked(found, [], where, Date.now() + 50, slow, outlets)).fresh.length, 1);
  assert.equal(opened.length, 1);
  assert.equal((await openPicked(found, [], where, Date.now() + 5000, slow, outlets)).fresh.length, 3);
  // One that does not open for everyone stays out
  assert.equal((await openPicked(found, [], where, Date.now() + 5000, async (l) => ({ free: !l.endsWith('5'), image: null }), outlets)).fresh.length, 2);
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
test('the picture is found in any of the ways a page may give it', () => {
  assert.equal(previewPicture('<meta property="og:image" content="http://x.com/a.jpg"><meta property="og:image:secure_url" content="https://x.com/b.jpg">'), 'https://x.com/b.jpg');
  assert.equal(previewPicture('<meta property="og:image" content="/a.jpg"><meta property="og:image" content="https://x.com/c.jpg">'), 'https://x.com/c.jpg');
  assert.equal(previewPicture('<meta name="image" property="og:image" content="https://x.com/d.jpg">'), 'https://x.com/d.jpg');
  assert.equal(fromPage('<meta name="title" property="og:title" content="Galamsey raid">').title, 'Galamsey raid');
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
