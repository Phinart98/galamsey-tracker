// The line under the total while an area we just added is still news
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addedLine, countedTiles } from '../src/lib/added.ts';

test('added areas are dated and named, so the bigger total is not read as new clearing', () => {
  assert.equal(addedLine({ since: '2027-01-04', names: ['Dormaa', 'Suaman'], ha: 821, places: 112 }),
    'Since January 2027 we also count land around Dormaa and Suaman. They hold 821 of these hectares.');
});

test('one added area is "it"', () => {
  assert.equal(addedLine({ since: '2027-03-01', names: ['Dormaa'], ha: 1200, places: 40 }),
    'Since March 2027 we also count land around Dormaa. It holds 1,200 of these hectares.');
});

test('three added areas read as a list', () => {
  assert.match(addedLine({ since: '2027-03-01', names: ['A', 'B', 'C'], ha: 5, places: 2 }), /around A, B and C\. They hold/);
});

test('nothing to say when no area is new', () => {
  assert.equal(addedLine(undefined), null);
});

test('an area counts on the site only once a weekly run has counted it', () => {
  const tiles = { A: { enabled: true }, B: { enabled: false }, C: { enabled: true } };
  assert.deepEqual(countedTiles(tiles, { tiles: ['A', 'B'] }), { A: { enabled: true } });
  assert.deepEqual(Object.keys(countedTiles(tiles, { tiles: ['A', 'C'] })), ['A', 'C']);
  assert.deepEqual(Object.keys(countedTiles(tiles, null)), ['A', 'C']); // before the very first run
});
