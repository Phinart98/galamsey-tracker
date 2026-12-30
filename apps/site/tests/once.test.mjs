import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from '../src/lib/once.ts';

test('everyone who asks shares one download', async () => {
  let asked = 0;
  const get = once(async () => { asked += 1; return ['a']; });
  const [first, second] = await Promise.all([get(), get()]);
  assert.equal(first, second);
  assert.equal(await get(), first);
  assert.equal(asked, 1);
});

test('a failed download is forgotten, so the next try loads it again', async () => {
  let asked = 0;
  const get = once(async () => { asked += 1; if (asked === 1) throw new Error('offline'); return 'here'; });
  await assert.rejects(get(), /offline/);
  assert.equal(await get(), 'here');
  assert.equal(asked, 2);
});
