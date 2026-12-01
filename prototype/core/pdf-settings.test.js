import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {
  normalizePdfSettings,
  normalizePdfTemplates,
  pdfTemplateSettings,
} from "./pdf-settings.js";
import { buildPlotPdf, pdfPlotLayout } from "./pdf.js";
import { VectorPdf } from "./vector-pdf.js";
const regular = await fs.readFile(
    new URL("./fonts/DejaVuSans.ttf", import.meta.url),
  ),
  bold = await fs.readFile(
    new URL("./fonts/DejaVuSans-Bold.ttf", import.meta.url),
  );
const settings = normalizePdfSettings;
const line = (id, x1, y1, x2, y2) => ({
  id,
  type: "line",
  layer: "measure",
  x1,
  y1,
  x2,
  y2,
});
function recorder() {
  const vector = new VectorPdf(regular, bold),
    text = [],
    rects = [];
  const add = vector.addPage.bind(vector);
  vector.addPage = (page) => {
    const output = add(page),
      fill = output.ctx.fillText.bind(output.ctx),
      rect = output.ctx.rect.bind(output.ctx);
    output.ctx.fillText = (value, ...args) => {
      text.push(String(value));
      return fill(value, ...args);
    };
    output.ctx.rect = (...args) => {
      rects.push(args);
      return rect(...args);
    };
    return output;
  };
  return { vector, text, rects };
}
test("PDF defaults are a clean sheet; all A-series formats and a bounded window persist", () => {
  assert.equal(settings().stamp, false);
  assert.equal(settings().frame, false);
  assert.equal(settings().table, false);
  for (const paper of ["A5", "A4", "A3", "A2", "A1", "A0"])
    assert.equal(settings({ paper }).paper, paper);
  const value = settings({
    area: "window",
    window: { minX: 200, minY: 300, maxX: -100, maxY: -50 },
    stamp: true,
    stampCompany: "Студия",
  });
  assert.deepEqual(value.window, {
    minX: -100,
    minY: -50,
    maxX: 200,
    maxY: 300,
  });
  assert.deepEqual(settings(JSON.parse(JSON.stringify(value))), value);
  assert.equal(
    settings({ area: "window", window: { minX: 0, maxX: 0, minY: 0, maxY: 1 } })
      .window,
    null,
  );
  assert.equal(settings({ scale: "bad" }).scale, "fit");
});
test("templates carry paper and personal stamp data without another drawing window", () => {
  const source = settings({
    paper: "A1",
    orientation: "landscape",
    scale: "20",
    stamp: true,
    designer: "Иван",
    stampCompany: "Мастерская",
    area: "window",
    window: { minX: 0, minY: 0, maxX: 500, maxY: 400 },
  });
  const template = pdfTemplateSettings(source);
  assert.equal(template.designer, "Иван");
  assert.equal(template.paper, "A1");
  assert.ok(!Object.hasOwn(template, "window"));
  assert.ok(!Object.hasOwn(template, "area"));
  const stored = normalizePdfTemplates(
    JSON.parse(
      JSON.stringify([{ id: "one", name: "Мебель", settings: template }]),
    ),
  );
  assert.equal(stored[0].settings.stampCompany, "Мастерская");
  assert.ok(!Object.hasOwn(stored[0].settings, "window"));
});
test("PDF window culls unrelated geometry and clips crossing paths at the exact selected bounds", async () => {
  const { vector, rects } = recorder(),
    window = { minX: 100, minY: 200, maxX: 1100, maxY: 700 };
  let seen, view;
  const entities = [
    line("crossing", -200, 400, 2000, 400),
    line("outside", 5000, 6000, 7000, 6000),
  ];
  const options = {
    ...settings({
      area: "window",
      window,
      paper: "A3",
      orientation: "landscape",
      scale: "10",
    }),
    vectorDocument: vector,
  };
  const blob = await buildPlotPdf(
    { name: "Окно" },
    entities,
    { records: [] },
    options,
    (ctx, camera, visible) => {
      view = camera;
      seen = visible;
      ctx.beginPath();
      ctx.moveTo(
        camera.panX - 200 * camera.scale,
        camera.panY + 400 * camera.scale,
      );
      ctx.lineTo(
        camera.panX + 2000 * camera.scale,
        camera.panY + 400 * camera.scale,
      );
      ctx.stroke();
    },
  );
  assert.deepEqual(
    seen.map((e) => e.id),
    ["crossing"],
  );
  assert.ok(Math.abs((view.scale * 1000 * 25.4) / 72 - 100) < 1e-8);
  assert.ok(
    rects.some(
      ([x, y, w, h]) =>
        Math.abs(x - (window.minX * view.scale + view.panX)) < 1e-8 &&
        Math.abs(y - (window.minY * view.scale + view.panY)) < 1e-8 &&
        Math.abs(w - 1000 * view.scale) < 1e-8 &&
        Math.abs(h - 500 * view.scale) < 1e-8,
    ),
  );
  const text = Buffer.from(await blob.arrayBuffer()).toString("latin1");
  assert.ok(text.includes("W"));
  assert.ok(!text.includes("/Subtype /Image"));
});
test("stamp data prints only when enabled; no automatic title or table is added to a clean plot", async () => {
  const plain = recorder(),
    entities = [line("a", 0, 0, 100, 100)],
    details = {
      records: [
        { label: "Расчёт", detail: "Данные" },
        { label: "Ещё", detail: "Ещё данные" },
      ],
    };
  await buildPlotPdf(
    { name: "Не печатать автоматически" },
    entities,
    details,
    { scale: "fit", vectorDocument: plain.vector },
    () => {},
  );
  assert.equal(plain.vector.pages.length, 1);
  assert.deepEqual(plain.text, []);
  const printed = recorder();
  await buildPlotPdf(
    { name: "Служебное имя" },
    entities,
    details,
    {
      ...settings({
        stamp: true,
        stampProject: "Дом",
        stampTitle: "Обмер",
        stampCompany: "Студия",
        designer: "Иван",
        drawingNumber: "М-7",
        stampDate: "02.12.2026",
      }),
      vectorDocument: printed.vector,
    },
    () => {},
  );
  for (const value of ["Дом · Обмер", "Студия", "Иван", "М-7", "02.12.2026"])
    assert.ok(printed.text.includes(value), value);
  assert.ok(!printed.text.includes("Служебное имя"));
  const table = recorder();
  await buildPlotPdf(
    {},
    entities,
    details,
    { scale: "fit", table: true, vectorDocument: table.vector },
    () => {},
  );
  assert.ok(table.vector.pages.length > 1);
});
test("disabling the stamp returns its paper area to the plan without changing a requested ratio", () => {
  const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 3000 };
  const plain = pdfPlotLayout(bounds, "50", { orientation: "portrait" }),
    stamped = pdfPlotLayout(bounds, "50", {
      orientation: "portrait",
      stamp: true,
    });
  assert.ok(plain.area.height > stamped.area.height);
  assert.equal(plain.ratio, 50);
  assert.equal(stamped.ratio, 50);
});
