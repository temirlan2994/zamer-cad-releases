import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { TrueTypeFont, VectorPdf } from "./vector-pdf.js";
import { buildPlotPdf } from "./pdf.js";
const regular = await fs.readFile(
    new URL("./fonts/DejaVuSans.ttf", import.meta.url),
  ),
  bold = await fs.readFile(
    new URL("./fonts/DejaVuSans-Bold.ttf", import.meta.url),
  );

test("TrueType maps Cyrillic, dimensions and supplementary Unicode with real font widths", () => {
  const font = new TrueTypeFont(regular, "DejaVuSans");
  for (const char of ["Я", "Ж", "м", "²", "°", "∅", "A"])
    assert.ok(font.glyph(char.codePointAt(0)) > 0, char);
  assert.ok(font.measure("WWW", 12) > font.measure("iii", 12));
  assert.equal(font.encode("ЯЯ").length, 8);
  assert.equal(font.used.size, 1);
});

test("vector PDF embeds paths and Unicode text without a full-page image", async () => {
  const doc = new VectorPdf(regular, bold),
    { ctx } = doc.addPage({ width: 595.27559, height: 841.88976 });
  ctx.save();
  ctx.translate(50, 70);
  ctx.rotate(Math.PI / 6);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(200, 0);
  ctx.stroke();
  ctx.font = "bold 12px sans-serif";
  ctx.fillText("Размер 400 мм · 90°", 0, -10);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(200, 200, 50, 0, Math.PI * 2);
  ctx.stroke();
  const bytes = new Uint8Array(await (await doc.save()).arrayBuffer());
  const text = new TextDecoder("latin1").decode(bytes);
  assert.match(text, /\/Subtype \/Type0/);
  assert.match(text, /\/ToUnicode/);
  assert.doesNotMatch(text, /\/Subtype \/Image/);
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(
    new TextDecoder().decode(bytes.subarray(xref, xref + 4)),
    "xref",
  );
});

test("the production PDF pipeline exports vector sheets and keeps exact requested scale", async () => {
  const vector = new VectorPdf(regular, bold);
  let drawn = 0;
  const blob = await buildPlotPdf(
    {
      name: "План квартиры",
      measurementSettings: { unit: "mm" },
      savedAt: "2026-11-30",
    },
    [
      {
        id: "a",
        type: "line",
        layer: "measure",
        x1: 0,
        y1: 0,
        x2: 3000,
        y2: 1000,
      },
    ],
    { records: [] },
    {
      scale: "10",
      paper: "A4",
      tiled: true,
      layerLabel: "все слои",
      vectorDocument: vector,
    },
    (ctx, view) => {
      assert.ok(Math.abs(view.scale - 72 / 25.4 / 10) < 1e-9);
      drawn++;
      ctx.beginPath();
      ctx.moveTo(view.panX, view.panY);
      ctx.lineTo(view.panX + 3000 * view.scale, view.panY + 1000 * view.scale);
      ctx.stroke();
      ctx.font = "12px sans-serif";
      ctx.fillText("Кухня", 100, 100);
    },
  );
  assert.ok(drawn > 1);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.doesNotMatch(
    new TextDecoder("latin1").decode(bytes),
    /\/Subtype \/Image/,
  );
});

test("CAD arc-length symbols use a vector fallback font and unsupported characters are explicit", async () => {
  const mono = await fs.readFile(
    new URL("./fonts/DejaVuSansMono.ttf", import.meta.url),
  );
  const doc = new VectorPdf(regular, bold, mono);
  const { ctx } = doc.addPage({ width: 595, height: 842 });
  ctx.font = "12px sans-serif";
  ctx.fillText("⌒ 400 мм", 20, 30);
  const text = new TextDecoder("latin1").decode(
    await (await doc.save()).arrayBuffer(),
  );
  assert.match(text, /DejaVuSansMono/);
  assert.doesNotMatch(text, /\/Subtype \/Image/);
  assert.throws(() => ctx.fillText("中", 0, 0), /не поддерживает символ/);
});
