import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareInside } from '../src/lib/clip.ts';

const square = (x, y, size) => [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('a patch reaching past the picture counts only for the part inside', () => {
  near(shareInside([square(1, 1, 2)], [0, 0, 10, 10]), 1);
  near(shareInside([square(9, 4, 2)], [0, 0, 10, 10]), 0.5);
  near(shareInside([square(9, 9, 2)], [0, 0, 10, 10]), 0.25);
  near(shareInside([square(20, 20, 2)], [0, 0, 10, 10]), 0);
});

test('a hole is not counted, whichever way round it is drawn', () => {
  const hole = square(9, 4, 1); // all of the hole is inside, and half of the patch
  for (const h of [hole, hole.toReversed()]) near(shareInside([square(9, 4, 2), h], [0, 0, 10, 10]), 1 / 3);
});

test('no outline counts as nothing', () => near(shareInside([], [0, 0, 1, 1]), 0));
