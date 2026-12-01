const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');

module.exports = async function drawingStyle({ page, home, backup, download, artifacts }) {
  const previous = await backup('before-drawing-style');
  await home();
  const origin = 10000;
  const line = (id, x1, y1, x2, y2, extra = {}) => ({ id, type: 'line', layer: 'measure',
    x1: x1 + origin, y1: y1 + origin, x2: x2 + origin, y2: y2 + origin, ...extra });
  const wall = (id, ...points) => line(id, ...points, { type: 'wall', layer: 'walls', width: 200 });
  const furniture = { layer: 'furniture', lineWeight: .13 };
  const dimension = { layer: 'dimensions', measurementType: 'aligned' };
  const entities = [
    wall('top', -100, -100, 3700, -100), wall('left', -100, -100, -100, 4900),
    wall('bottom', 1000, 4900, 3700, 4900), wall('right-top', 3700, -100, 3700, 1500),
    wall('right-bottom', 3700, 3300, 3700, 4900),
    line('worktop', 0, 600, 3600, 600, furniture), line('cabinet', 1000, 0, 1000, 600, furniture),
    line('cabinet-2', 2500, 0, 2500, 600, furniture),
    ...[3625, 3700, 3775].map((x, index) => line('window-' + index, x, 1500, x, 3300, furniture)),
    line('door', 0, 4800, 0, 3900, furniture),
    { id: 'door-swing', type: 'polyline', ...furniture, bulges: [Math.tan(Math.PI / 8)], points: [
      { x: origin, y: origin + 3900 },
      { x: origin + 900, y: origin + 4800 },
    ] },
    { id: 'sink', type: 'rectangle', ...furniture, x1: origin + 1300, y1: origin + 100, x2: origin + 2000, y2: origin + 500 },
    ...[2750, 3200].flatMap((x, column) => [180, 420].map((y, row) => ({ id: `hob-${column}-${row}`, type: 'circle',
      ...furniture, cx: origin + x, cy: origin + y, radius: 90 }))),
    { id: 'kitchen', type: 'area', layer: 'areas', label: 'Кухня', points: [
      { x: origin, y: origin }, { x: origin + 3600, y: origin },
      { x: origin + 3600, y: origin + 4800 }, { x: origin, y: origin + 4800 },
    ] },
    line('width', 0, 0, 3600, 0, { ...dimension, offset: -600 }),
    line('height', 0, 0, 0, 4800, { ...dimension, offset: 600 }),
    line('door-width', 0, 4800, 900, 4800, { ...dimension, offset: 600 }),
    line('rest-width', 900, 4800, 3600, 4800, { ...dimension, offset: 600 }),
    line('window-height', 3800, 1500, 3800, 3300, { ...dimension, offset: -450 }),
    line('leader', 3350, 4950, 3850, 6200, { layer: 'text', dimensionKind: 'leader',
      text: 'Стена 200', textHeight: 175, leaderLine: 'bent', leaderFrame: false,
      leaderElbow: { x: origin + 3500, y: origin + 6200 } }),
  ];
  const now = new Date().toISOString();
  const project = { version: 2, projectId: 'architectural-style', clientId: 'offline', name: 'Архитектурный лист',
    createdAt: now, savedAt: now, revision: 1, baseRevision: 1, theme: 'light', annotationScale: 1.4,
    view: { scale: .06, panX: 70 - origin * .06, panY: 140 - origin * .06 },
    measurementSettings: { unit: 'mm', precision: 0, areaPrecision: 2, printScale: '50' },
    snaps: ['end', 'polar'], visibleLayers: ['walls', 'furniture', 'measure', 'dimensions', 'text', 'areas'], entities };
  await page.evaluate(project => {
    const rows = JSON.parse(localStorage.getItem('zamer.apk.projects.v1') || '[]').filter(row => row.id !== project.projectId);
    rows.push({ id: project.projectId, name: project.name, revision: 1, updatedAt: project.savedAt, entityCount: project.entities.length });
    localStorage.setItem('zamer.apk.project.v1.' + project.projectId, JSON.stringify(project));
    localStorage.setItem('zamer.apk.projects.v1', JSON.stringify(rows));
  }, project);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.project-card[data-project-id="architectural-style"] .project-card-open').click();
  await page.locator('#escapeSelectButton').click();
  const before = await backup('architectural-before-theme');
  for (const [theme, expected] of [['light', [247, 246, 242]], ['dark', [23, 27, 31]]]) {
    if (await page.locator('.app-shell').getAttribute('data-theme') !== theme) await page.locator('#themeButton').click();
    await page.waitForFunction(expected => {
      const pixel = [...document.getElementById('cadCanvas').getContext('2d').getImageData(10, 10, 1, 1).data];
      return expected.every((channel, index) => Math.abs(pixel[index] - channel) <= 1);
    }, expected);
    const after = await backup('architectural-' + theme);
    assert.equal(after.theme, theme);
    assert.deepEqual(after.entities, before.entities, 'theme switch must not rewrite geometry, colors or native styles');
    assert.equal(await page.locator('#commandDock').count(), 0);
    await page.waitForFunction(() => !document.querySelector('.save-indicator')?.textContent.includes('Сохраня'));
    await page.screenshot({ path: path.join(artifacts, 'architectural-' + theme + '.png') });
    await page.locator('#cadCanvas').screenshot({ path: path.join(artifacts, 'architectural-canvas-' + theme + '.png') });
  }
  await page.locator('#exportButton').click();
  await page.locator('[data-export="pdf"]').click();
  await page.locator('#exportScaleOpener').click();
  await page.locator('#exportScalePicker [data-scale="fit"]').click();
  const pending = page.waitForEvent('download');
  await page.locator('#confirmPdfExport').click();
  const file = await pending;
  const filename = path.join(artifacts, 'architectural.pdf');
  await file.saveAs(filename);
  const pdf = (await fs.readFile(filename)).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-'));
  assert.ok(!pdf.includes('/Subtype /Image'), 'walls, hatch, text and dimensions must remain vector');
  await page.locator('#closeExportButton').click();
  const dxf = (await download('dxf', 'architectural.dxf')).toString('utf8');
  const fields = dxf.split(/\r?\n/);
  let layer = null;
  const layers = new Map();
  for (let index = 0; index < fields.length - 1; index += 2) {
    const code = Number(fields[index]), value = fields[index + 1];
    if (code === 0) {
      if (layer?.name) layers.set(layer.name, layer.color);
      layer = value === 'LAYER' ? {} : null;
    } else if (layer && code === 2) layer.name = value;
    else if (layer && code === 62) layer.color = Number(value);
  }
  assert.equal(layers.get('dimensions'), 7, 'browser/shared writer must export neutral architectural dimensions');
  await home();
  await page.locator(`.project-card[data-project-id="${previous.projectId}"] .project-card-open`).click();
};
