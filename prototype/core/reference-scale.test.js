import test from "node:test";
import assert from "node:assert/strict";
import { referenceScale } from "./reference-scale.js";
import { scaleStoredEntity } from "./entity-transform.js";

const base = { x: 300, y: 700 }, reference = { x: 900, y: 1500 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test("three-point scaling uses the ratio of distances and keeps the base fixed without rotating", () => {
  const result = referenceScale(base, reference, { point: { x: -1700, y: 700 } });
  assert.equal(result.referenceLength, 1000); assert.equal(result.factor, 2);
  const entity = { type: "line", x1: base.x, y1: base.y, x2: reference.x, y2: reference.y };
  const scaled = scaleStoredEntity(entity, base, result.factor);
  assert.deepEqual([scaled.x1, scaled.y1, scaled.x2, scaled.y2], [300, 700, 1500, 2300]);
  assert.deepEqual(entity, { type: "line", x1: 300, y1: 700, x2: 900, y2: 1500 });
});
test("exact target lengths and coefficients produce the same uniform scale", () => {
  const length = referenceScale(base, reference, { length: 2500 });
  const factor = referenceScale(base, reference, { factor: 2.5 });
  assert.deepEqual(length, factor);
  assert.deepEqual(length.end, { x: 1800, y: 2700 });
  const direction = referenceScale(base, reference, { point: { x: 300, y: 1700 }, length: 2500 });
  assert.deepEqual(direction.end, { x: 300, y: 3200 }); assert.equal(direction.factor, 2.5);
  const shrink = referenceScale(base, reference, { factor: .001 });
  near(shrink.length, 1); near(referenceScale(base, reference, { point: shrink.end }).factor, .001);
});
test("incomplete references and zero, negative, non-finite or excessive target scales are rejected", () => {
  assert.equal(referenceScale(base, base, { factor: 2 }), null);
  assert.equal(referenceScale(base, reference), null);
  assert.equal(referenceScale(base, reference, { point: base }), null);
  assert.equal(referenceScale(base, reference, { point: { x: NaN, y: 0 } }), null);
  for (const factor of [0, -1, .00099, 1001, NaN, Infinity, null, "2"])
    assert.equal(referenceScale(base, reference, { factor }), null);
  for (const length of [0, -10, NaN, Infinity, null])
    assert.equal(referenceScale(base, reference, { length }), null);
});
