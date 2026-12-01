import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDimensionStyle,
  dimensionStyleFor,
  dimensionArtworkStyleFor,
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

test("automatic architectural ticks stay visual and explicit native styles take precedence", async () => {
  assert.deepEqual(dimensionStyleFor(dimension), {});
  assert.equal(dimensionArtworkStyleFor(dimension).arrowType, "tick");
  assert.equal(dimensionArtworkStyleFor(dimension, { arrowType: "arrow" }).arrowType, "arrow");
  assert.equal(dimensionArtworkStyleFor({ ...dimension, dimensionStyle: { arrowType: "none" } }).arrowType, "none");
  const radius = { ...dimension, id: "r", dimensionKind: "radius", x1: 4000, x2: 5200, circleRadius: 500 };
  const customRadius = { ...radius, id: "r-custom", x1: 7000, x2: 8200, dimensionStyle: { textHeight: 200 } };
  const bytes = await dxfToDwg(buildDxf([dimension, radius, customRadius]));
  const document = DwgReader.readFromStream(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const dimensions = [...document.entities].filter(entity => entity instanceof Dimension);
  assert.equal(dimensions.length, 3);
  assert.ok(dimensions[0].style.tickSize > 0);
  assert.equal(dimensions[1].style.tickSize, 0);
  assert.ok(dimensions[1].style.arrowSize > 0);
  assert.equal(dimensions[2].style.tickSize, 0);
  assert.equal(dimensions[2].style.textHeight, 200);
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

test("dimension styles entered in millimetres retain physical sizes in a metre-source DWG", async () => {
  const sourceDimension = {
    ...dimension,
    x2: 2,
    offset: 0.5,
    dimensionStyle: { textHeight: 0.2, arrowSize: 0.08, textGap: 0.15 },
  };
  const dxf = buildDxf([sourceDimension])
    .replace("$INSUNITS\n70\n4", "$INSUNITS\n70\n6")
    .replaceAll("144\n1\n", "144\n1000\n");
  const bytes = await dxfToDwg(dxf),
    imported = importDxf(await dwgToDxf(bytes)),
    source = createCadSource(bytes, "metre-style.dwg", imported);
  assert.equal(source.unitScale, 1000);
  imported.project.entities[0].dimensionStyle = {
    textHeight: 250,
    arrowSize: 8,
    extensionGap: 20,
    extensionBeyond: 40,
    textGap: 150,
    precision: 1,
  };
  const output = await saveSourceDwg(source, imported.project),
    doc = DwgReader.readFromStream(
      output.buffer.slice(output.byteOffset, output.byteOffset + output.length),
    );
  const entity = [...doc.entities].find(
    (entity) => entity instanceof Dimension,
  );
  assert.ok(Math.abs(entity.style.textHeight - 0.25) < 1e-9);
  assert.ok(Math.abs(entity.style.arrowSize - 0.008) < 1e-9);
  assert.ok(Math.abs(entity.style.extensionLineOffset - 0.02) < 1e-9);
  assert.equal(entity.style.linearScaleFactor, 1000);
  assert.ok(Math.abs(entity.textMiddlePoint.y + 0.35) < 1e-9);
});
