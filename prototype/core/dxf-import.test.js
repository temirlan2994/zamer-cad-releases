import test from "node:test";
import assert from "node:assert/strict";
import { buildDxf } from "./dxf.js";
import { dwgToDxf, dxfToDwg } from "./dwg.js";
import { importDxf } from "./dxf-import.js";
import { validateZamerProject } from "./project-format.js";
import { createReusableBlockDefinition, createReusableBlockInstance, expandReusableBlock } from "./reusable-blocks.js";

function fixture(entities, units = 4, tables = []) {
  return [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, units, 0, "ENDSEC",
    0, "SECTION", 2, "TABLES", ...tables, 0, "ENDSEC",
    0, "SECTION", 2, "ENTITIES", ...entities, 0, "ENDSEC", 0, "EOF", ""].join("\n");
}

test("native CAD import preserves real-world units, layer lock, color and curved polyline direction", () => {
  const { project, skipped } = importDxf(fixture([
    0, "LINE", 8, "Стены", 10, 1, 20, 2, 11, 4, 21, 5,
    0, "LWPOLYLINE", 8, "Стены", 70, 1, 10, 0, 20, 0, 42, 1, 10, 1, 20, 0, 42, 1,
    0, "POINT", 8, "Стены", 10, 1, 20, 1,
  ], 5, [0, "LAYER", 2, "Стены", 70, 5, 62, 7, 420, 0x782c62]));
  assert.equal(skipped, 1);
  assert.deepEqual(project.entities[0], { type: "line", id: "dxf-0", layer: "line-layer-dxf-1", x1: 10, y1: -20, x2: 40, y2: -50 });
  assert.deepEqual(project.entities[1].bulges, [-1, -1]);
  assert.deepEqual(project.customLineLayers, [{ id: "line-layer-dxf-1", name: "Стены", color: "#782c62" }]);
  assert.deepEqual(project.lockedLayers, ["line-layer-dxf-1"]);
  assert.ok(!project.visibleLayers.includes("line-layer-dxf-1"));
  assert.equal(validateZamerProject(project), project);
});

test("Zamer CAD exchange preserves editable dimensions and native block references", async () => {
  const definition = createReusableBlockDefinition("template", "Узел", [
    { id: "element", type: "line", layer: "measure", x1: 0, y1: 0, x2: 100, y2: 300 },
  ]);
  const insert = { ...createReusableBlockInstance(definition, "placed", { x: 110, y: 210 }), rotation: 90, flipX: true, scale: 2 };
  const dxf = buildDxf([
    { id: "dimension", type: "line", layer: "dimensions", measurementType: "aligned", x1: 0, y1: 10, x2: 400, y2: 10, offset: 100 },
    insert,
  ]);
  const [originalLine] = expandReusableBlock(insert);
  for (const source of [dxf, await dwgToDxf(await dxfToDwg(dxf))]) {
    const { project, skipped } = importDxf(source);
    assert.equal(skipped, 0);
    assert.equal(project.reusableBlocks[0].name, "Узел");
    const restoredInsert = project.entities.find(entity => entity.type === "block");
    const [restoredLine] = expandReusableBlock(restoredInsert);
    for (const coordinate of ["x1", "y1", "x2", "y2"]) assert.ok(Math.abs(restoredLine[coordinate] - originalLine[coordinate]) < 1e-8);
    const dimension = project.entities.find(entity => entity.layer === "dimensions");
    assert.equal(dimension.x2, 400);
    assert.equal(dimension.dimY2, 110);
    assert.equal(validateZamerProject(project), project);
  }
});

test("CAD import rejects invalid or unsupported input", () => {
  assert.throws(() => importDxf("AutoCAD Binary DXF"), /двоичном/);
  assert.throws(() => importDxf("0\nSECTION\n2\n"), /повреждён/);
  assert.throws(() => importDxf(fixture([0, "POINT", 10, 0, 20, 0])), /нет поддерживаемых объектов/);
});

test("nested CAD blocks resolve forward definitions with rotation, base points and inherited layers", async () => {
  const input = [0,"SECTION",2,"HEADER",9,"$INSUNITS",70,4,0,"ENDSEC",
    0,"SECTION",2,"BLOCKS",
    0,"BLOCK",2,"Outer",10,10,20,20,
      0,"INSERT",2,"Inner",8,"0",10,110,20,220,41,2,42,2,50,90,
    0,"ENDBLK",
    0,"BLOCK",2,"Inner",10,5,20,7,
      0,"LINE",8,"0",10,5,20,7,11,15,21,7,
      0,"CIRCLE",8,"Details",10,5,20,7,40,3,
    0,"ENDBLK",0,"ENDSEC",
    0,"SECTION",2,"ENTITIES",0,"INSERT",2,"Outer",8,"Assembly",10,1000,20,2000,0,"ENDSEC",0,"EOF"].join("\n")+"\n";
  for (const bytes of [input]) {
    const result = importDxf(bytes);
    validateZamerProject(result.project);
    assert.equal(result.skipped, 0);
    const outer = result.project.entities[0];
    const parts = expandReusableBlock(outer);
    assert.equal(parts.length, 2);
    const line = parts.find(part => part.type === "line");
    assert.deepEqual([line.x1,line.y1,line.x2,line.y2], [1100,-2200,1100,-2220]);
    assert.equal(result.project.customLineLayers.find(layer => layer.id === line.layer)?.name, "Assembly");
    const circle = parts.find(part => part.type === "circle");
    assert.equal(circle.radius, 6);
    assert.equal(result.project.customLineLayers.find(layer => layer.id === circle.layer)?.name, "Details");
  }
});

test("recursive block references are bounded and report unsupported contents", () => {
  const text = [0,"SECTION",2,"BLOCKS",0,"BLOCK",2,"Loop",10,0,20,0,
    0,"LINE",10,0,20,0,11,10,21,0,0,"INSERT",2,"Loop",10,0,20,0,0,"ENDBLK",0,"ENDSEC",
    0,"SECTION",2,"ENTITIES",0,"INSERT",2,"Loop",10,0,20,0,0,"ENDSEC",0,"EOF"].join("\n")+"\n";
  const result = importDxf(text); assert.equal(result.skipped, 1); assert.equal(result.project.entities[0].parts.length, 1);
});
