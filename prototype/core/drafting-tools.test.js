import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chamferSelectedPair, chamferLines } from "./line-chamfer.js";
import { arrayPlacements, arrayEntity, remapArrayReferences } from "./copy-array.js";
import { areaSchedule, areaScheduleCsv, areaSchedulePdf } from "./area-schedule.js";
import { calibrateUnderlay, validUnderlays, underlayCorners, underlayBounds, underlayContains, underlayEntity, drawingEntitiesWithUnderlays, drawingUnderlays } from "./underlays.js";
import { normalizeReusableBlocks, createReusableBlockInstance, expandReusableBlock, updateReusableBlockInstance } from "./reusable-blocks.js";
import { scaleStoredEntity, rotateStoredEntity } from "./entity-transform.js";
import { normalizeLineLayerSettings } from "./line-layers.js";
import { validStoredEntity, validateZamerProject } from "./project-format.js";
import { scaleImportedProject } from "./project-import.js";
import { VectorPdf } from "./vector-pdf.js";
import { pdfPlotBounds } from "./pdf.js";

const line = (id, x1, y1, x2, y2) => ({ id, type: "line", layer: "measure", x1, y1, x2, y2 });
const first = line("a", 0, 0, 1000, 0), second = line("b", 0, 0, 0, 1000);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
test("chamfer trims two branches at independent distances and leaves the far ends fixed", () => {
  const result = chamferSelectedPair(first, second, 200, 300);
  assert.deepEqual([result.first.x1, result.first.y1, result.first.x2, result.first.y2], [200, 0, 1000, 0]);
  assert.deepEqual([result.second.x1, result.second.y1, result.second.x2, result.second.y2], [0, 300, 0, 1000]);
  assert.deepEqual(result.edge, { type: "line", layer: "measure", x1: 200, y1: 0, x2: 0, y2: 300 });
  assert.equal(first.x1, 0);
});
test("distance and angle work at a non-right corner", () => {
  const diagonal = line("c", 0, 0, 500, 500 * Math.sqrt(3));
  const result = chamferSelectedPair(first, diagonal, 100, 0, 30);
  const expected = 100 * Math.sin(Math.PI / 6) / Math.sin(Math.PI / 2);
  near(Math.hypot(result.second.x1, result.second.y1), expected);
  const right = chamferSelectedPair(first, second, 200, 0, 45);
  near(right.second.y1, 200);
});
test("chamfer rejects consumed lines, parallel lines and ambiguous crossing picks", () => {
  for (const d of [0, -1, Infinity, 1000, 2000]) assert.equal(chamferSelectedPair(first, second, d, 100), null);
  assert.equal(chamferSelectedPair(first, line("c", 0, 20, 100, 20), 10, 10), null);
  assert.equal(chamferSelectedPair(first, second, 100, 0, 100), null);
  assert.equal(chamferLines(line("cross", -500, 0, 500, 0), second, { x: 0, y: 0 }, { x: 0, y: 400 }, 50, 50), null);
});
test("grid count includes the original and allows negative row/column steps", () => {
  const values = arrayPlacements({ mode: "grid", rows: 2, columns: 3, stepX: 400, stepY: -250 });
  assert.equal(values.length, 5);
  assert.deepEqual(values.at(-1), { dx: 800, dy: -250, angle: 0 });
  for (const bad of [{ rows: 1, columns: 1 }, { rows: 2, columns: 2, stepX: 0 }, { rows: 2.5, columns: 3 }])
    assert.throws(() => arrayPlacements({ mode: "grid", rows: 2, columns: 3, stepX: 100, stepY: 100, ...bad }));
  assert.throws(() => arrayPlacements({ mode: "grid", rows: 100, columns: 100, stepX: 1, stepY: 1 }));
});
test("full circles do not duplicate the original; partial sweeps reach their end angle", () => {
  const full = arrayPlacements({ mode: "radial", center: { x: 0, y: 0 }, count: 4, sweep: 360 });
  assert.equal(full.length, 3); near(full.at(-1).angle, Math.PI * 1.5);
  const half = arrayPlacements({ mode: "radial", center: { x: 0, y: 0 }, count: 4, sweep: -180 });
  near(half.at(-1).angle, -Math.PI);
  assert.throws(() => arrayPlacements({ mode: "radial", center: { x: NaN, y: 0 }, count: 4, sweep: 360 }));
});
test("unrotated circular copies translate an entire selection without distorting it", () => {
  const translate = (entity, dx, dy) => ({ ...entity, x1: entity.x1 + dx, y1: entity.y1 + dy, x2: entity.x2 + dx, y2: entity.y2 + dy });
  const placement = { center: { x: 0, y: 0 }, angle: Math.PI / 2, rotate: false };
  const a = arrayEntity(first, placement, translate, () => ({ x: 1000, y: 0 }));
  const b = arrayEntity(second, placement, translate, () => ({ x: 1000, y: 0 }));
  near(a.x1, -1000); near(a.y1, 1000); near(b.x1, a.x1); near(b.y1, a.y1);
});
test("array copies remap groups, linked dimensions and hatch boundaries inside each instance", () => {
  const ids = new Map([["a", "a2"], ["b", "b2"], ["h", "h2"]]), groups = new Map([["g", "g2"]]);
  const result = remapArrayReferences({ id: "b", type: "line", groupId: "g", refStart: { entityId: "a", pointKey: "end" }, refEnd: { entityId: "outside" } }, ids, groups);
  assert.equal(result.groupId, "g2"); assert.equal(result.refStart.entityId, "a2"); assert.ok(!result.refEnd);
  assert.deepEqual(remapArrayReferences({ id: "h", type: "hatch", associative: true, boundaryIds: ["a", "b"] }, ids, groups).boundaryIds, ["a2", "b2"]);
  assert.equal(remapArrayReferences({ id: "h", type: "hatch", associative: true, boundaryIds: ["a", "outside"] }, ids, groups).associative, false);
});
const points = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];
test("area schedule calculates actual geometry and updates after a contour is replaced", () => {
  const room = { id: "room", type: "area", layer: "areas", label: "Кухня", points };
  const schedule = areaSchedule([room, { ...room, id: "z", type: "elevation", height: 2800 }, first]);
  assert.equal(schedule.rows.length, 1); assert.equal(schedule.area, 12); assert.equal(schedule.perimeter, 14);
  assert.equal(areaSchedule([{ ...room, points: points.map(p => ({ x: p.x * 2, y: p.y })) }]).area, 24);
  const csv = areaScheduleCsv({ ...schedule, rows: [{ ...schedule.rows[0], label: '=DANGEROUS;"' }] });
  assert.ok(csv.startsWith("\uFEFF")); assert.ok(csv.includes('"\'=DANGEROUS;"""')); assert.ok(csv.includes("12,00"));
});
test("area report PDF paginates and embeds Unicode without rasterizing the table", async () => {
  const font = await fs.readFile(new URL("./fonts/DejaVuSans.ttf", import.meta.url));
  const vector = new VectorPdf(font, font), text = [], add = vector.addPage.bind(vector);
  vector.addPage = page => { const result = add(page), fill = result.ctx.fillText.bind(result.ctx); result.ctx.fillText = (value, ...rest) => { text.push(value); fill(value, ...rest); }; return result; };
  const schedule = areaSchedule(Array.from({ length: 35 }, (_, i) => ({ id: String(i), type: "area", label: `Помещение ${i}`, points })));
  const blob = await areaSchedulePdf(schedule, "Обмер", vector);
  assert.equal(vector.pages.length, 2); assert.ok(text.includes("Итого")); assert.ok(text.includes("420,00"));
  assert.ok(!Buffer.from(await blob.arrayBuffer()).toString("latin1").includes("/Subtype /Image"));
});
const underlay = { id: "u", name: "План", data: "data:image/png;base64,AAAA", x: 0, y: 0, width: 1000, height: 500, rotation: 90, opacity: .5, locked: true, visible: true };
test("underlay calibration keeps the first picked point fixed and scales a rotated sheet", () => {
  const calibrated = calibrateUnderlay(underlay, { x: 100, y: 100 }, { x: 300, y: 100 }, 400);
  assert.equal(calibrated.width, 2000); assert.equal(calibrated.height, 1000);
  assert.equal(calibrated.x, -100); assert.equal(calibrated.y, -100); assert.equal(calibrated.rotation, 90);
  assert.equal(calibrateUnderlay(underlay, { x: 0, y: 0 }, { x: 0, y: 0 }, 300), null);
  const corners = underlayCorners(underlay); near(corners[2].x, -500); near(corners[2].y, 1000);
});
test("underlays survive project export and import scaling, and contribute their rotated bounds to PDF", () => {
  const project = { entities: [], underlays: [underlay] };
  assert.deepEqual(validateZamerProject(structuredClone(project)), project);
  assert.equal(scaleImportedProject(project, 10).underlays[0].width, 10000);
  const bounds = pdfPlotBounds([], undefined, undefined, undefined, [underlay]); near(bounds.minX, -500); near(bounds.maxY, 1000);
  assert.equal(pdfPlotBounds([], undefined, undefined, undefined, [{ ...underlay, visible: false }]), null);
  for (const invalid of [{ opacity: 2 }, { width: 0 }, { data: "https://example.com/image.png" }, { rotation: NaN }])
    assert.equal(validUnderlays([{ ...underlay, ...invalid }]), false);
  assert.throws(() => validateZamerProject({ entities: [], underlays: [underlay, underlay] }), /подложки/);
});
test("block edits preserve instance placement, reflection and scale, and keep part styles and metadata", () => {
  const [definition] = normalizeReusableBlocks([{ id: "d", name: "Стол", parts: [{ ...first, color: "#4e79a7", lineType: "dashed", lineWeight: .5 }], attributes: { article: "A-1", material: "Дуб", note: "Кухня" } }]);
  assert.equal(definition.parts[0].lineType, "dashed");
  const instance = { ...createReusableBlockInstance(definition, "i", { x: 500, y: 600 }), rotation: 45, flipX: true, scale: 2 };
  const nextDefinition = { ...definition, parts: [{ ...definition.parts[0], x2: 2000 }], attributes: { article: "A-2", material: "Берёза" } };
  const next = updateReusableBlockInstance(instance, nextDefinition);
  for (const key of ["x", "y", "rotation", "flipX", "scale", "id"]) assert.equal(next[key], instance[key]);
  assert.equal(next.attributes.article, "A-2"); assert.equal(next.parts[0].lineWeight, .5);
  assert.equal(expandReusableBlock(next)[0].lineType, "dashed");
  const saved = validateZamerProject({ entities: [next], reusableBlocks: [nextDefinition] });
  assert.equal(saved.entities[0].attributes.material, "Берёза");
});

test("legacy underlays migrate to image entities without duplicating canonical images", () => {
  const entity = underlayEntity(underlay);
  assert.equal(entity.type, "underlay"); assert.equal(entity.layer, "underlays");
  assert.deepEqual(drawingEntitiesWithUnderlays({ entities: [first], underlays: [underlay] }), [first, entity]);
  assert.deepEqual(drawingUnderlays({ entities: [entity], underlays: [underlay] }), [entity]);
  assert.throws(() => validateZamerProject({ entities: [null], underlays: [underlay] }), /повреждён объект/);
  assert.equal(validStoredEntity({ ...entity, layer: "measure" }), false);
  assert.equal(validStoredEntity({ ...entity, flipX: "yes" }), false);
});
test("ordinary object transforms preserve raster data and opacity and scale its physical size", () => {
  const entity = underlayEntity({ ...underlay, x: 200, y: 300, rotation: 0, locked: false });
  const scaled = scaleStoredEntity(entity, { x: 100, y: 100 }, 2);
  assert.deepEqual([scaled.x, scaled.y, scaled.width, scaled.height], [300, 500, 2000, 1000]);
  assert.ok(validStoredEntity(scaled)); assert.equal(scaled.data, entity.data); assert.equal(scaled.opacity, .5);
  const rotated = rotateStoredEntity(entity, { x: 0, y: 0 }, Math.PI / 2);
  near(rotated.x, -300); near(rotated.y, 200); near(rotated.rotation, 90); assert.ok(validStoredEntity(rotated));
  const copy = arrayEntity(entity, { center: { x: 0, y: 0 }, angle: Math.PI / 2, rotate: true });
  near(copy.rotation, 90); assert.equal(copy.data, entity.data);
  const project = validateZamerProject({ entities: [entity], lockedLayers: ["underlays"] });
  const imported = scaleImportedProject(project, 10);
  assert.equal(imported.entities[0].width, 10000); assert.equal(imported.entities[0].height, 5000);
  assert.equal(imported.underlays, undefined);
  assert.deepEqual(normalizeLineLayerSettings(project).lockedLayers, ["underlays"]);
});
test("rotated and reflected image selection follows the actual image rectangle", () => {
  const entity = underlayEntity({ ...underlay, x: 200, y: 300, flipX: true });
  assert.equal(underlayContains(entity, { x: 0, y: 0 }), true);
  assert.equal(underlayContains(entity, { x: 300, y: 0 }), false);
  const bounds = underlayBounds(entity);
  near(bounds.minX, -300); near(bounds.maxX, 200); near(bounds.minY, -700); near(bounds.maxY, 300);
  assert.deepEqual(pdfPlotBounds([entity]), bounds);
});
test("image object count and combined payload limits apply to copies too", () => {
  const images = Array.from({ length: 8 }, (_, i) => underlayEntity({ ...underlay, id: `u${i}` }));
  assert.equal(validUnderlays(images), true);
  const large = "data:image/png;base64," + "A".repeat(4 * 1024 * 1024 - 22);
  assert.equal(validUnderlays(images.slice(0, 5).map(e => ({ ...e, data: large }))), false);
  assert.throws(() => validateZamerProject({ entities: [...images, { ...images[0], id: "ninth" }] }), /подложки/);
});
