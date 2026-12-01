const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
module.exports = async function ({
  page,
  home,
  backup,
  download,
  penTap,
  artifacts,
}) {
  const previous = await backup("before-hatch-scenarios");
  await home();
  await page.evaluate(() => {
    const now = new Date().toISOString();
    const entities = [
      {
        id: "border",
        type: "rectangle",
        layer: "measure",
        x1: -1000,
        y1: -750,
        x2: 1000,
        y2: 750,
      },
      {
        id: "opening",
        type: "circle",
        layer: "measure",
        cx: 0,
        cy: 0,
        radius: 260,
      },
      {id:"room-area",type:"area",layer:"areas",points:[{x:-1000,y:-750},{x:1000,y:-750},{x:1000,y:750},{x:-1000,y:750}]},
      {
        id: "dimension",
        type: "line",
        layer: "dimensions",
        x1: -1000,
        y1: -750,
        x2: 1000,
        y2: -750,
        offset: -300,
      },
      {
        id: "styled",
        type: "line",
        layer: "line-layer-detail",
        x1: -1000,
        y1: 950,
        x2: 1000,
        y2: 950,
        lineWeight: 0.7,
      },
    ];
    const project = {
      version: 2,
      projectId: "layers-hatch",
      clientId: "offline",
      name: "Слои и штриховка",
      createdAt: now,
      savedAt: now,
      revision: 1,
      theme: "dark",
      view: { scale: 0.14, panX: 48, panY: 90 },
      snaps: ["end"],
      entities,
      customLineLayers: [
        { id: "line-layer-detail", name: "Детали", color: "#5b8a86" },
      ],
      layerStyles: { "line-layer-detail": { color: "auto" } },
      activeLineLayer: "measure",
      visibleLayers: ["measure", "dimensions", "line-layer-detail", "areas"],
    };
    localStorage.setItem(
      "zamer.apk.project.v1.layers-hatch",
      JSON.stringify(project),
    );
    const index = JSON.parse(
      localStorage.getItem("zamer.apk.projects.v1") || "[]",
    );
    index.push({
      id: project.projectId,
      name: project.name,
      updatedAt: now,
      entityCount: entities.length,
      revision: 1,
    });
    localStorage.setItem("zamer.apk.projects.v1", JSON.stringify(index));
  });
  await page.reload({ waitUntil: "networkidle" });
  const card = page.locator('.project-card[data-project-id="layers-hatch"]');
  await card.locator(".project-preview-image").waitFor();
  const originalPreview = await card
    .locator(".project-preview-image")
    .getAttribute("src");
  assert.ok(originalPreview.startsWith("data:image/png;"));
  await card.locator(".project-card-open").click();
  await page.locator("#cadCanvas").waitFor();
  assert.ok(
    await page.locator("#spenIndicator").isHidden(),
    "no stylus control before extraction or detection",
  );
  const opened = await backup("hatch-opened");
  const canvasBox = await page.locator("#cadCanvas").boundingBox();
  const world = (x, y) => ({
    x: canvasBox.x + opened.view.panX + x * opened.view.scale,
    y: canvasBox.y + opened.view.panY + y * opened.view.scale,
  });
  for (const theme of ["dark", "light"]) {
    if ((await page.locator(".app-shell").getAttribute("data-theme")) !== theme)
      await page.locator("#themeButton").click();
    const grid = await page.evaluate(
      (x) => {
        const c = document.getElementById("cadCanvas").getContext("2d");
        const a = [...c.getImageData(x, 20, 1, 1).data],
          b = [...c.getImageData(x + 5, 20, 1, 1).data];
        return a.some((n, i) => i < 3 && Math.abs(n - b[i]) > 2);
      },
      opened.view.panX + 200 * opened.view.scale,
    );
    assert.ok(grid, "grid line must be visible in " + theme);
  }
  await page.locator("#layersButton").click();
  const row = page.locator('.layer-item[data-layer="line-layer-detail"]');
  await row.locator('[data-layer-property="weight"]').click();
  await page.locator('#layerActionsDialog [data-style-weight="0.5"]').click();
  assert.ok(await page.locator('#layerActionsDialog').isHidden());
  assert.equal(await row.locator('.line-style-sample').getAttribute('data-weight'), '0.5');
  await row.locator('[data-layer-property="color"]').click();
  await page.locator('#layerActionsDialog [data-style-color="#ba6f68"]').click();
  assert.equal(await row.locator('.line-style-sample').getAttribute('data-color'), '#ba6f68');
  await page.screenshot({ path: path.join(artifacts, "layer-cards-light.png") });
  await row.locator('[data-layer-property="color"]').click();
  await page.locator('#layerActionsDialog [data-style-color="auto"]').click();
  await row.locator('[data-layer-property="type"]').click();
  await page.locator('#layerActionsDialog [data-style-type="dashed"]').click();
  assert.equal(await row.locator('.line-style-sample').getAttribute('data-type'), 'dashed');
  await page.locator("#closeLayersButton").click();
  const styled = await backup("layers-auto");
  assert.deepEqual(styled.layerStyles["line-layer-detail"], {
    color: "auto",
    lineWeight: 0.5,
    lineType: "dashed",
  });
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("zamer-spen-state", {
        detail: { supported: true, detected: true, active: true },
      }),
    ),
  );
  assert.ok(await page.locator("#spenIndicator").isVisible());
  await page.locator("#figureToolButton").click();
  await page.locator('[data-draw-tool="hatch"]').click();
  await penTap(world(-750, -400));
  let drawing = await backup("hatch-created");
  let hatch = drawing.entities.find((e) => e.type === "hatch");
  assert.ok(hatch);
  assert.equal(hatch.contours.length, 2);
  assert.equal(hatch.associative, true);
  await page.locator("#hatchSettingsButton").click();
  await page.locator('#hatchPatterns [data-pattern="CROSS"]').click();
  await page.locator('#hatchSettingsDialog input[name="spacing"]').fill("80");
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const box = await page.locator("#hatchSettingsDialog").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1);
    await page.screenshot({
      path: path.join(artifacts, `hatch-settings-${width}.png`),
    });
  }
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("zamer-ime-insets", {
        detail: { visible: true, availableHeight: 480 },
      }),
    ),
  );
  await page.waitForFunction(() => {
    const field = document
      .querySelector('#hatchSettingsDialog input[name="spacing"]')
      .getBoundingClientRect();
    return field.y >= 0 && field.bottom <= 480;
  });
  await page.screenshot({ path: path.join(artifacts, "hatch-keyboard.png") });
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("zamer-ime-insets", {
        detail: { visible: false, availableHeight: innerHeight },
      }),
    ),
  );
  await page.locator('#hatchSettingsDialog [type="submit"]').click();
  await page.locator("#escapeSelectButton").click();
  await penTap(world(-750, -400));
  await page.locator("#hatchSettingsButton").click();
  await page.locator('#hatchPatterns [data-pattern="SOLID"]').click();
  await page.locator('#hatchSettingsDialog [type="submit"]').click();
  drawing = await backup("hatch-edited");
  hatch = drawing.entities.find((e) => e.type === "hatch");
  assert.equal(hatch.pattern, "SOLID");
  await page.locator("#undoButton").click();
  drawing = await backup("hatch-edit-undo");
  assert.equal(
    drawing.entities.find((e) => e.type === "hatch").pattern,
    "ANSI31",
  );
  await page.locator("#redoButton").click();
  await page.locator("#quickMirrorTool").click();
  await page.locator('[data-mirror-axis="vertical"]').click();
  await page.locator("#lineEditApply").click();
  const mirrored = await backup("hatch-mirrored");
  assert.equal(mirrored.entities.filter(e=>e.type === "hatch").length,2);
  assert.equal(mirrored.entities.filter(e=>e.type === "hatch").at(-1).associative,false);
  await page.locator("#undoButton").click();
  await page.locator("#escapeSelectButton").click();
  await page.locator("#figureToolButton").click();
  await page.locator('[data-draw-tool="hatch"]').click();
  await page.locator("#hatchBoundaryMode").click();
  await penTap(world(-1000, 0));
  await page.locator("#hatchApplyBoundary").click();
  drawing = await backup("hatch-boundary");
  assert.equal(drawing.entities.filter((e) => e.type === "hatch").length, 2);
  await page.locator("#undoButton").click();
  await page.locator("#escapeSelectButton").click();
  const dxf = (await download("dxf", "hatch-native.dxf")).toString();
  assert.ok(dxf.includes("\nHATCH\n"));
  assert.ok(dxf.includes("\nSOLID\n"));
  await page.locator("#exportButton").click();
  await page.locator('[data-export="pdf"]').click();
  await page.locator("#exportScaleOpener").click();
  await page.locator('#exportScalePicker [data-scale="fit"]').click();
  const pendingPdf = page.waitForEvent("download");
  await page.locator("#confirmPdfExport").click();
  const pdfFile = await pendingPdf;
  const filename = path.join(artifacts, "hatch-vector.pdf");
  await pdfFile.saveAs(filename);
  const pdf = (await fs.readFile(filename)).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-"));
  assert.ok(!pdf.includes("/Subtype /Image"), "hatch must stay vector in PDF");
  assert.ok(
    pdf.includes("W*"),
    "hatch PDF retains even-odd clipping for holes",
  );
  await page.locator("#closeExportButton").click();
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("zamer-spen-state", {
        detail: { supported: true, detected: true, active: false },
      }),
    ),
  );
  assert.ok(
    await page.locator("#spenIndicator").isHidden(),
    "docking hides the stylus control",
  );
  await page.evaluate(() => {
    const prototype=CanvasRenderingContext2D.prototype,fill=prototype.fill,text=prototype.fillText;
    window.hatchPaintOrder=[];
    window.restoreHatchPaint = () => {prototype.fill=fill;prototype.fillText=text;};
    prototype.fill=function(...args){if(args[0]==="evenodd")window.hatchPaintOrder.push("hatch");return fill.apply(this,args);};
    prototype.fillText=function(...args){if(String(args[0]).includes("м²"))window.hatchPaintOrder.push("area");return text.apply(this,args);};
  });
  await page.locator("#themeButton").click();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const paintOrder=await page.evaluate(()=>{window.restoreHatchPaint();return window.hatchPaintOrder;});
  assert.ok(paintOrder.indexOf("hatch")>=0 && paintOrder.indexOf("area")>paintOrder.indexOf("hatch"),"solid hatch must stay below area labels");
  await page.screenshot({
    path: path.join(artifacts, "hatch-drawing-dark.png"),
  });
  await page.evaluate(() => window.zamerDebug.saveNow());
  await home();
  await page.waitForFunction((previous) => {
    const image = document.querySelector(
      '.project-card[data-project-id="layers-hatch"] .project-preview-image',
    );
    return image && image.src !== previous;
  }, originalPreview);
  assert.ok(
    (await card.locator(".project-preview-image").getAttribute("src")) !==
      originalPreview,
    "preview uses the current renderer and updated hatch",
  );
  await page
    .locator(
      `.project-card[data-project-id="${previous.projectId}"] .project-card-open`,
    )
    .click();
};
