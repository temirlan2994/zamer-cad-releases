const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');

module.exports = async function ({ page, home, backup, penTap, artifacts }) {
  const previous = await backup('before-quick-lines');
  await home();
  await page.evaluate(() => {
    const now = new Date().toISOString();
    const project = { version: 2, projectId: 'quick-lines', clientId: 'offline', name: 'Быстрое оформление',
      createdAt: now, savedAt: now, revision: 1, theme: 'light',
      view: { scale: .1, panX: 90, panY: 120 }, snaps: ['end', 'mid', 'polar'],
      activeLineLayer: 'measure', customLineLayers: [{ id: 'line-layer-details', name: 'Детали', color: '#5b8a86' }],
      visibleLayers: ['measure', 'line-layer-details'], entities: [
        { id: 'one', type: 'line', layer: 'measure', x1: 0, y1: 500, x2: 2200, y2: 500 },
        { id: 'two', type: 'line', layer: 'measure', x1: 0, y1: 1500, x2: 2200, y2: 1500 },
      ] };
    const index = JSON.parse(localStorage.getItem('zamer.apk.projects.v1') || '[]').filter(row => row.id !== project.projectId);
    index.push({ id: project.projectId, name: project.name, updatedAt: now, revision: 1, entityCount: 2 });
    localStorage.setItem('zamer.apk.project.v1.' + project.projectId, JSON.stringify(project));
    localStorage.setItem('zamer.apk.projects.v1', JSON.stringify(index));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.project-card[data-project-id="quick-lines"] .project-card-open').click();
  await page.locator('#projectHome').waitFor({ state: 'hidden' });
  const activity = await fs.readFile(path.join(__dirname, '../../android-offline/app/src/main/java/com/zamercad/offline/MainActivity.java'), 'utf8');
  const declaration = activity.match(/HANDLE_BACK_SCRIPT =([\s\S]*?);\n/)[1];
  const backScript = [...declaration.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(match => JSON.parse(match[0])).join('');
  const openStyleMenu = async () => {
    if (!await page.locator("#lineStyleMenu").evaluate(node => node.open)) await page.locator("#lineStyleButton").click();
  };
  const choose = async (property, value) => {
    await openStyleMenu();
    await page.locator(`#line${property[0].toUpperCase() + property.slice(1)}Button`).click();
    const section = property === 'weight' ? 'weight' : property === 'type' ? 'type' : 'color';
    assert.equal(await page.locator('#quickLineDialog [data-style-section]').count(), 1);
    assert.equal(await page.locator('#quickLineDialog [data-style-section]').getAttribute('data-style-section'), section);
    await page.locator(`#quickLineDialog [data-style-${property}="${value}"]`).click();
    assert.ok(await page.locator('#quickLineDialog').isHidden(), 'one tap applies and closes');
  };
  // Every button stays visible at phone width, with a single compact property menu.
  for (const theme of ['light', 'dark']) {
    if (await page.locator('.app-shell').getAttribute('data-theme') !== theme) await page.locator('#themeButton').click();
    assert.equal(await page.locator('.app-shell').getAttribute('data-theme'), theme);
    for (const width of [320, 360, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      for (const selector of ['#undoButton', '#redoButton', '#layersButton', '#lineStyleButton', '#snapMore > summary']) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, `${selector} fits ${width}`);
        assert.ok(box.width >= 39 && box.height >= 39, `usable button target: ${selector} ${box.width}×${box.height}`);
      }
      assert.ok(await page.locator('.topbar-actions').evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      assert.equal(await page.locator('.topbar-actions > #allSnapsButton').count(), 0, 'master switch is inside the menu');
      assert.ok(await page.locator('#allSnapsButton').isHidden());
      if (width === 360) {
        await page.locator('#snapMore > summary').click();
        assert.equal(await page.locator('#allSnapsButton').getAttribute('role'), 'switch');
        assert.equal(await page.locator('#allSnapsButton').getAttribute('aria-checked'), 'true');
        assert.notEqual(await page.locator('.snap-status-dot').evaluate(node => getComputedStyle(node).boxShadow), 'none');
        await page.screenshot({ path: path.join(artifacts, `snap-menu-on-${theme}.png`) });
        await page.locator('#allSnapsButton').click();
        assert.equal(await page.locator('#snapMore').getAttribute('data-enabled'), 'false');
        assert.ok((await page.locator('#snapMore > summary').getAttribute('aria-label')).includes('выключены'));
        assert.equal(await page.locator('.snap-status-dot').evaluate(node => getComputedStyle(node).boxShadow), 'none');
        assert.ok(await page.locator('.snap[data-snap]').evaluateAll(nodes => nodes.every(node => node.disabled)));
        await page.screenshot({ path: path.join(artifacts, `snap-menu-off-${theme}.png`) });
        assert.equal(await page.evaluate(script => eval(script), backScript), true);
        assert.equal(await page.locator('#snapMore').evaluate(node => node.open), false);
        assert.ok(await page.locator('#projectHome').isHidden(), 'Back closes snaps without leaving the drawing');
        await page.locator('#snapMore > summary').click();
        assert.equal(await page.locator('#allSnapsButton').getAttribute('aria-checked'), 'false');
        await page.locator('#allSnapsButton').click();
        assert.equal(await page.locator('#snapMore').getAttribute('data-enabled'), 'true');
        for (const mode of ['end', 'mid', 'polar']) assert.equal(await page.locator(`[data-snap="${mode}"]`).getAttribute('aria-pressed'), 'true');
        await page.locator('#allSnapsButton').press('Escape');
        assert.equal(await page.locator('#snapMore').evaluate(node => node.open), false);
      }

      assert.ok(await page.locator('#lineWeightButton').isHidden());
      await openStyleMenu();
      assert.equal(await page.locator('.line-style-actions button').count(), 3);
      const sourceBox = await page.locator('#lineStyleButton').boundingBox();
      const menuBox = await page.locator('.line-style-actions').boundingBox();
      assert.ok(menuBox.x >= 0 && menuBox.x + menuBox.width <= width + 1);
      assert.ok(menuBox.y > sourceBox.y + sourceBox.height);
      const marker = await page.locator('.line-style-actions').evaluate(node => parseFloat(getComputedStyle(node, '::before').right));
      assert.ok(Math.abs(menuBox.x + menuBox.width - marker - 6 - (sourceBox.x + sourceBox.width / 2)) < 3, `menu pointer stays aligned at ${width}: source=${JSON.stringify(sourceBox)}, menu=${JSON.stringify(menuBox)}, marker=${marker}`);
      assert.notEqual(await page.locator('#lineStyleButton').evaluate(node => getComputedStyle(node).boxShadow), 'none');
      if (width === 360) await page.screenshot({ path: path.join(artifacts, `combined-line-menu-${theme}.png`) });
      await page.locator('#lineWeightButton').click();
      assert.equal(await page.locator('#lineStyleButton').getAttribute('data-property-open'), 'weight');
      const box = await page.locator('#quickLineDialog').boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width + 1 && box.height < 250);
      if (width === 360) await page.screenshot({ path: path.join(artifacts, `quick-line-weight-${theme}.png`) });
      await page.locator('#quickLineDialog header button').click();
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  let project = await backup('quick-lines-initial');
  const canvas = await page.locator('#cadCanvas').boundingBox();
  const world = (x, y) => ({ x: canvas.x + project.view.panX + x * project.view.scale, y: canvas.y + project.view.panY + y * project.view.scale });
  await page.locator('#escapeSelectButton').click();
  await penTap(world(1100, 500));
  await page.waitForFunction(() => document.getElementById('lineWeightButton').title.includes('Выбрано: 1'));
  await choose('weight', '0.7');
  project = await backup('quick-line-weight');
  assert.equal(project.entities.find(entity => entity.id === 'one').lineWeight, .7);
  assert.equal(project.entities.find(entity => entity.id === 'two').lineWeight, undefined);
  assert.equal(project.layerStyles?.measure, undefined, 'editing a line must not alter its layer');
  await page.locator('#undoButton').click();
  project = await backup('quick-line-undo');
  assert.equal(project.entities[0].lineWeight, undefined);
  await page.locator('#redoButton').click();
  await choose('type', 'dashed');
  await choose('color', '#4e79a7');
  await page.locator('#layersButton').click();
  assert.ok(await page.locator('#layersSheet').isVisible());
  await page.locator('[data-line-layer="line-layer-details"]').click();
  assert.ok(await page.locator('#layersSheet').isHidden());
  project = await backup('quick-line-properties');
  assert.deepEqual(project.entities[0], { id: 'one', type: 'line', layer: 'line-layer-details',
    x1: 0, y1: 500, x2: 2200, y2: 500, lineWeight: .7, lineType: 'dashed', color: '#4e79a7' });
  // Mixed selection shows no false current choice and updates only selected entities.
  await page.locator('#escapeSelectButton').click();
  await page.locator('#frameToolButton').click();
  await page.locator('[data-select-mode="multi"]').click();
  await penTap(world(1100, 500));
  await penTap(world(1100, 1500));
  await page.waitForFunction(() => document.getElementById('lineWeightButton').title.includes('Выбрано: 2'));
  await openStyleMenu();
  await page.locator('#lineWeightButton').click();
  assert.equal(await page.locator('#quickLineDialog [aria-pressed="true"]').count(), 0);
  await page.locator('#quickLineDialog [data-style-weight="0.35"]').click();
  project = await backup('quick-lines-multi');
  assert.ok(project.entities.every(entity => entity.lineWeight === .35));
  await page.locator('#undoButton').click();
  project = await backup('quick-lines-multi-undo');
  assert.equal(project.entities[0].lineWeight, .7);
  assert.equal(project.entities[1].lineWeight, undefined);
  // New-line defaults are independent of previously drawn lines and survive reload.
  await page.locator('#escapeSelectButton').click();
  const before = project.entities;
  await choose('weight', '0.5');
  await choose('type', 'dotted');
  await choose('color', '#ba6f68');
  project = await backup('quick-lines-defaults');
  assert.deepEqual(project.entities, before);
  assert.deepEqual(project.lineDefaults, { color: '#ba6f68', lineWeight: .5, lineType: 'dotted' });
  assert.equal(await page.locator('#currentLineSample').getAttribute('data-color'), '#ba6f68');
  assert.equal(await page.locator('#currentLineSample').getAttribute('data-weight'), '0.5');
  assert.equal(await page.locator('#currentLineSample').getAttribute('data-type'), 'dotted');
  await page.screenshot({ path: path.join(artifacts, 'combined-style-overrides.png') });
  await page.locator('.tool[data-tool="line"]').click();
  if (await page.locator('#lineLengthEntryToggle').getAttribute('aria-pressed') === 'true') await page.locator('#lineLengthEntryToggle').click();
  await penTap(world(300, 2400));
  await openStyleMenu();
  assert.equal(await page.evaluate(script => eval(script), backScript), true);
  assert.equal(await page.locator('#lineStyleMenu').evaluate(node => node.open), false);
  assert.equal(await page.evaluate(() => window.zamerDebug.drawing()), true);
  await page.locator('#layersButton').click();
  assert.equal(await page.evaluate(script => eval(script), backScript), true);
  assert.ok(await page.locator('#layersSheet').isHidden());
  assert.equal(await page.evaluate(() => window.zamerDebug.drawing()), true);
  await page.locator('#layersButton').click();
  await page.locator('[data-line-layer="line-layer-details"]').click();
  await openStyleMenu();
  await penTap(world(1700, 2400));
  await page.locator('#escapeSelectButton').click();
  project = await backup('quick-lines-new');
  const created = project.entities.find(entity => !['one', 'two'].includes(entity.id));
  assert.equal(created?.layer, 'line-layer-details', 'layer can change during drawing without losing its first point or line defaults');
  assert.ok(created && created.lineWeight === .5 && created.lineType === 'dotted' && created.color === '#ba6f68');
  await home();
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.project-card[data-project-id="quick-lines"] .project-card-open').click();
  const reloaded = await backup('quick-lines-reloaded');
  assert.deepEqual(reloaded.entities, project.entities);
  assert.deepEqual(reloaded.lineDefaults, project.lineDefaults);
  await page.locator('#escapeSelectButton').click();
  await page.locator('#layersButton').click();
  await page.locator('[data-line-layer="line-layer-details"]').click();
  await choose('color', 'auto');
  await choose('weight', 'auto');
  await choose('type', 'auto');
  const reset = await backup('quick-lines-reset');
  assert.equal(reset.lineDefaults, undefined);
  assert.deepEqual(reset.entities, reloaded.entities, 'reset defaults must not change existing artwork');
  assert.equal(await page.locator('#currentLineStyle').textContent(), 'По слою');
  assert.equal(await page.locator('#currentLineSample').getAttribute('data-color'), '#5b8a86');
  await page.locator('.tool[data-tool="line"]').click();
  await penTap(world(500, 2100));
  await penTap(world(1500, 2100));
  await page.locator('#escapeSelectButton').click();
  const byLayer = await backup('quick-lines-by-layer');
  const last = byLayer.entities.at(-1);
  assert.equal(byLayer.entities.length, reset.entities.length + 1);
  assert.equal(last.layer, 'line-layer-details');
  for (const key of ['color', 'lineWeight', 'lineType']) assert.equal(last[key], undefined);
  await home();
  await page.locator(`.project-card[data-project-id="${previous.projectId}"] .project-card-open`).click();
};
