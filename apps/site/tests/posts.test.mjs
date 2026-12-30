// Every post must fit in one X post with its link and hashtag, even with the longest names in the data
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { LIMIT, TAG, compose, titleSize, xLength } from '../src-studio/lib/compose.ts';
import * as words from '../src-studio/lib/words.ts';

const { towns } = JSON.parse(fs.readFileSync(new URL('../../../data/towns.json', import.meta.url), 'utf8'));
const longest = (list) => list.filter(Boolean).reduce((a, b) => (b.length > a.length ? b : a), '');
const TOWN = longest(towns.map((t) => t.name));
const DISTRICT = longest(towns.map((t) => t.district));
const DATE = 'September 30, 2026';
const link = 'https://galamseytracker.org/places/gt-example/';

// The longest value each kind can be given
const v = {
  town: TOWN, where: `${TOWN}, ${DISTRICT}`, name: TOWN, subject: DISTRICT, first: DISTRICT, outlet: 'Ghana Business News',
  ha: '12,345 hectares', pitches: '12,345', largest: false, top: false, before: DATE, after: DATE, seen: DATE, since: DATE, date: DATE,
  rank: 'one of the largest patches', months: 'four', coords: '6.1234, -2.1234', perDay: '100', share: '100%', n: '12,345',
  standing: 'one of the five districts', tenths: '10', many: 'Thousands of', month: 'September 2026',
  lead: 'Winneba, Swedru and Kasoa get their water from the Kwanyako treatment plant on the Ayensu.', plants: 'the Barekese and Owabi plants',
  tap: 'Daboase supplies Sekondi-Takoradi, with Inchaban', city: 'Takoradi', plant: 'Barekese', river: 'Ankobra', years: '2017, 2020, 2022 and 2026', stretch: `5 km of the Ankobra at ${TOWN}`, patches: '123 patches',
};
// Kinds whose place already carries its "near" or "19 km from"
const PLACED = new Set(['onePlace', 'newClearing', 'shape', 'find', 'explore', 'spread']);

for (const [kind, make] of Object.entries(words)) {
  const w = make(PLACED.has(kind) ? { ...v, where: `15 km from ${v.where}` } : v);
  const links = kind === 'inTheNews' ? [`Story: ${link}`, `Pictures: ${link}`] : [link];
  test(`${kind}: the short wording always fits`, () => {
    const text = compose({ full: [], short: w.short }, links);
    assert.ok(text.startsWith(w.short), `cut short: ${text}`);
  });
  test(`${kind}: every turn is within the limit, with its links and one hashtag`, () => {
    for (let turn = 0; turn < 4; turn++) {
      const text = compose(w, links, turn);
      assert.ok(xLength(text) <= LIMIT);
      for (const l of links) assert.ok(text.includes(l));
      assert.ok(text.endsWith(TAG) && text.split('#').length === 2);
    }
  });
  test(`${kind}: plain wording`, () => {
    for (const body of [...w.full, w.short]) assert.doesNotMatch(body, /[;?—–]|undefined|NaN|no licence(?! to mine| at all)/);
  });
}

// A stretch with no town close by names the end of the walk instead, and the Tano's is the longest
test('a river walk far from any town keeps a full wording, with the lagoon named', () => {
  const w = words.river({ stretch: '5 km of the Tano, 412 km before the Tano Lagoon', ha: '999', patches: '99 patches' });
  for (let turn = 0; turn < 2; turn++) assert.ok(w.full.some((body) => compose(w, [link], turn).startsWith(body)));
});

test('a link counts as 23 characters, however long', () => {
  assert.equal(xLength('ab https://example.org/x'), 26);
  assert.equal(xLength(`ab https://example.org/${'x'.repeat(300)}`), 26);
});
test('a bare domain counts as a link, because X makes it one', () => assert.equal(xLength('CitiNewsroom.com reports'), 31));
test('an emoji counts as two', () => assert.equal(xLength('a💛'), 3));
test('the wording moves on each turn, and one that is too long is passed over', () => {
  const w = { full: ['one', 'x'.repeat(300), 'three'], short: 'short' };
  assert.match(compose(w, [], 0), /^one/);
  assert.match(compose(w, [], 1), /^three/);
  assert.match(compose(w, [], 2), /^three/);
  assert.match(compose(w, [], -1), /^three/);
});
test('a name of any length never breaks the limit', () => {
  const text = compose({ full: [], short: 'Long '.repeat(200) }, [link]);
  assert.ok(xLength(text) <= LIMIT && text.endsWith(TAG));
});

// The picture starts right under the title, so a second line would hide behind it. At 52 px about 36 letters fit
test('a long river post title gets smaller letters, so it stays on one line', () => {
  assert.equal(titleSize('The Mansi, 51 km before the Ankobra'), 52);
  assert.equal(titleSize('The Tano, 173 km before the Tano Lagoon'), 46);
  for (const name of [TOWN, 'Apragya Dafoukurom']) {
    const title = `The Ankobra at ${name}`;
    assert.ok(titleSize(title) * title.length <= 52 * 36, title);
  }
});
