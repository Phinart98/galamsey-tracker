// How a river walk ends, what joins it, and the way on from there to the sea
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { downTo, downstream, ending, hardToSee, passedLine, joinLine, startsAt, stretchText } from '../src/lib/rivers-geo.ts';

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
  const offin = { name: 'Offin', ends: 'the Pra', joins_to: 'pra', left: 64 };
  assert.equal(downTo([{ ...pra, left: 110.4 }]), '110 km down the Pra to the sea');
  assert.equal(downTo([offin, { ...pra, left: 110.4 }]), '64 km down the Offin and 110 km down the Pra to the sea');
  assert.equal(downTo([offin]), '64 km down the Offin to the Pra');   // the Pra's pictures are missing: not "to the sea"
});

test('a river that joins is named, with the clearing along it when we count it', () => {
  assert.equal(joinLine('Ehania'), 'The Ehania joins here');
  assert.equal(joinLine('Oda', { walk: true }), 'The Oda joins here. Follow the Oda');
  assert.equal(joinLine('Disue', { along: '47 patches, 160 hectares' }), 'The Disue joins here. Cleared along it in 12 months: 47 patches, 160 hectares');
});

test('the method page says how much land each walk starts with, read from the rivers themselves', () => {
  const r = (name, visible_km2) => ({ name, visible_km2 });
  assert.equal(startsAt([r('Pra', 500), r('Offin', 500)]), '500 km²');
  assert.equal(startsAt([r('Pra', 500), r('Oda', 1500)]), '500 km² (1,500 km² for the Oda)');
  assert.equal(startsAt([r('Bia', 3650), r('Pra', 500), r('Mansi', 200), r('Densu', 200), r('Oda', 1500), r('Ayensu', 200)]),
    '500 km² (200 km² for the Mansi, the Densu and the Ayensu, 1,500 km² for the Oda and 3,650 km² for the Bia)');
});

test('where a river ends up comes from the river list, not from pictures that may be older than a new walk', () => {
  const list = JSON.parse(fs.readFileSync(new URL('../../../pipeline/rivers.json', import.meta.url), 'utf8'));
  const ends = (slug) => downstream(slug, list).map((r) => r.slug);
  assert.deepEqual(ends('oda'), ['offin', 'pra']);
  assert.deepEqual(ends('mansi'), ['ankobra']);
  assert.deepEqual(ends('anum'), ['pra']);
  assert.deepEqual(ends('tano'), []);
  assert.deepEqual(downstream('oda', [{ slug: 'oda', joins_to: 'offin' }]), []); // a river missing from the list
});

test('only the rivers that hide under trees say so: the Mansi starts as high up but its valley is bare', () => {
  const list = JSON.parse(fs.readFileSync(new URL('../../../pipeline/rivers.json', import.meta.url), 'utf8'));
  assert.deepEqual(list.filter((r) => hardToSee(r.slug, list)).map((r) => r.slug), ['densu', 'ayensu']);
});

test('a stretch is as long as the two distances a reader sees, not as long as its picture', () => {
  assert.equal(stretchText(182.4, 176.3), '6 km');  // 5 km of picture, where the river winds
  assert.equal(stretchText(81.6, 76.4), '6 km');    // shown as 82 km to 76 km
  assert.equal(stretchText(5.2, 0), '5.2 km');
});

test('the end of a walk counts one patch, many or none in its own words', () => {
  assert.equal(passedLine(1, 'One', '2.0 hectares'), 'One patch of land cleared in the last 12 months lies within 1 km of it on the way, 2.0 hectares in all.');
  assert.equal(passedLine(27, '27', '147 hectares'), '27 patches of land cleared in the last 12 months lie within 1 km of it on the way, 147 hectares in all.');
  assert.equal(passedLine(0, 'No', '0.0 hectares'), 'We found no land cleared within 1 km of it in the last 12 months.');
});
