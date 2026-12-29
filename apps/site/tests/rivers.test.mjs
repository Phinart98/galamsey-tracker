// How a river walk ends, what joins it, and the way on from there to the sea
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { downTo, ending, joinLine } from '../src/lib/rivers-geo.ts';

const tano = { name: 'Tano', ends: 'the Tano Lagoon', joins_to: null };
const bia = { name: 'Bia', ends: "the border with Côte d'Ivoire", joins_to: null };
const oda = { name: 'Oda', ends: 'the Offin', joins_to: 'offin' };
const pra = { name: 'Pra', ends: 'the sea at Shama', joins_to: null };

test('each walk says truly where it ends', () => {
  assert.deepEqual([pra, oda, tano, bia].map((r) => ending(r).kind), ['sea', 'river', 'lagoon', 'border']);
  assert.deepEqual([pra, oda, tano, bia].map((r) => ending(r).short), ['the sea', 'the Offin', 'the Tano Lagoon', 'the border']);
  assert.deepEqual([pra, oda, tano, bia].map((r) => ending(r).title), ['The Pra, all the way to the sea', 'The Oda, down to the Offin',
    'The Tano, down to the Tano Lagoon', "The Bia, down to the border with Côte d'Ivoire"]);
  assert.deepEqual([pra, oda, tano, bia].map((r) => ending(r).finish), ['The Pra meets the sea', 'The Oda joins the Offin',
    'The Tano reaches the Tano Lagoon', 'The Bia leaves Ghana']);
  assert.deepEqual([pra, oda, tano, bia].map((r) => ending(r).label), ['To the sea at Shama', 'Into the Offin', 'To the Tano Lagoon',
    "To the border with Côte d'Ivoire"]);
});

test('the way on names every river down to the sea', () => {
  assert.equal(downTo([{ name: 'Pra', left: 110.4 }]), '110 km down the Pra to the sea');
  assert.equal(downTo([{ name: 'Offin', left: 64 }, { name: 'Pra', left: 110.4 }]), '64 km down the Offin and 110 km down the Pra to the sea');
});

test('a river that joins is named, with the clearing along it when we count it', () => {
  assert.equal(joinLine('Ehania'), 'The Ehania joins here');
  assert.equal(joinLine('Oda', { walk: true }), 'The Oda joins here. Follow the Oda');
  assert.equal(joinLine('Disue', { along: '47 patches, 160 hectares' }), 'The Disue joins here. Cleared along it in 12 months: 47 patches, 160 hectares');
});
