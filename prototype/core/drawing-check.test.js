import test from "node:test";
import assert from "node:assert/strict";
import { checkDrawing } from "./drawing-check.js";
const line = (id, x1, y1, x2, y2, layer = "measure") => ({ id, type: "line", layer, x1, y1, x2, y2 });

test("finds a small gap but leaves connected ends and different layers' geometry alone", () => {
  const result = checkDrawing([line("a", 0, 0, 100, 0), line("b", 101, 0, 200, 0), line("c", 200, 0, 200, 200), line("other-layer", 0, 0, 100, 0, "walls")]);
  assert.equal(result.counts.duplicate, undefined);
  assert.equal(result.counts.gap, 1);
  assert.equal(result.issues[0].distance, 1);
  assert.deepEqual(result.issues[0].entityIds.sort(), ["a", "b"]);
});

test("groups reversed duplicate lines once and never mutates the drawing", () => {
  const entities = [line("a", 0, 0, 100, 0), line("b", 100, 0, 0, 0), line("c", 0, 0, 100, 0)];
  const snapshot = structuredClone(entities);
  const result = checkDrawing(entities);
  assert.deepEqual(result.counts, { duplicate: 1 });
  assert.equal(result.issues[0].copies, 3);
  assert.deepEqual(entities, snapshot);
});

test("closed curved-polyline duplicates are independent of their starting vertex and direction", () => {
  const first = { id: "a", type: "polyline", layer: "measure", closed: true, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], bulges: [0.5, 0, 0] };
  const reverse = { ...first, id: "b", points: [first.points[1], first.points[0], first.points[2]], bulges: [-0.5, 0, 0] };
  assert.equal(checkDrawing([first, reverse]).counts.duplicate, 1);
});

test("reports open polylines as notices, near-closed ones as gaps, and missing dimension references", () => {
  const open = { id: "open", type: "polyline", closed: false, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 1 }] };
  const dimension = { ...line("dim", 0, 1000, 100, 1000, "dimensions"), refStart: { entityId: "gone", pointKey: "start" } };
  const result = checkDrawing([open, dimension]);
  assert.equal(result.counts.gap, 1);
  assert.equal(result.counts["open-polyline"], undefined);
  assert.equal(result.counts["lost-anchor"], 1);
  assert.equal(checkDrawing([{ ...open, points: [...open.points.slice(0, 2), { x: 0, y: 100 }] }]).counts["open-polyline"], 1);
});

test("tolerance, zero lengths, issue limit and custom anchor resolution are respected", () => {
  const entities = [line("zero", 0, 0, 0, 0), line("a", 100, 0, 200, 0), line("b", 205, 0, 300, 0),
    { ...line("dim", 0, 1000, 100, 1000, "dimensions"), refEnd: { entityId: "a", pointKey: "end" } }];
  const result = checkDrawing(entities, { tolerance: 10, limit: 1, resolveAnchor: () => false });
  assert.equal(result.total, 3);
  assert.equal(result.issues.length, 1);
  assert.equal(result.truncated, true);
  assert.equal(checkDrawing(entities, { tolerance: 2 }).counts.gap, undefined);
});

test("large connected chains don't create quadratic gap reports", () => {
  const entities = Array.from({ length: 12000 }, (_, i) => line(String(i), i * 100, 0, (i + 1) * 100, 0));
  assert.equal(checkDrawing(entities).total, 0);
});


test("duplicate geometry does not hide a gap to the next segment", () => {
  const result = checkDrawing([line("a",0,0,100,0),line("b",100,0,0,0),line("c",101,0,200,0)]);
  assert.equal(result.counts.duplicate,1); assert.equal(result.counts.gap,1);
});

test("arcs on the same sweep are duplicate geometry even with a different defining middle point", () => {
  const a={id:"a",type:"arc",start:{x:100,y:0},through:{x:0,y:-100},end:{x:-100,y:0}};
  const b={...a,id:"b",through:{x:100/Math.sqrt(2),y:-100/Math.sqrt(2)}};
  assert.equal(checkDrawing([a,b]).counts.duplicate,1);
  assert.equal(checkDrawing([a,{...b,through:{x:0,y:100}}]).counts.duplicate,undefined);
});
