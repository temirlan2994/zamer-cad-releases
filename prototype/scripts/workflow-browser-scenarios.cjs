const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs/promises");
module.exports = async function workflows({
  page,
  home,
  backup,
  download,
  penTap,
  artifacts,
}) {
  const core = path.resolve(__dirname, "../core");
  const { buildDxf } = await import(pathToFileURL(path.join(core, "dxf.js")).href);
  const { dxfToDwg } = await import(pathToFileURL(path.join(core, "dwg.js")).href);
  const cad = await import(pathToFileURL(path.join(core, "vendor/acad-ts-3.9.0/index.js")).href);
  const { writeDwgDocument } = await import(pathToFileURL(path.join(core, "dwg-compat.js")).href);
  const { dimensionGeometry } = await import(pathToFileURL(path.join(core, "dimensions.js")).href);
  const entities = [
    { id: "a", type: "line", layer: "measure", x1: 0, y1: 0, x2: 2000, y2: 0 },
    {
      id: "d",
      type: "line",
      layer: "dimensions",
      x1: 0,
      y1: 0,
      x2: 2000,
      y2: 0,
      offset: 500,
      measurementType: "aligned",
    },
    {
      id: "t",
      type: "text",
      layer: "text",
      x: 1000,
      y: 1300,
      height: 180,
      text: "Кухня\nПлощадь 12 м²",
      textWidth: 1800,
    },
    {
      id: "c",
      type: "circle",
      layer: "measure",
      cx: 3200,
      cy: 700,
      radius: 400,
    },
    {
      id: "arc",
      type: "arc",
      layer: "measure",
      start: { x: 0, y: 1800 },
      through: { x: 500, y: 2300 },
      end: { x: 1000, y: 1800 },
    },
    {
      id: "leader",
      type: "line",
      layer: "text",
      dimensionKind: "leader",
      x1: 3000,
      y1: 500,
      x2: 4400,
      y2: 1600,
      text: "Выноска",
      textHeight: 140,
      leaderLine: "bent",
      leaderFrame: true,
      leaderElbow: { x: 3600, y: 1600 },
    },
  ];
  const original = await dxfToDwg(
    buildDxf(entities, { nativeAnnotations: true }),
  );
  const doc = cad.DwgReader.readFromStream(
    original.buffer.slice(
      original.byteOffset,
      original.byteOffset + original.length,
    ),
  );
  const ellipse = new cad.Ellipse();
  ellipse.center = new cad.XYZ(4500, 300, 0);
  ellipse.majorAxisEndPoint = new cad.XYZ(250, 0, 0);
  doc.entities.add(ellipse);
  doc.paperSpace.entities.add(
    new cad.Line(new cad.XYZ(0, 0, 0), new cad.XYZ(100, 100, 0)),
  );
  const bytes = writeDwgDocument(doc);
  await home();
  await page.locator("#projectImportInput").setInputFiles({
    name: "report.dwg",
    mimeType: "application/acad",
    buffer: Buffer.from(bytes),
  });
  const report = page.locator("#cadImportReportDialog");
  await report.waitFor({ state: "visible" });
  assert.match(
    await report.locator('[data-report-kind="unavailable"]').textContent(),
    /ELLIPSE/,
  );
  assert.match(
    await report.locator('[data-report-kind="layouts"]').textContent(),
    /LINE/,
  );
  assert.match(
    await report.locator('[data-report-kind="editable"]').textContent(),
    /DIMENSION/,
  );
  await report.locator('[name="name"]').fill("Рабочие инструменты UI");
  await page.screenshot({ path: path.join(artifacts, "cad-report.png") });
  await report.locator('[type="submit"]').click();
  await page.locator("#exportButton").waitFor({ state: "visible" });
  let project = await backup("cad-report");
  assert.ok(project.cadSource);
  assert.equal(project.cadImportReport.unavailable[0].type, "ELLIPSE");
  const showStyle = async () => {
    await page.locator("#projectSettingsButton").click();
    await page.locator("#dimensionStyleButton").click();
    await page.locator("#dimensionStyleDialog").waitFor({ state: "visible" });
  };
  const showHistory = async () => {
    await page.locator("#projectSettingsButton").click();
    await page.locator("#actionHistoryButton").click();
    await page.locator("#actionHistoryDialog").waitFor({ state: "visible" });
  };
  await showStyle();
  const form = page.locator("#dimensionStyleForm");
  await form.locator('[name="scope"][value="all"]').check();
  for (const [key, value] of Object.entries({
    textHeight: 250,
    arrowSize: 80,
    extensionGap: 20,
    extensionBeyond: 40,
    textGap: 150,
    precision: 1,
  }))
    await form.locator(`[name="${key}"]`).fill(String(value));
  await form.locator('[name="arrowType"][value="tick"]').check();
  await page.screenshot({ path: path.join(artifacts, "dimension-style.png") });
  await form.locator('[type="submit"]').click();
  project = await backup("styled");
  assert.equal(project.dimensionStyle.textHeight, 250);
  const styled = await download("dwg", "styled-original.dwg");
  const reopened = cad.DwgReader.readFromStream(
    styled.buffer.slice(styled.byteOffset, styled.byteOffset + styled.length),
  );
  const nativeDimension = [...reopened.entities].find(
    (entity) => entity instanceof cad.Dimension,
  );
  assert.equal(nativeDimension.style.textHeight, 250);
  assert.equal(nativeDimension.style.tickSize, 40);
  assert.equal(
    [...reopened.entities].filter((entity) => entity.objectName === "ELLIPSE")
      .length,
    1,
  );
  assert.equal([...reopened.paperSpace.entities].length, 1);
  await showHistory();
  assert.match(
    await page.locator("#actionHistoryList").textContent(),
    /Общий стиль размеров/,
  );
  await page.locator('#actionHistoryList [data-depth="0"]').click();
  await page.locator("#actionHistoryDialog header button").click();
  project = await backup("style-undone");
  assert.deepEqual(project.dimensionStyle, {});
  await showHistory();
  await page.locator('#actionHistoryList [data-depth="1"]').click();
  await page.screenshot({ path: path.join(artifacts, "action-history.png") });
  await page.locator("#actionHistoryDialog header button").click();
  project = await backup("style-redone");
  assert.equal(project.dimensionStyle.textHeight, 250);
  // A branch after undo replaces the future, and selected styles remain independent.
  await page.locator("#undoButton").click();
  await showStyle();
  await form.locator('[name="textHeight"]').fill("180");
  await form.locator('[type="submit"]').click();
  await page.waitForFunction(
    () => document.getElementById("redoButton").disabled,
  );
  project = await backup("style-branch");
  assert.equal(project.dimensionStyle.textHeight, 180);
  const dimension = project.entities.find(
    (entity) =>
      entity.type === "line" &&
      entity.layer === "dimensions" &&
      !entity.dimensionKind,
  );
  const geometry = dimensionGeometry(dimension);
  const box = await page.locator("#cadCanvas").boundingBox();
  const point = {
    x:
      ((geometry.lineStart.x + geometry.lineEnd.x) / 2) * project.view.scale +
      project.view.panX,
    y:
      box.y +
      ((geometry.lineStart.y + geometry.lineEnd.y) / 2) * project.view.scale +
      project.view.panY,
  };
  await penTap(point);
  await showStyle();
  assert.equal(
    await form.locator('[name="scope"][value="selected"]').isChecked(),
    true,
  );
  await form.locator('[name="textHeight"]').fill("120");
  await form.locator('[type="submit"]').click();
  project = await backup("selected-style");
  assert.equal(project.dimensionStyle.textHeight, 180);
  assert.equal(
    project.entities.find((entity) => entity.id === dimension.id).dimensionStyle
      .textHeight,
    120,
  );
  await page.locator("#undoButton").click();
  project = await backup("selected-style-undone");
  assert.equal(
    project.entities.find((entity) => entity.id === dimension.id)
      .dimensionStyle,
    undefined,
  );
  assert.equal(project.dimensionStyle.textHeight, 180);
  // Each command retains its compact controls in the canvas, with no bottom dock.
  for (const id of [
    "quickMoveTool",
    "quickCopyTool",
    "quickRotateTool",
    "quickScaleTool",
    "quickTrimTool",
    "quickExtendTool",
  ]) {
    await page.locator("#escapeSelectButton").click();
    await page.locator("#" + id).click();
    const controls = page.locator(["quickTrimTool", "quickExtendTool"].includes(id)
      ? "#lineEditOptions" : "#copyControls");
    await controls.waitFor({ state: "visible" });
    assert.equal(await page.locator("#commandDock").count(), 0);
    assert.equal(await controls.evaluate(node => node.parentElement.classList.contains("workspace")), true);
    await page.screenshot({ path: path.join(artifacts, id + ".png") });
    await page.locator("#escapeSelectButton").click();
  }
  await page.locator('.tool[data-tool="line"]').click();
  await page.locator("#lineLengthEntryToggle").waitFor({ state: "visible" });
  const metricsBox = await page.locator("#cornerMetrics").boundingBox(),
    canvasBox = await page.locator("#cadCanvas").boundingBox();
  assert.ok(metricsBox.x >= 0 && metricsBox.x + metricsBox.width <= 390);
  assert.ok(metricsBox.y >= canvasBox.y && metricsBox.y + metricsBox.height < canvasBox.y + 150);
  await page.locator("#escapeSelectButton").click();
  // The original confirmation commits the exact length above the native keyboard.
  const oldIds = new Set(project.entities.map((entity) => entity.id));
  await page.locator('.tool[data-tool="line"]').click();
  const entry = page.locator("#lineLengthEntryToggle");
  if ((await entry.getAttribute("aria-pressed")) !== "true")
    await entry.click();
  const first = { x: 210, y: canvasBox.y + 170 },
    second = { x: 300, y: canvasBox.y + 170 };
  await penTap(first);
  await penTap(second);
  const lengthField = page.locator("#lengthInput");
  await lengthField.fill("400");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("zamer-ime-insets", {
    detail: { visible: true, availableHeight: 470 },
  })));
  for (const selector of ["#lengthInput", "#angleInput", "#keyboardConfirmButton"]) {
    const bounds = await page.locator(selector).boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 470, `${selector} above keyboard`);
  }
  assert.equal(await lengthField.evaluate(node => document.activeElement === node), true);
  await page.locator("#keyboardConfirmButton").click();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("zamer-ime-insets", {
    detail: { visible: false, availableHeight: innerHeight },
  })));
  await page.locator("#escapeSelectButton").click();
  project = await backup("typed-pen-length");
  const added = project.entities.filter((entity) => !oldIds.has(entity.id));
  assert.equal(added.length, 1);
  assert.ok(
    Math.abs(
      Math.hypot(added[0].x2 - added[0].x1, added[0].y2 - added[0].y1) - 400,
    ) < 1e-6,
  );
  await page.locator("#undoButton").click();
  // Export with real arc/text/leader artwork and verify that only photos could be raster.
  await page.locator("#exportButton").click();
  await page.locator('[data-export="pdf"]').click();
  await page.locator("#exportScaleOpener").click();
  await page.locator('#exportScalePicker [data-scale="fit"]').click();
  const pending = page.waitForEvent("download", { timeout: 30000 });
  await page.locator("#confirmPdfExport").click();
  const file = await pending;
  await file.saveAs(path.join(artifacts, "vector-artwork.pdf"));
  const pdf = await fs.readFile(path.join(artifacts, "vector-artwork.pdf"));
  const text = pdf.toString("latin1");
  assert.match(text, /\/Subtype \/Type0/);
  assert.match(text, /\/ToUnicode/);
  assert.doesNotMatch(text, /\/Subtype \/Image/);
  await page.locator("#closeExportButton").click();
  const photoPdf = await page.evaluate(async () => {
    const { buildPlotPdf } = await import("./core/pdf.js");
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 30;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 40, 30);
    const blob = await buildPlotPdf(
      { name: "Фото проверки" },
      [],
      {
        records: [
          { label: "Красный образец", photo: canvas.toDataURL("image/png") },
        ],
      },
      { scale: "fit", photos: true, layerLabel: "все слои" },
      () => {},
    );
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  const photoText = Buffer.from(photoPdf).toString("latin1");
  assert.equal([...photoText.matchAll(/\/Subtype \/Image/g)].length, 1);
  assert.match(photoText, /\/Subtype \/Type0/);
  await fs.writeFile(
    path.join(artifacts, "vector-photo.pdf"),
    Buffer.from(photoPdf),
  );
  await home();
  await page.reload();
  await page
    .locator(".project-card")
    .filter({ hasText: "Рабочие инструменты UI" })
    .locator(".project-card-open")
    .click();
  project = await backup("workflow-reloaded");
  assert.equal(project.dimensionStyle.textHeight, 180);
  assert.equal(project.cadImportReport.format, "dwg");
  await page.locator("#projectSettingsButton").click();
  await page.locator("#cadImportReportButton").click();
  await report.waitFor({ state: "visible" });
  await report.locator("header button").click();
};
