import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTown, townKeys } from '../src/lib/towns.ts';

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
