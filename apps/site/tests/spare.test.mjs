// One picture that cannot be read must not stop the site from being published (src/lib/spare.ts)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withSpare } from '../src/lib/spare.ts';

test('a share card that cannot be drawn becomes the spare one, and says so', async () => {
  const said = [];
  const draw = withSpare(async (id) => { if (id === 'bad') throw new Error('cut short'); return `card of ${id}`; }, async () => 'home card', 1, (s) => said.push(s));
  assert.equal(await draw('a'), 'card of a');
  assert.equal(await draw('bad'), 'home card');
  assert.match(said.join(), /bad.*cut short/);
});

test('when more than a few cannot be drawn something else is wrong, so the build stops', async () => {
  const draw = withSpare(async () => { throw new Error('no pictures'); }, async () => 'home card', 2, () => {});
  await draw('a');
  await draw('b');
  await assert.rejects(draw('c'), /no pictures/);
});
