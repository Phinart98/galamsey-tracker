// What the posts promise: the right month, a different place each week, and links that open what the post says
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { firstSeen, reviewedMonth, weekNo } from '../src-studio/lib/weeks.ts';
import { worthPosting } from '../src-studio/lib/news-links.ts';

const DAY = 864e5;

test('each first Friday reviews the month before it, whatever day the data reaches', () => {
  const months = [];
  for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += DAY) {
    const d = new Date(t);
    if (d.getUTCDay() !== 5 || d.getUTCDate() > 7) continue;
    const seen = new Set([-4, -3, -1, 0].map((n) => reviewedMonth(new Date(t + n * DAY)).toISOString().slice(0, 7))); // Monday, Tuesday, Thursday, Friday builds
    assert.equal(seen.size, 1);
    months.push(...seen);
  }
  assert.deepEqual(months, ['2026-12', ...Array.from({ length: 11 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`)]);
});

test('the month in review says how far the data reaches when it stops before the month does', () => {
  const december = new Date(Date.UTC(2026, 11, 1));
  assert.equal(firstSeen(december, '2026-12-27'), 'from 1 to 27 December 2026');
  assert.equal(firstSeen(december, '2026-12-31'), 'in December 2026');
  assert.equal(firstSeen(december, '2027-01-03'), 'in December 2026');
});

test('the week moves on by one every Monday and never in between', () => {
  const monday = Date.UTC(2027, 0, 4);
  for (let w = 0; w < 60; w++) for (const d of [0, 1, 4, 6]) assert.equal(weekNo(new Date(monday + (w * 7 + d) * DAY)), weekNo(new Date(monday)) + w);
});

test('a news post is about galamsey, and its headline names no company or person', () => {
  assert.ok(worthPosting({ title: 'Two dead as galamsey pit collapses at Obuasi', lead: '' }));
  assert.ok(worthPosting({ title: 'Pit collapses at Obuasi, two dead', lead: 'The illegal miners were trapped at dawn.' }));
  assert.ok(!worthPosting({ title: 'Three dead in road crash near Obuasi', lead: 'The bus hit a truck.' }));
  assert.ok(!worthPosting({ title: 'Soldiers raid Acheampong Mining over galamsey', lead: '' }));
});

test('every link in a post opens a page and a part of it that exist', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const read = (dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => /\.(ts|astro)$/.test(f)).map((f) => fs.readFileSync(path.join(root, dir, f), 'utf8')).join('\n');
  const links = [...read('src-studio').matchAll(/\$\{SITE\}\/(\w*)#(\w+)/g)];
  assert.ok(links.length >= 3);
  for (const [, page, id] of links) {
    assert.match(fs.readFileSync(path.join(root, `src/pages/${page || 'index'}.astro`), 'utf8'), new RegExp(`id="${id}"`), `/${page}#${id}`);
  }
});
