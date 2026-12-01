import test from "node:test";
import assert from "node:assert/strict";
import {
  hatchFaces,
  hatchRegion,
  createHatch,
  hatchContains,
  hatchBounds,
  syncHatchAssociations,
  hatchPatternLines,
  renderHatch,
} from "./hatching.js";
import { validStoredEntity, validateZamerProject } from "./project-format.js";
import { scaleStoredEntity, rotateStoredEntity } from "./entity-transform.js";
import { buildDxf } from "./dxf.js";
import { importDxf } from "./dxf-import.js";
import { dxfToDwg, dwgToDxf, saveSourceDwg } from "./dwg.js";
import { createCadSource } from "./cad-source.js";
import {
  DxfReader,
  DwgReader,
  Hatch,
  Ellipse,
  XYZ,
} from "./vendor/acad-ts-3.9.0/index.js";
import { writeDwgDocument } from "./dwg-compat.js";
const rect = (id, x1 = 0, y1 = 0, x2 = 1000, y2 = 800) => ({
  id,
  type: "rectangle",
  layer: "measure",
  x1,
  y1,
  x2,
  y2,
});
const line = (id, x1, y1, x2, y2) => ({
  id,
  type: "line",
  layer: "measure",
  x1,
  y1,
  x2,
  y2,
});
const outer = rect("outer"),
  hole = rect("hole", 200, 200, 600, 600),
  island = rect("island", 300, 300, 400, 400);
const make = (options = {}) =>
  createHatch(
    "h",
    hatchRegion([outer, hole, island], { x: 100, y: 100 }),
    options,
  );

test("hatch finds the bounded face through intersecting independent lines, ignoring open tails", () => {
  const sources = [
    line("a", 0, 0, 1000, 0),
    line("b", 1000, 0, 1000, 800),
    line("c", 1000, 800, 0, 800),
    line("d", 0, 800, 0, 0),
    line("split", 500, -200, 500, 900),
    line("tail", 800, 800, 800, 1000),
  ];
  const region = hatchRegion(sources, { x: 750, y: 300 });
  assert.ok(region);
  assert.deepEqual(hatchBounds(region), {
    minX: 500,
    minY: 0,
    maxX: 1000,
    maxY: 800,
  });
  assert.equal(hatchRegion(sources.slice(0, 3), { x: 100, y: 100 }), null);
  assert.equal(hatchRegion(sources, { x: 1100, y: 500 }), null);
});
test("nested islands remain holes with normal, outer and ignore-island fill rules", () => {
  const h = make();
  assert.equal(h.contours.length, 3);
  assert.ok(hatchContains(h, { x: 100, y: 100 }));
  assert.ok(!hatchContains(h, { x: 250, y: 250 }));
  assert.ok(hatchContains(h, { x: 350, y: 350 }));
  assert.ok(!hatchContains({ ...h, islandStyle: 1 }, { x: 350, y: 350 }));
  assert.ok(hatchContains({ ...h, islandStyle: 2 }, { x: 250, y: 250 }));
});
test("circles and bulged polylines form closed hatch outlines", () => {
  const circle = { id: "c", type: "circle", cx: 0, cy: 0, radius: 100 };
  const region = hatchRegion([circle], { x: 0, y: 0 });
  assert.ok(region);
  assert.equal(region.contours[0].length, 128);
  const polyline = {
    id: "p",
    type: "polyline",
    closed: true,
    points: [
      { x: -100, y: 0 },
      { x: 100, y: 0 },
    ],
    bulges: [1, 1],
  };
  assert.ok(hatchRegion([polyline], { x: 0, y: 0 }));
});
test("associative hatch follows independent boundary edits, survives undo and freezes if boundary opens", () => {
  const sources = [structuredClone(outer), structuredClone(hole)];
  const h = createHatch("h", hatchRegion(sources, { x: 100, y: 100 }));
  const entities = [...sources, h];
  syncHatchAssociations(entities);
  sources[0].x2 = 1400;
  syncHatchAssociations(entities);
  assert.equal(hatchBounds(h).maxX, 1400);
  sources[0].x2 = 1000;
  syncHatchAssociations(entities);
  assert.equal(hatchBounds(h).maxX, 1000);
  assert.equal(h.contours.length, 2);
  const saved = JSON.stringify(h.contours);
  entities.splice(0, 1);
  syncHatchAssociations(entities);
  assert.equal(JSON.stringify(h.contours), saved);
});
test("standalone transforms preserve the hatch pattern and detach its old association", () => {
  const h = make({ spacing: 50 });
  const scaled = scaleStoredEntity(h, { x: 0, y: 0 }, 2);
  assert.equal(scaled.spacing, 100);
  assert.equal(scaled.associative, false);
  assert.ok(validStoredEntity(scaled));
  const rotated = rotateStoredEntity(h, { x: 0, y: 0 }, Math.PI / 2);
  assert.equal(rotated.angle, 135);
  assert.ok(validStoredEntity(rotated));
  assert.equal(rotated.boundaryIds.length, 0);
  validateZamerProject({
    version: 2,
    entities: [h],
    visibleLayers: ["measure"],
  });
  assert.equal(
    validStoredEntity({
      ...h,
      contours: [
        [
          { x: 0, y: 0 },
          { x: NaN, y: 1 },
          { x: 2, y: 0 },
        ],
      ],
    }),
    false,
  );
  assert.throws(
    () =>
      hatchFaces(
        Array.from({ length: 1700 }, (_, i) => line(String(i), 0, i, 10, i)),
      ),
    /Слишком много/,
  );
});
test("hatch redraw clips islands and caps work for extremely dense patterns", () => {
  let strokes = 0,
    clips = 0;
  const context = {
    globalAlpha: 1,
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    clip(rule) {
      assert.equal(rule, "evenodd");
      clips++;
    },
    setLineDash() {},
    stroke() {
      strokes++;
    },
  };
  renderHatch(
    context,
    make({ spacing: 0.01 }),
    { scale: 1, panX: 0, panY: 0 },
    "#444",
    { width: 1000, height: 800 },
  );
  assert.equal(clips, 1);
  assert.ok(strokes > 0 && strokes < 1210);
});
test("DXF and DWG keep an editable native HATCH with holes, pattern, transparency and color", async () => {
  const h = {
    ...make({ spacing: 50, angle: 30 }),
    color: "#5b8a86",
    lineWeight: 0.5,
  };
  const dxf = buildDxf([h]);
  const native = [
    ...DxfReader.readFromStream(new TextEncoder().encode(dxf)).entities,
  ];
  assert.equal(native.length, 1);
  assert.ok(native[0] instanceof Hatch);
  assert.equal(native[0].paths.length, 3);
  for (const bytes of [dxf, await dwgToDxf(await dxfToDwg(dxf))]) {
    const imported = importDxf(bytes);
    const actual = imported.project.entities.find((e) => e.type === "hatch");
    assert.ok(actual);
    assert.equal(actual.contours.length, 3);
    assert.equal(actual.pattern, "ANSI31");
    assert.equal(actual.color, h.color);
    assert.equal(actual.lineWeight, h.lineWeight);
    assert.ok(Math.abs(actual.opacity - h.opacity) < 0.005);
    assert.ok(hatchContains(actual, { x: 350, y: 350 }));
    assert.ok(!hatchContains(actual, { x: 250, y: 250 }));
    const family = hatchPatternLines(actual)[0];
    assert.ok(Math.abs(family.angle - 30) < 1e-6);
    assert.ok(
      Math.abs(Math.hypot(family.offset.x, family.offset.y) - 50) < 1e-6,
    );
  }
});
test("editing a native DWG hatch preserves the original ellipse and supports adding another hatch", async () => {
  const bytes = await dxfToDwg(buildDxf([make()]));
  const doc = DwgReader.readFromStream(bytes.buffer);
  const ellipse = new Ellipse();
  ellipse.center = new XYZ(2000, 1000, 0);
  ellipse.majorAxisEndPoint = new XYZ(500, 0, 0);
  doc.entities.add(ellipse);
  const sourceBytes = writeDwgDocument(doc),
    imported = importDxf(await dwgToDxf(sourceBytes)),
    source = createCadSource(sourceBytes, "hatch.dwg", imported);
  const h = imported.project.entities.find((e) => e.type === "hatch");
  h.pattern = "SOLID";
  h.opacity = 0.8;
  delete h.patternLines;
  imported.project.entities.push(
    createHatch(
      "new",
      hatchRegion([rect("r", 2000, 2000, 3000, 3000)], { x: 2200, y: 2200 }),
      { pattern: "CROSS", angle: 15, spacing: 80 },
    ),
  );
  const result = await saveSourceDwg(source, imported.project);
  const reopened = DwgReader.readFromStream(result.buffer);
  assert.equal(
    [...reopened.entities].filter((e) => e instanceof Ellipse).length,
    1,
  );
  const hatches = [...reopened.entities].filter((e) => e instanceof Hatch);
  assert.equal(hatches.length, 2);
  assert.ok(hatches.some((h) => h.isSolid));
});

test("a reusable block keeps native hatch artwork through reflected transforms and DXF export", async () => {
  const {
    createReusableBlockDefinition,
    createReusableBlockInstance,
    expandReusableBlock,
  } = await import("./reusable-blocks.js");
  const definition = createReusableBlockDefinition("def", "Штриховка", [
    make(),
  ]);
  assert.ok(definition);
  const instance = {
    ...createReusableBlockInstance(definition, "block", { x: 2000, y: 2000 }),
    rotation: 90,
    flipX: true,
  };
  const expanded = expandReusableBlock(instance);
  assert.equal(expanded[0].type, "hatch");
  assert.ok(validStoredEntity({ ...expanded[0], id: "expanded" }));
  const dxf = buildDxf([instance]);
  const imported = importDxf(dxf);
  assert.equal(imported.project.entities[0].type, "block");
  const artwork = expandReusableBlock(imported.project.entities[0]);
  assert.equal(artwork[0].type, "hatch");
  assert.equal(artwork[0].contours.length, 3);
});

test("block boundaries can be picked and continue driving their associative hatch", () => {
  const block = {
    id: "block-boundary",
    type: "block",
    kind: "reusable",
    x: 3000,
    y: 2000,
    scale: 2,
    rotation: 90,
    parts: [outer],
  };
  const h = createHatch("h", hatchRegion([block], { x: 2200, y: 2800 }));
  assert.ok(h);
  assert.deepEqual(h.boundaryIds, ["block-boundary"]);
  syncHatchAssociations([block, h]);
  const before = hatchBounds(h);
  block.x += 500;
  syncHatchAssociations([block, h]);
  assert.ok(Math.abs(hatchBounds(h).minX - before.minX - 500) < 1e-6);
});

test("imported PAT dash runs keep gaps, dots and phase instead of becoming arbitrary dashed strokes", async () => {
  const { hatchCanvasDash } = await import("./hatching.js");
  assert.deepEqual(hatchCanvasDash([-2, 1, -1], 2), {
    lengths: [2, 6],
    offset: -4,
  });
  assert.deepEqual(hatchCanvasDash([2, -1, 1], 1), {
    lengths: [3, 1],
    offset: 1,
  });
  assert.deepEqual(hatchCanvasDash([0, -10], 1), {
    lengths: [0, 10],
    offset: 0,
  });
  assert.equal(hatchCanvasDash([-10, -2], 1), null);
});

test("a trimmed capsule follows the drawn arc side and keeps the complete connected face", () => {
  const sources = [
    line("top", 0, 0, 1000, 0),
    line("right", 1000, 0, 1000, 800),
    line("bottom", 0, 800, 1000, 800),
    {
      id: "cap",
      type: "arc",
      layer: "measure",
      start: { x: 0, y: 800 },
      through: { x: -400, y: 400 },
      end: { x: 0, y: 0 },
    },
    line("cut1", 0, 800, 600, 400),
    line("cut2", 600, 400, 1000, 800),
  ];
  const region = hatchRegion(sources, { x: 100, y: 100 });
  assert.ok(region);
  const hatch = createHatch("h", region);
  assert.ok(hatchContains(hatch, { x: -300, y: 400 }));
  assert.ok(hatchContains(hatch, { x: 900, y: 100 }));
  assert.ok(!hatchContains(hatch, { x: 600, y: 700 }));
  assert.ok(Math.abs(hatchBounds(hatch).minX + 400) < 1e-6);
});
test("a trimmed line whose endpoints lie between circle tessellation vertices still divides the circle", () => {
  const circle = {
    id: "rim",
    type: "circle",
    layer: "measure",
    cx: 0,
    cy: 0,
    radius: 1000,
  };
  const a = { x: 1000 * Math.cos(0.317), y: 1000 * Math.sin(0.317) },
    b = { x: 1000 * Math.cos(2.173), y: 1000 * Math.sin(2.173) };
  const faces = hatchFaces([circle, line("chord", a.x, a.y, b.x, b.y)]);
  assert.equal(faces.length, 2);
  assert.ok(faces.every((face) => face.boundaryIds.includes("chord")));
  const total = faces.reduce((sum, face) => sum + face.area, 0);
  assert.ok(Math.abs(total - Math.PI * 1e6) / (Math.PI * 1e6) < 0.001);
});
test("changing one boundary does not shift the seed into a different adjacent hatch cell", () => {
  const sources = [
    rect("shell", 0, 0, 2000, 1000),
    line("split", 1000, 0, 1000, 1000),
  ];
  const h = createHatch("h", hatchRegion(sources, { x: 900, y: 500 }));
  syncHatchAssociations([...sources, h]);
  sources[0].x1 = -1000;
  syncHatchAssociations([...sources, h]);
  assert.equal(h.seedPoint.x, 900);
  assert.equal(hatchBounds(h).maxX, 1000);
});
test("trimming boundaries remaps hatch references to all resulting pieces", async () => {
  const { remapHatchBoundaries } = await import("./hatch-boundaries.js");
  const h = make(),
    pieces = new Map([["outer", [{ id: "outer" }, { id: "outer-piece" }]]]);
  const mapped = remapHatchBoundaries(h, pieces);
  assert.ok(mapped.boundaryIds.includes("outer-piece"));
  assert.ok(h.boundaryIds.every((id) => id !== "outer-piece"));
});

test("older automatic hatches stop treating a stale area annotation as a cut boundary", () => {
  const draft = rect("draft", 0, 0, 1000, 1000),
    area = {
      id: "area",
      type: "area",
      layer: "areas",
      points: [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
        { x: 0, y: 1000 },
      ],
    };
  const hatch = createHatch(
    "h",
    hatchRegion([draft, area], { x: 100, y: 100 }),
  );
  assert.ok(hatch.boundaryIds.includes("area"));
  syncHatchAssociations([draft, area, hatch]);
  draft.x1 = -500;
  syncHatchAssociations([draft, area, hatch]);
  assert.equal(hatchBounds(hatch).minX, -500);
});
