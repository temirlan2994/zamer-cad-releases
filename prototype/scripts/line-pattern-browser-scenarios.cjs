const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { inflateSync } = require('node:zlib');

module.exports = async function ({ page, home, backup, artifacts }) {
  const previous = await backup('before-line-patterns');
  await home();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    const { createReusableBlockDefinition, createReusableBlockInstance } = await import('/core/reusable-blocks.js');
    const now = new Date().toISOString();
    const line = (id, y, color, lineType = 'dashed') => ({ id, type: 'line', layer: 'measure',
      x1: -2200, y1: y, x2: 2200, y2: y, color, lineType, lineWeight: .5 });
    const part = { ...line('part', 0, '#d19b55'), layer: 'line-layer-block' };
    const definition = createReusableBlockDefinition('dash-block', 'Пунктир', [part]);
    const project = { version: 2, projectId: 'line-patterns', clientId: 'offline', name: 'Пунктир при зуме',
      createdAt: now, savedAt: now, revision: 1, theme: 'dark', view: { scale: .085, panX: 195, panY: 300 },
      visibleLayers: ['measure', 'line-layer-block'], snaps: [],
      customLineLayers: [{ id: 'line-layer-block', name: 'Блок', color: '#d19b55' }],
      layerStyles: { 'line-layer-block': { lineType: 'dashed', lineWeight: .5 } }, entities: [
        line('dash', 0, '#ba6f68'), line('dots', 700, '#7c8e59', 'dotted'),
        { id: 'circle', type: 'circle', layer: 'measure', cx: 0, cy: 2200, radius: 400, color: '#4e79a7', lineType: 'dashed' },
        { id: 'arc', type: 'arc', layer: 'measure', start: { x: -700, y: 2200 }, through: { x: -450, y: 1950 }, end: { x: -200, y: 2200 }, color: '#5b8a86', lineType: 'dashed' },
        { id: 'rectangle', type: 'rectangle', layer: 'measure', x1: -900, y1: -2100, x2: 900, y2: -1400, color: '#9c755f', lineType: 'dashed' },
        { id: 'polyline', type: 'polyline', layer: 'measure', points: [{ x: -1000, y: -1100 }, { x: 0, y: -1100 }, { x: 900, y: -600 }], color: '#b07aa1', lineType: 'dashed' },
        createReusableBlockInstance(definition, 'block', { x: 0, y: 1200 }, 'line-layer-block'),
      ] };
    const rows = JSON.parse(localStorage.getItem('zamer.apk.projects.v1') || '[]').filter(row => row.id !== project.projectId);
    rows.push({ id: project.projectId, name: project.name, revision: 1, updatedAt: now, entityCount: project.entities.length });
    localStorage.setItem('zamer.apk.projects.v1', JSON.stringify(rows));
    localStorage.setItem('zamer.apk.project.v1.' + project.projectId, JSON.stringify(project));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.project-card[data-project-id="line-patterns"] .project-card-open').click();
  await page.locator('#projectHome').waitFor({ state: 'hidden' });
  await page.locator('#escapeSelectButton').click();
  await page.evaluate(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const originals = Object.fromEntries(['stroke', 'beginPath', 'moveTo', 'lineTo', 'clearRect'].map(name => [name, prototype[name]]));
    let currentPath = [];
    for (const name of ['beginPath', 'moveTo', 'lineTo']) prototype[name] = function (...args) {
      if (this.canvas.id === 'cadCanvas') {
        if (name === 'beginPath') currentPath = [];
        else currentPath.push({ operation: name, x: args[0], y: args[1] });
      }
      return originals[name].apply(this, args);
    };
    window.patternStrokes = {};
    window.patternStrokeCount = 0;
    prototype.clearRect = function (...args) {
      if (this.canvas.id === 'cadCanvas') window.patternStrokes = {};
      return originals.clearRect.apply(this, args);
    };
    window.restorePatternStroke = () => { Object.assign(prototype, originals); };
    CanvasRenderingContext2D.prototype.stroke = function (...args) {
      if (this.canvas.id === 'cadCanvas') {
        window.patternStrokes[this.strokeStyle] = { dash: this.getLineDash(), offset: this.lineDashOffset, cap: this.lineCap, path: [...currentPath] };
        window.patternStrokeCount++;
      }
      return originals.stroke.apply(this, args);
    };
  });
  try {
    const colors = ['#ba6f68', '#7c8e59', '#4e79a7', '#5b8a86', '#9c755f', '#b07aa1', '#d19b55'];
    let reference;
    for (const [stage, keys] of [['base', ['ArrowRight']], ['near', Array(7).fill('+')], ['far', Array(12).fill('-')], ['pan', ['ArrowLeft', 'ArrowDown']]]) {
      const before = await page.evaluate(() => window.patternStrokeCount);
      for (const key of keys) await page.locator('#cadCanvas').press(key);
      await page.waitForFunction(count => window.patternStrokeCount > count, before);
      const data = await page.evaluate(async () => {
        const [start, end] = window.patternStrokes['#ba6f68'].path;
        const view = { scale: (end.x - start.x) / 4400, panX: (start.x + end.x) / 2, panY: start.y };
        const canvas = document.getElementById('cadCanvas'), ctx = canvas.getContext('2d');
        const ratio = canvas.width / canvas.getBoundingClientRect().width;
        const samples = [-160, -40, 40, 160].map(x => {
          const pixel = ctx.getImageData(Math.round((view.panX + x * view.scale) * ratio), Math.round(view.panY * ratio), 1, 1).data;
          return Math.abs(pixel[0] - 186) < 25 && Math.abs(pixel[1] - 111) < 25 && Math.abs(pixel[2] - 104) < 25;
        });
        return { view, samples, strokes: window.patternStrokes };
      });
      const normalized = {};
      for (const color of colors) {
        const stroke = data.strokes[color];
        assert.ok(stroke && stroke.dash.length === 2, `${stage}: pattern for ${color}`);
        normalized[color] = stroke.dash.map(value => value / data.view.scale);
        assert.equal(stroke.offset, 0);
        assert.equal(stroke.cap, color === '#7c8e59' ? 'round' : 'butt');
      }
      if (!reference) reference = normalized;
      for (const color of colors) normalized[color].forEach((value, i) => assert.ok(Math.abs(value - reference[color][i]) < 1e-4, `${stage}: model dash unchanged for ${color}: ${value} vs ${reference[color][i]}, scale ${data.view.scale}`));
      assert.deepEqual(data.samples, [true, false, true, false], `${stage}: the same model points remain in dashes or gaps`);
      if (['near', 'far'].includes(stage)) await page.screenshot({ path: path.join(artifacts, `stable-dashes-${stage}.png`) });
    }
    const pdfBefore = await backup('line-patterns-pdf-before');
    await page.locator('#exportButton').click();
    await page.locator('[data-export="pdf"]').click();
    await page.locator('#exportScaleOpener').click();
    await page.locator('#exportScalePicker [data-scale="100"]').click();
    const pending = page.waitForEvent('download');
    await page.locator('#confirmPdfExport').click();
    const pdf = await pending;
    const file = path.join(artifacts, 'model-line-patterns.pdf');
    await pdf.saveAs(file);
    const text = (await fs.readFile(file)).toString('latin1');
    const content = [...text.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(match => {
      try { return inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1'); } catch { return match[1]; }
    }).join('\n');
    const patterns = [...content.matchAll(/\[([\d. ]+)\] 0 d/g)].map(match => match[1].trim().split(/\s+/).map(Number));
    assert.ok(patterns.some(values => values.length === 2 && Math.abs(values[0] - 120 * 72 / 25.4 / 100) < .001 && Math.abs(values[1] - 80 * 72 / 25.4 / 100) < .001), 'PDF uses the same physical dash lengths at 1:100');
    assert.ok(patterns.some(values => values.length === 2 && values[0] === 0 && Math.abs(values[1] - 80 * 72 / 25.4 / 100) < .001));
    await page.locator('#closeExportButton').click();
    assert.deepEqual((await backup('line-patterns-pdf-after')).view, pdfBefore.view, 'printing must not change editor zoom');
  } finally {
    await page.evaluate(() => window.restorePatternStroke?.());
  }
  await home();
  await page.locator(`.project-card[data-project-id="${previous.projectId}"] .project-card-open`).click();
};
