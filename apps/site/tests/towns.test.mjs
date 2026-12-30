import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTown, searchNames, townKeys } from '../src/lib/towns.ts';

const row = (name, district, ha) => [name, district, ha, 1, ['p'], 6, -2];
const rows = [row('Nkwanta', 'Amansie West', 40), row('Nkwanta', 'Wassa East', 5), row('Kyebi', 'East Akim', 3)];
const find = (typed) => findTown(rows, townKeys(rows), typed);

test('a link to a town with no cleared land left never opens a namesake in another district', () => {
  assert.equal(find('Nkwanta (Wassa East)'), 1);
  assert.equal(find('Nkwanta (Prestea-Huni Valley)'), -1);
  assert.equal(find('nkwanta (wassa east)'), 1);
});

test('a name alone means the one with most cleared land, in any common spelling', () => {
  assert.equal(find('Nkwanta'), 0);
  assert.equal(find('kibi'), 2);
  assert.equal(find('Nkwa'), -1);
});

const districts = [['Obuasi Municipal', 'Obuasi Municipal', 900, 80], ['Tarkwa Nsuaem', 'Tarkwa Nsuaem', 700, 60], ['Wassa East', 'Wassa East', 300, 20]];
const more = [...rows, row('Abrobuasen', 'Amansie Central', 9), row('Wassa Dunkwa', 'Wassa East', 4), row('Nkwantanan', 'Wassa East', 90)];
const search = (typed) => { const f = searchNames(more, districts, typed); return [f.towns.map((i) => more[i][0]), f.districts.map((d) => d[0]), f.named]; };

test('a big town with no clearing beside it still leads to its district, and the search says the town itself has none', () => {
  assert.deepEqual(search('Obuasi'), [['Abrobuasen'], ['Obuasi Municipal'], false]);
  assert.deepEqual(search('tarkwa'), [[], ['Tarkwa Nsuaem'], false]);
  assert.deepEqual(search('Dunkwa'), [['Wassa Dunkwa'], [], false]);
});

test('the exact name comes first, then names that start with it, each by land cleared', () => {
  assert.deepEqual(search('Nkwanta'), [['Nkwanta', 'Nkwanta', 'Nkwantanan'], [], true]);
  assert.deepEqual(search('Wassa'), [['Wassa Dunkwa'], ['Wassa East'], true]);
  assert.deepEqual(search('Zzz'), [[], [], false]);
});
