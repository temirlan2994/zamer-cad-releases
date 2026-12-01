const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function ({ page, home, backup, penTap, artifacts }) {
  const previous = await backup('before-quick-lines');
  await home();
  await page.evaluate(() => {
    const now = new Date().toISOString();
    const project = { version: 2, projectId: 'quick-lines', clientId: 'offline', name: 'Быстрое оформление',
      createdAt: now, savedAt: now, revision: 1, theme: 'light',
      view: { scale: .1, panX: 90, panY: 120 }, snaps: [],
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
  const choose = async (property, value) => {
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
    for (const width of [360, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      for (const selector of ['#undoButton', '#redoButton', '#layersButton', '#lineWeightButton', '#lineTypeButton', '#lineColorButton', '#allSnapsButton', '#snapMore > summary']) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, `${selector} fits ${width}`);
        assert.ok(box.width >= 39 && box.height >= 39, 'usable button target');
      }
      assert.ok(await page.locator('.topbar-actions').evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      await page.locator('#lineWeightButton').click();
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
  assert.equal(await page.locator('#quickLineDialog').getAttribute('data-property'), 'layer');
  await page.locator('[data-quick-layer="line-layer-details"]').click();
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
  await page.locator('.tool[data-tool="line"]').click();
  if (await page.locator('#lineLengthEntryToggle').getAttribute('aria-pressed') === 'true') await page.locator('#lineLengthEntryToggle').click();
  await penTap(world(300, 2400));
  await penTap(world(1700, 2400));
  await page.locator('#escapeSelectButton').click();
  project = await backup('quick-lines-new');
  const created = project.entities.find(entity => !['one', 'two'].includes(entity.id));
  assert.ok(created && created.lineWeight === .5 && created.lineType === 'dotted' && created.color === '#ba6f68');
  await home();
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.project-card[data-project-id="quick-lines"] .project-card-open').click();
  const reloaded = await backup('quick-lines-reloaded');
  assert.deepEqual(reloaded.entities, project.entities);
  assert.deepEqual(reloaded.lineDefaults, project.lineDefaults);
  await page.locator('#escapeSelectButton').click();
  await choose('color', 'auto');
  await choose('weight', 'auto');
  await choose('type', 'auto');
  const reset = await backup('quick-lines-reset');
  assert.equal(reset.lineDefaults, undefined);
  assert.deepEqual(reset.entities, reloaded.entities, 'reset defaults must not change existing artwork');
  await home();
  await page.locator(`.project-card[data-project-id="${previous.projectId}"] .project-card-open`).click();
};
