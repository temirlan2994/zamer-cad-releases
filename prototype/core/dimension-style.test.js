import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDimensionStyle,
  dimensionStyleFor,
} from "./dimension-style.js";
import { linearDimensionArtwork } from "./dimension-artwork.js";
import { dimensionGeometry } from "./dimensions.js";
import { buildDxf } from "./dxf.js";
import { importDxf } from "./dxf-import.js";
import { dxfToDwg, dwgToDxf, saveSourceDwg } from "./dwg.js";
import { createCadSource } from "./cad-source.js";
import { DwgReader, Dimension } from "./vendor/acad-ts-3.9.0/index.js";
const dimension = {
  id: "d",
  type: "line",
  layer: "dimensions",
  x1: 0,
  y1: 0,
  x2: 2000,
  y2: 0,
  offset: 500,
  measurementType: "aligned",
};
const style = {
  textHeight: 250,
  arrowSize: 80,
  extensionGap: 20,
  extensionBeyond: 40,
  textGap: 150,
  arrowType: "tick",
  precision: 1,
  anglePrecision: 2,
};

test("styles validate physical sizes and selected overrides inherit the project style", () => {
  assert.deepEqual(
    normalizeDimensionStyle({
      textHeight: 0,
      arrowSize: NaN,
      precision: 2.5,
      extensionGap: 0,
      arrowType: "unknown",
    }),
    { extensionGap: 0 },
  );
  assert.deepEqual(
    dimensionStyleFor({ dimensionStyle: { textHeight: 120 } }, style),
    { ...style, textHeight: 120 },
  );
  const art = linearDimensionArtwork(dimensionGeometry(dimension), 1, style);
  assert.equal(art.textHeight, 250);
  assert.equal(art.arrowSize, 80);
  assert.equal(
    Math.hypot(
      art.witnessStart.x - art.start.x,
      art.witnessStart.y - art.start.y,
    ),
    20,
  );
  assert.equal(
    Math.hypot(
      art.extensionStart.x - art.lineStart.x,
      art.extensionStart.y - art.lineStart.y,
    ),
    40,
  );
});

test("native DXF and DWG retain each dimension style without flattening dimensions", async () => {
  const input = buildDxf([dimension], { dimensionStyle: style });
  for (const bytes of [input, await dwgToDxf(await dxfToDwg(input))]) {
    const entity = importDxf(bytes).project.entities.find(
      (entity) => entity.layer === "dimensions",
    );
    assert.ok(entity);
    assert.equal(entity.dimensionStyle.textHeight, 250);
    assert.equal(entity.dimensionStyle.arrowType, "tick");
    assert.equal(entity.dimensionStyle.precision, 1);
  }
});

test("changing the project style in an original DWG creates a new native style and preserves the old one", async () => {
  const bytes = await dxfToDwg(buildDxf([dimension]));
  const imported = importDxf(await dwgToDxf(bytes));
  const source = createCadSource(bytes, "style.dwg", imported);
  const original = DwgReader.readFromStream(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  );
  const old = [...original.entities].find(
    (entity) => entity instanceof Dimension,
  ).style;
  const oldName = old.name,
    oldHeight = old.textHeight;
  const output = await saveSourceDwg(source, {
    ...imported.project,
    dimensionStyle: style,
  });
  const result = DwgReader.readFromStream(
    output.buffer.slice(
      output.byteOffset,
      output.byteOffset + output.byteLength,
    ),
  );
  const actual = [...result.entities].find(
    (entity) => entity instanceof Dimension,
  );
  assert.equal(actual.style.textHeight, 250);
  assert.equal(actual.style.tickSize, 40);
  assert.equal(actual.style.decimalPlaces, 1);
  assert.equal(result.dimensionStyles.get(oldName).textHeight, oldHeight);
  assert.notEqual(actual.style.name, oldName);
});

test("adding a styled dimension does not reuse an unrelated same-named CAD style", async () => {
  const input = await dxfToDwg(
    buildDxf([{ ...dimension, dimensionStyle: { textHeight: 120 } }]),
  );
  const imported = importDxf(await dwgToDxf(input));
  const source = createCadSource(input, "style-collision.dwg", imported);
  imported.project.entities.push({
    ...dimension,
    id: "new",
    x1: 3000,
    x2: 5000,
    dimensionStyle: { textHeight: 500 },
  });
  const output = await saveSourceDwg(source, imported.project);
  const doc = DwgReader.readFromStream(
    output.buffer.slice(output.byteOffset, output.byteOffset + output.length),
  );
  assert.deepEqual(
    [...doc.entities]
      .filter((entity) => entity instanceof Dimension)
      .map((entity) => entity.style.textHeight)
      .sort((a, b) => a - b),
    [120, 500],
  );
});
