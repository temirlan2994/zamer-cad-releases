import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { startApp, openNew, openSample, with3dLayers } from './helpers.mjs';
import { readFbx } from '../helpers/fbx.mjs';

for (const mobile of [false, true]) test(`FBX: menu and real binary download · ${mobile ? 'mobile' : 'desktop'}`, async () => {
  const app = await startApp({ mobile, width: 1440, height: 1000 });
  const { page } = app;
  const press = (selector) => mobile ? page.tap(selector) : page.click(selector);
  const exports = async () => {
    if (mobile) { await press('#moreBtn'); await press('[data-more="export"]'); }
    else await press('#exportBtn');
    await page.waitForSelector('#exportDropdown:not([hidden]) [data-export="fbx"]');
  };
  try {
    await openSample(page);
    const before = await page.evaluate(async () => (await import('./core/model.js')).serializeProject(window.__kepler.state.project));
    if (!mobile) {
      await page.click('#view3dBtn');
      await with3dLayers(page, async () => {
        await page.uncheck('#v3Roof'); await page.uncheck('#v3Furniture'); await page.uncheck('#v3Site');
        await page.selectOption('#v3Levels', 'only');
      });
    }
    await exports();
    await page.screenshot({ path: `/tmp/kepler-fbx-menu-${mobile ? 'mobile' : 'desktop'}.png` });
    const pending = page.waitForEvent('download');
    await press('[data-export="fbx"]');
    const download = await pending;
    assert.match(download.suggestedFilename(), /\.fbx$/);
    const nodes = readFbx(await readFile(await download.path()));
    const objects = nodes.find((n) => n.name === 'Objects').children;
    for (const name of ['roof', 'furniture', 'wall', 'glass', 'ground']) {
      assert.ok(objects.some((o) => o.name === 'Geometry' && o.props[1].startsWith(name)), name);
    }
    await page.waitForFunction(() => document.body.innerText.includes('FBX готов:'));
    assert.equal(await page.locator('#exportDropdown').isVisible(), false);
    assert.equal(await page.evaluate(async () => (await import('./core/model.js')).serializeProject(window.__kepler.state.project)), before);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('FBX: empty model gives an explanation and does not download a file', async () => {
  const app = await startApp(); const { page } = app;
  try {
    await openNew(page);
    let downloaded = false; page.on('download', () => { downloaded = true; });
    await page.click('#exportBtn'); await page.click('[data-export="fbx"]');
    await page.waitForFunction(() => document.body.innerText.includes('Нет 3D-геометрии'));
    assert.equal(downloaded, false);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});
