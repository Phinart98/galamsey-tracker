import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

// Without the last slash Cloudflare first sends a redirect, so one click would use two of the day's free answers
test('links to a place page end with a slash', () => {
  const src = path.resolve(import.meta.dirname, '../src');
  const files = fs.readdirSync(src, { recursive: true }).filter((f) => /\.(astro|ts)$/.test(f));
  const short = files.flatMap((f) => (fs.readFileSync(path.join(src, f), 'utf8').match(/\/places\/\$\{[^}]+\}[`'"?#]/g) ?? []).map((m) => `${f}: ${m}`));
  assert.deepEqual(short, []);
});
