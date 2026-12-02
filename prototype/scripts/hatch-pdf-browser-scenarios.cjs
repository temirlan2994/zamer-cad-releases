const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
module.exports = async ({ page, home, backup, penTap, artifacts }) => {
  const previous = await backup("before-hatch-pdf");
  await home();
  await page.evaluate(() => {
    const now = new Date().toISOString(),
      line = (id, x1, y1, x2, y2) => ({
        id,
        type: "line",
        layer: "measure",
        x1,
        y1,
        x2,
        y2,
      });
    const capsule = [
      line("top", -400, -600, 800, -600),
      line("right", 800, -600, 800, 600),
      line("bottom", -400, 600, 800, 600),
      {
        id: "cap",
        type: "arc",
        layer: "measure",
        start: { x: -400, y: 600 },
        through: { x: -1000, y: 0 },
        end: { x: -400, y: -600 },
      },
      line("cut1", -400, 600, 300, 100),
      line("cut2", 300, 100, 800, 600),
      {
        id: "old-area",
        type: "area",
        layer: "areas",
        points: [
          { x: -1300, y: -600 },
          { x: 1000, y: -600 },
          { x: 1000, y: 800 },
          { x: -1300, y: 800 },
        ],
      },
    ];
    const definitions = [
      [
        "trim-hatch",
        "Обрезка и штриховка",
        [
          {
            id: "rim",
            type: "circle",
            layer: "measure",
            cx: 0,
            cy: 0,
            radius: 700,
          },
          line("edge", 300, -1000, 300, 1000),
        ],
      ],
      ["capsule-pdf", "Предпросмотр PDF", capsule],
      [
        "template-target",
        "Другой чертёж",
        [line("test", -700, -400, 700, 400)],
      ],
    ];
    const index = JSON.parse(
      localStorage.getItem("zamer.apk.projects.v1") || "[]",
    );
    for (const [id, name, entities] of definitions) {
      const project = {
        version: 2,
        projectId: id,
        clientId: "offline",
        name,
        createdAt: now,
        savedAt: now,
        revision: 1,
        theme: "light",
        view: { scale: 0.13, panX: 0, panY: 0 },
        snaps: ["end"],
        tapZoomEnabled: false,
        entities,
        visibleLayers: ["measure", "areas", "dimensions", "text"],
        annotationLayers: 1,
      };
      localStorage.setItem(
        "zamer.apk.project.v1." + id,
        JSON.stringify(project),
      );
      index.push({
        id,
        name,
        updatedAt: now,
        revision: 1,
        entityCount: entities.length,
      });
    }
    localStorage.setItem("zamer.apk.projects.v1", JSON.stringify(index));
    localStorage.setItem(
      "zamer.spen.settings.v1",
      JSON.stringify({ mode: "auto" }),
    );
  });
  await page.reload({ waitUntil: "networkidle" });
  const open = (id) =>
    page
      .locator(`.project-card[data-project-id="${id}"] .project-card-open`)
      .click();
  const dock = () =>
    page.evaluate(() =>
      window.dispatchEvent(
        new CustomEvent("zamer-spen-state", {
          detail: { supported: true, detected: true, active: false },
        }),
      ),
    );
  const touch = async (type, p, id = 15) =>
    page
      .locator("#cadCanvas")
      .dispatchEvent(type, {
        pointerId: id,
        pointerType: "touch",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        isPrimary: true,
        clientX: p.x,
        clientY: p.y,
        width: 4,
        height: 4,
      });
  const fingerTap = async (p) => {
    await touch("pointerdown", p);
    await touch("pointerup", p);
  };
  await open("trim-hatch");
  let drawing = await backup("trim-hatch-open"),
    box = await page.locator("#cadCanvas").boundingBox();
  let world = (x, y) => ({
    x: box.x + drawing.view.panX + x * drawing.view.scale,
    y: box.y + drawing.view.panY + y * drawing.view.scale,
  });
  await page.locator("#quickTrimTool").click();
  await penTap(world(700, 0));
  await page.locator("#escapeSelectButton").click();
  drawing = await backup("trim-before-hatch");
  assert.equal(drawing.entities.find((e) => e.id === "rim").type, "arc");
  await dock();
  await page.locator("#figureToolButton").click();
  await page.locator("[data-draw-tool=hatch]").click();
  await fingerTap({ x: box.x + box.width - 24, y: box.y + box.height - 100 });
  drawing = await backup("trim-new-hatch");
  let hatch = drawing.entities.find((e) => e.type === "hatch");
  assert.ok(
    hatch,
    "hatch must pick the central crosshair, even when the finger taps outside",
  );
  assert.ok(Math.min(...hatch.contours[0].map((p) => p.x)) < -690);
  assert.ok(Math.max(...hatch.contours[0].map((p) => p.x)) < 301);
  await page.locator("#escapeSelectButton").click();
  await home();
  await open("capsule-pdf");
  drawing = await backup("capsule-open");
  box = await page.locator("#cadCanvas").boundingBox();
  world = (x, y) => ({
    x: box.x + drawing.view.panX + x * drawing.view.scale,
    y: box.y + drawing.view.panY + y * drawing.view.scale,
  });
  await dock();
  await page.locator("#figureToolButton").click();
  await page.locator("[data-draw-tool=hatch]").click();
  await fingerTap({ x: box.x + box.width - 24, y: box.y + box.height - 100 });
  drawing = await backup("capsule-hatched");
  hatch = drawing.entities.find((e) => e.type === "hatch");
  assert.ok(hatch);
  assert.ok(
    !hatch.boundaryIds.includes("old-area"),
    "an old measurement contour must not replace the trimmed boundary",
  );
  assert.ok(Math.min(...hatch.contours[0].map((p) => p.x)) < -990);
  await page.locator("#escapeSelectButton").click();
  const beforePdf = await backup("pdf-camera-before");
  const ready = () =>
    page.waitForFunction(
      () =>
        document.getElementById("pdfPreviewCanvas").dataset.ready === "true",
    );
  await page.locator("#exportButton").click();
  await page.locator("[data-export=pdf]").click();
  await ready();
  assert.equal(
    await page.locator("[data-pdf-control=stamp]").getAttribute("aria-pressed"),
    "false",
  );
  assert.equal(
    await page.locator("[data-pdf-control=frame]").getAttribute("aria-pressed"),
    "false",
  );
  let preview = await page.locator("#pdfPreviewArea").boundingBox();
  assert.ok(preview.height > 400, "preview should own most of a phone screen");
  await page.screenshot({
    path: path.join(artifacts, "pdf-composer-clean-light.png"),
  });
  const native = await fs.readFile(
    path.resolve(
      __dirname,
      "../../android-offline/app/src/main/java/com/zamercad/offline/MainActivity.java",
    ),
    "utf8",
  );
  const declaration = native.match(/HANDLE_BACK_SCRIPT =([\s\S]*?);\n/)[1],
    backScript = [...declaration.matchAll(/"(?:[^"\\]|\\.)*"/g)]
      .map((match) => JSON.parse(match[0]))
      .join("");
  await page.locator("[data-pdf-control=window]").click();
  await page.locator("#pdfWindowControls").waitFor();
  assert.equal(await page.evaluate((script) => eval(script), backScript), true);
  await ready();
  assert.ok(await page.locator("#projectHome").isHidden());
  await page.locator("[data-pdf-control=window]").click();
  await page.locator("#pdfWindowControls").waitFor();
  const a = world(-650, -450),
    b = world(650, 450);
  await touch("pointerdown", a, 17);
  await touch("pointermove", b, 17);
  await touch("pointerup", b, 17);
  await ready();
  assert.equal(
    await page.locator("#pdfPreviewCanvas").getAttribute("data-extent"),
    "window",
  );
  await page.locator("[data-pdf-control=paper]").click();
  await page.locator("#pdfPaperDialog [data-value=A3]").click();
  await ready();
  const beforeOrientation = Number(await page.locator("#pdfPreviewCanvas").getAttribute("data-page-width"));
  const initialOrientation = await page.locator("[data-pdf-control=orientation] small").textContent();
  await page.locator("[data-pdf-control=orientation]").click();
  assert.ok(await page.locator("#pdfPaperDialog").isHidden());
  await ready();
  assert.notEqual(Number(await page.locator("#pdfPreviewCanvas").getAttribute("data-page-width")), beforeOrientation);
  await page.locator("[data-pdf-control=orientation]").click();
  await ready();
  assert.equal(await page.locator("[data-pdf-control=orientation] small").textContent(), initialOrientation);
  if (initialOrientation !== "Альбом.") { await page.locator("[data-pdf-control=orientation]").click(); await ready(); }
  await page.locator("[data-pdf-control=stamp]").click();
  assert.equal(await page.locator("[data-pdf-control=frame]").getAttribute("aria-pressed"), "true");
  await page.locator("[data-pdf-control=frame]").click();
  for (const control of ["frame", "stamp"])
    assert.equal(await page.locator(`[data-pdf-control=${control}]`).getAttribute("aria-pressed"), "false");
  await page.locator("[data-pdf-control=editStamp]").click();
  await page.locator("#pdf-stampCompany").fill("Студия чертежей");
  await page.locator("#pdfDesigner").fill("Тестовый автор");
  await page.locator("#pdfDrawingNumber").fill("П-17");
  await page.locator("#pdf-stampTitle").fill("Выбранный участок");
  await page.locator("#pdf-stampDate").fill("02.12.2026");
  const inputVisible = async selector => {
    await page.locator(selector).focus();
    await page.waitForFunction(selector => {
      const input = document.querySelector(selector).getBoundingClientRect();
      const dialog = document.getElementById('pdfStampDialog');
      const header = dialog.querySelector('header').getBoundingClientRect();
      const body = dialog.querySelector('.pdf-control-body').getBoundingClientRect();
      return header.top >= 0 && input.top >= Math.max(header.bottom, body.top) && input.bottom <= Math.min(body.bottom, 480);
    }, selector);
  };
  const stampViewport = page.viewportSize();
  // Both an overlay keyboard and Android's already-resized WebView must work.
  for (const resized of [false, true]) {
    await page.locator('#pdf-stampDate').focus();
    if (resized) await page.setViewportSize({ width: stampViewport.width, height: 480 });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('zamer-ime-insets', { detail: { visible: true, availableHeight: 480 } })));
    for (const selector of ['#pdf-stampDate', '#pdf-stampClient', '#pdf-stampFloor', '#pdf-stampProject']) await inputVisible(selector);
    await page.locator('#pdf-stampClient').fill('Заказчик Иванов');
    await inputVisible('#pdf-stampClient');
    await page.screenshot({ path: path.join(artifacts, `pdf-stamp-keyboard-${resized ? 'resized' : 'overlay'}.png`) });
  }
  await page.locator('#pdfStampDialog [type=submit]').click();
  await page.setViewportSize(stampViewport);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('zamer-ime-insets', { detail: { visible: false, availableHeight: innerHeight } })));
  assert.equal(await page.locator('[data-pdf-control=frame]').getAttribute('aria-pressed'), 'true');
  await ready();
  await page.locator("[data-preview-zoom=in]").click();
  await ready();
  assert.ok(
    Number(await page.locator("#pdfPreviewCanvas").getAttribute("data-zoom")) >
      1,
  );
  await page.screenshot({
    path: path.join(artifacts, "pdf-composer-zoom.png"),
  });
  await page.locator("[data-preview-zoom=fit]").click();
  await ready();
  assert.equal(
    await page.locator("#pdfPreviewCanvas").getAttribute("data-paper"),
    "A3",
  );
  assert.ok(
    Number(
      await page.locator("#pdfPreviewCanvas").getAttribute("data-page-width"),
    ) >
      Number(
        await page
          .locator("#pdfPreviewCanvas")
          .getAttribute("data-page-height"),
      ),
  );
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await ready();
    await page.screenshot({
      path: path.join(artifacts, `pdf-composer-window-${width}.png`),
    });
    const controls = await page.locator("#toolkitPdfSettings").boundingBox();
    assert.ok(controls.x >= 0 && controls.x + controls.width <= width);
  }
  await page.locator("[data-pdf-control=templates]").click();
  await page.locator(".pdf-template-save input").fill("Студия A3");
  await page.locator(".pdf-template-save [type=submit]").click();
  assert.ok(
    await page.locator(".pdf-template-list [data-template-id]").isVisible(),
  );
  await page.locator("#pdfTemplatesDialog header button").click();
  const pending = page.waitForEvent("download");
  await page.locator("#confirmPdfExport").click();
  const file = await pending;
  const destination = path.join(artifacts, "window-with-stamp.pdf");
  await file.saveAs(destination);
  const pdf = (await fs.readFile(destination)).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-"));
  assert.ok(!pdf.includes("/Subtype /Image"));
  assert.ok(pdf.includes("W"));
  await page.locator("#closeExportButton").click();
  const saved = await backup("pdf-window-settings");
  assert.equal(saved.plotSettings.area, "window");
  assert.ok(Math.abs(saved.plotSettings.window.minX + 650) < 1e-6);
  assert.equal(saved.plotSettings.stampCompany, "Студия чертежей");
  assert.deepEqual(saved.entities, beforePdf.entities);
  assert.deepEqual(
    saved.view,
    beforePdf.view,
    "preview must never take over the editor camera",
  );
  await home();
  await page.reload({ waitUntil: "networkidle" });
  await open("template-target");
  await page.locator("#exportButton").click();
  await page.locator("[data-export=pdf]").click();
  await ready();
  await page.locator("[data-pdf-control=templates]").click();
  await page
    .locator(".pdf-template-list [data-template-id]")
    .filter({ hasText: "Студия A3" })
    .click();
  await ready();
  await page.locator("#closeExportButton").click();
  const reused = await backup("pdf-reused-template");
  assert.equal(reused.plotSettings.paper, "A3");
  assert.equal(reused.plotSettings.stampCompany, "Студия чертежей");
  assert.equal(reused.plotSettings.designer, "Тестовый автор");
  assert.equal(reused.plotSettings.area, "all");
  assert.equal(reused.plotSettings.window, null);
  await page.locator("#themeButton").click();
  await page.locator("#exportButton").click();
  await page.locator("[data-export=pdf]").click();
  await ready();
  await page.screenshot({
    path: path.join(artifacts, "pdf-composer-dark.png"),
  });
  await page.locator("#closeExportButton").click();
  await home();
  await page
    .locator(
      `.project-card[data-project-id="${previous.projectId}"] .project-card-open`,
    )
    .click();
};
