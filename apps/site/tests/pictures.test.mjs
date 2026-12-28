import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { splitPairs } from '../scripts/pairs.mjs';
import { PICTURE_SHARDS, hashId, pictureBase, shardOf } from '../src/lib/pictures.mjs';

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
