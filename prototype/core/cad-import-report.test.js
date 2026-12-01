import test from "node:test";
import assert from "node:assert/strict";
import { importDxf } from "./dxf-import.js";
import {
  createCadImportReport,
  normalizeCadImportReport,
} from "./cad-import-report.js";
import { inspectDwg, dxfToDwg } from "./dwg.js";
import { buildDxf } from "./dxf.js";
import { DwgReader, Ellipse, Line, XYZ } from "./vendor/acad-ts-3.9.0/index.js";
import { writeDwgDocument } from "./dwg-compat.js";

test("an import report separates unsupported model objects, paper space and editable CAD types", async () => {
  const bytes = await dxfToDwg(
    buildDxf([
      {
        id: "a",
        type: "line",
        layer: "measure",
        x1: 0,
        y1: 0,
        x2: 1000,
        y2: 0,
      },
    ]),
  );
  const doc = DwgReader.readFromStream(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  );
  const ellipse = new Ellipse();
  ellipse.center = new XYZ(300, 500, 0);
  ellipse.majorAxisEndPoint = new XYZ(200, 0, 0);
  doc.entities.add(ellipse);
  doc.paperSpace.entities.add(new Line(new XYZ(0, 0, 0), new XYZ(10, 10, 0)));
  const inspected = await inspectDwg(writeDwgDocument(doc));
  const imported = importDxf(inspected.bytes, "Объект");
  const report = createCadImportReport(
    imported,
    "dwg",
    "test.dwg",
    inspected.summary,
  );
  assert.deepEqual(report.editable, [{ type: "LINE", count: 1 }]);
  assert.deepEqual(report.unavailable, [{ type: "ELLIPSE", count: 1 }]);
  assert.deepEqual(report.layouts, [{ type: "LINE", count: 1 }]);
  assert.deepEqual(
    normalizeCadImportReport(JSON.parse(JSON.stringify(report))),
    report,
  );
});

test("unsupported-only drawings can show a report without pretending to display geometry", () => {
  const bytes =
    "0\nSECTION\n2\nENTITIES\n0\nPOINT\n10\n0\n20\n0\n0\nENDSEC\n0\nEOF\n";
  assert.throws(() => importDxf(bytes), /нет поддерживаемых/);
  const imported = importDxf(bytes, "Точки", { allowEmpty: true });
  const report = createCadImportReport(imported, "dxf", "points.dxf");
  assert.equal(imported.project.entities.length, 0);
  assert.deepEqual(report.unavailable, [{ type: "POINT", count: 1 }]);
  assert.deepEqual(report.editable, []);
});
