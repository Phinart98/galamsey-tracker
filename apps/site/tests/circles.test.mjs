import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearestCircle, radius } from '../src/lib/circles.ts';

test('circles on the map grow with the size of the patch', () => {
  assert.equal(radius(1), 3);
  assert.equal(radius(121), 20);
  assert.equal(radius(5000), 20);
});

test('a tap picks the patch under the finger, not the largest one nearby', () => {
  const big = { x: 0, y: 0, ha: 121 };
  const small = { x: 26, y: 0, ha: 1 };
  assert.equal(nearestCircle({ x: 26, y: 1 }, [big, small]), small);
  assert.equal(nearestCircle({ x: 24, y: 6 }, [big, small]), small); // between the two, its edge is closer
  assert.equal(nearestCircle({ x: 15, y: 0 }, [big, small]), big); // on the big one, though the small one is nearer than its middle
  assert.equal(nearestCircle({ x: 3, y: 0 }, [big, { x: 4, y: 0, ha: 1 }]).ha, 1); // one on top of the other
  assert.equal(nearestCircle({ x: 0, y: 0 }, []), null);
});
