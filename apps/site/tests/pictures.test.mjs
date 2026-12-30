import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { checkPairs, splitPairs, writePairs } from '../scripts/pairs.mjs';
import { PICTURE_SHARDS, hasPictures, hashId, pictureBase, shardOf } from '../src/lib/pictures.mjs';

const BASE = 'https://galamsey-tracker-pictures.pages.dev';
const pair = (id) => `chips/${id}/pair-720.webp`;

// These answers are published: a different one would send pages to a project without the picture
test('a place keeps its picture project for good', () => {
  assert.equal(PICTURE_SHARDS, 4);
  assert.deepEqual(['2025-11-6056n1723w', '2025-11-5813n2014w', '2026-03-5000n2368w', '2026-03-5000n2368w-2'].map(hashId), [3327629281, 3871481096, 41762079, 3295687497]);
});

test('places spread evenly over the four projects', () => {
  const n = [0, 0, 0, 0];
  for (let lat = 5000; lat < 6500; lat += 15) for (let lon = 1500; lon < 2500; lon += 10) n[shardOf(`2026-01-${lat}n${lon}w`) - 1]++;
  for (const x of n) assert.ok(x > 2300 && x < 2700, `${n}`);
});

test('only place pictures on Cloudflare are shared out', () => {
  const id = '2025-11-6056n1723w';
  assert.equal(pictureBase(BASE, pair(id)), `https://galamsey-tracker-pictures-${shardOf(id)}.pages.dev`);
  assert.equal(pictureBase(BASE, 'rivers/ankobra/202611/tile-001.webp'), BASE);
  assert.equal(pictureBase(BASE, 'spread/a.webp'), BASE);
  assert.equal(pictureBase('', pair(id)), '');
  assert.equal(pictureBase('http://localhost:4000', pair(id)), 'http://localhost:4000');
});

test('each pair is published in the project its page points at, and the first folder keeps them all', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pairs-test-'));
  const ids = Array.from({ length: 40 }, (_, i) => `2026-02-${6000 + i}n2000w`);
  for (const id of ids) {
    fs.mkdirSync(path.join(root, 'all/chips', id), { recursive: true });
    fs.writeFileSync(path.join(root, 'all', pair(id)), id);
  }
  const folders = splitPairs(path.join(root, 'all'), path.join(root, 'split'));
  assert.equal(folders.length, 4);
  for (const id of ids) {
    const has = folders.map((f) => fs.existsSync(path.join(f, pair(id))));
    assert.equal(has.filter(Boolean).length, 1);
    assert.equal(pictureBase(BASE, pair(id)), `https://galamsey-tracker-pictures-${has.indexOf(true) + 1}.pages.dev`);
    assert.ok(fs.existsSync(path.join(root, 'all', pair(id))));
  }
  fs.rmSync(root, { recursive: true });
});

sharp.cache(false); // or Windows keeps the test's files open
const REST = { last_seen: '2026-12-01' };
async function indexWith(root, ids) {
  const index = {};
  for (const id of ids) {
    const files = Object.fromEntries(['before', 'after'].map((half) => [half, { files: { '720.webp': `chips/${id}/${half}-720.webp` } }]));
    index[id] = { id, ...REST, chips: files };
    fs.mkdirSync(path.join(root, 'chips', id), { recursive: true });
    for (const half of ['before', 'after']) {
      await sharp({ create: { width: 8, height: 8, channels: 3, background: '#555' } }).webp().toFile(path.join(root, `chips/${id}/${half}-720.webp`));
    }
  }
  return index;
}

test('one picture that cannot be read does not stop the others from being published', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pairs-test-'));
  const index = await indexWith(root, ['a', 'b', 'c']);
  fs.writeFileSync(path.join(root, 'chips/b/after-720.webp'), 'half a pict');
  fs.rmSync(path.join(root, 'chips/c/before-720.webp'));
  const said = [];
  const got = await writePairs(root, index, path.join(root, 'out'), '2026-12-27', (line) => said.push(line));
  assert.deepEqual(got, { written: 1, missing: 2 });
  assert.ok(!fs.existsSync(path.join(root, 'out', pair('b')))); // never half a file
  assert.match(said.join(), /::warning::.*\bb\b/);
  fs.rmSync(root, { recursive: true });
});

test('publishing stops when many pictures are missing, because a publish replaces everything that was there', () => {
  assert.doesNotThrow(() => checkPairs({ written: 7800, missing: 12 }));
  assert.throws(() => checkPairs({ written: 0, missing: 0 }), /no pictures/i);
  assert.throws(() => checkPairs({ written: 7000, missing: 900 }), /900/);
});

test('a before picture taken after the clearing began is not shown as one', () => {
  const place = (before) => ({ first_seen: '2025-10-24', chips: { before: { date: before }, after: { date: '2026-10-01' } } });
  assert.equal(hasPictures(place('2025-10-23')), true);
  assert.equal(hasPictures(place('2025-10-24')), false);
  assert.equal(hasPictures({ first_seen: '2025-10-24', chips: { missing: true } }), false);
  assert.equal(hasPictures({ first_seen: '2025-10-24', chips: null }), false);
});
