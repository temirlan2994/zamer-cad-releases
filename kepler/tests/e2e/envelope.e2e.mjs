// e2e автоматической оболочки: обязательный ±0.000, основание и крыша.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { startApp, openNew } from './helpers.mjs';

async function selectUnits(page, label) {
  await page.click('#projectSettingsBtn');
  await page.locator('#unitsSel').getByText(label, { exact: true }).click();
  await page.click('#projectSettingsClose');
}

describe('автоматическая оболочка дома', () => {
  let app;

  before(async () => {
    app = await startApp();
    await openNew(app.page);
    await app.page.evaluate(async () => {
      const { createRoom } = await import('./core/model.js');
      const { mutate } = await import('./ui/store.js');
      mutate(() => {
        window.__kepler.state.project.rooms.push(createRoom('living', 0, 0, 6000, 4000));
      });
    });
  });

  after(async () => { await app?.close(); });

  it('колесо мыши прокручивает карточки горизонтально, а у края — панель', async () => {
    const { page } = app;
    const selector = '[data-envelope-status-bar]';
    const row = page.locator(selector);
    await row.waitFor();
    const { x, y, width, height } = await row.boundingBox();
    const overflow = await row.evaluate((nav) => nav.scrollWidth - nav.clientWidth);
    assert.ok(overflow > 0);

    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.wheel(0, overflow);
    await page.waitForFunction(([selector, right]) => document.querySelector(selector).scrollLeft === right, [selector, overflow]);
    await page.mouse.wheel(0, -overflow);
    await page.waitForFunction((selector) => document.querySelector(selector).scrollLeft === 0, selector);

    await page.mouse.wheel(0, overflow);
    await page.waitForFunction(([selector, right]) => document.querySelector(selector).scrollLeft === right, [selector, overflow]);
    const panel = page.locator('#propsPanel');
    assert.equal(await panel.evaluate((props) => props.scrollTop), 0);
    await page.mouse.wheel(0, 120);
    await page.waitForFunction(() => document.getElementById('propsPanel').scrollTop > 0);
    await panel.evaluate((props) => { props.scrollTop = 0; });
    await row.evaluate((nav) => { nav.scrollLeft = 0; });
  });

  it('после первого помещения просит ±0.000 и сразу собирает дом', async () => {
    const { page } = app;
    const card = page.locator('.envelope-card[data-status="pending"]');
    await card.waitFor();
    const datum = page.locator('#buildingZeroAboveGround');
    assert.equal(await datum.getAttribute('aria-invalid'), 'true');
    assert.equal(await datum.getAttribute('placeholder'), 'например 1000');

    await selectUnits(page, 'м');
    await datum.fill('1,00');
    await datum.press('Tab');
    await page.waitForFunction(() => window.__kepler.state.project.envelope.zeroAboveGround === 1000);
    await page.locator('.envelope-card[data-status="ready"]').waitFor();

    const geometry = await page.evaluate(async () => {
      const { buildHouseMesh } = await import('./core/mesh3d.js');
      const faces = buildHouseMesh(window.__kepler.state.project, { site: true, roof: true });
      const zRange = (kind) => {
        const zs = faces.filter((face) => face.kind === kind).flatMap((face) => face.pts.map((point) => point.z));
        return [Math.min(...zs), Math.max(...zs)];
      };
      return {
        foundation: zRange('foundation'),
        plinth: zRange('plinth'),
        ground: zRange('ground'),
        autoRoofs: new Set(faces.filter((face) => face.autoRoofId).map((face) => face.autoRoofId)).size,
      };
    });
    assert.deepEqual(geometry.foundation, [-1800, -1500]);
    assert.deepEqual(geometry.plinth, [-1500, 0]);
    assert.deepEqual(geometry.ground, [-1005, -1005]);
    assert.equal(geometry.autoRoofs, 1);

    await page.click('#view3dBtn');
    assert.equal(await page.isChecked('#v3Roof'), true);
    assert.equal((await page.evaluate(() => window.__kepler.debug3d())).roof, true);
    assert.deepEqual(app.errors, []);
  });

  it('переключает все линейные размеры оболочки, ограничения и ввод', async () => {
    const { page } = app;
    await page.click('#modePlanBtn');
    const card = page.locator('.envelope-card');
    const dimensions = () => card.locator('input[type="number"]:not(#roofPitch), #buildingZeroAboveGround')
      .evaluateAll((fields) => fields.map((field) => ({
        id: field.id,
        value: Number(field.value),
        unit: field.labels[0].firstElementChild.textContent.split(', ').at(-1),
        limits: ['min', 'max', 'step'].map((attr) => field.hasAttribute(attr) ? Number(field.getAttribute(attr)) : null),
      })));
    const openSystem = async (id) => {
      const tab = card.locator(`[data-envelope-tab="${id}"]`);
      if (await tab.getAttribute('aria-expanded') === 'false') await tab.click();
    };
    const setLength = async (id, value) => {
      const field = card.locator(`#${id}`);
      await field.fill(value);
      await field.press('Tab');
    };

    const meters = await dimensions();
    assert.equal(meters.length, 10);
    assert.ok(meters.every(({ unit }) => unit === 'м'));

    await selectUnits(page, 'мм');
    assert.deepEqual(await dimensions(), meters.map(({ id, value, limits }) => ({
      id, value: Math.round(value * 1000), unit: 'мм', limits: limits.map((limit) => limit == null ? null : Math.round(limit * 1000)),
    })));
    assert.match(await card.locator('header small').first().textContent(), /Земля -1000 мм/);
    assert.equal(await card.locator('#roofPitch').inputValue(), '15');

    await openSystem('foundation');
    await card.locator('[data-foundation-type="piles"]').click();
    assert.equal(await card.locator('#foundationPileDiameter').inputValue(), '300');
    await setLength('foundationPileDiameter', '350');
    await openSystem('slabs');
    await setLength('levelSlabThickness', '345');
    await openSystem('roof');
    await setLength('roofOverhang', '725');

    await selectUnits(page, 'м');
    assert.equal(await card.locator('#foundationPileDiameter').inputValue(), '0.35');
    assert.equal(await card.locator('#levelSlabThickness').inputValue(), '0.345');
    assert.equal(await card.locator('#roofOverhang').inputValue(), '0.725');
    await setLength('linkedRoofParapet', '0.205');
    await openSystem('earthworks');
    await setLength('earthworksOffset', '-0.125');

    await selectUnits(page, 'мм');
    assert.deepEqual(await page.evaluate(() => {
      const project = window.__kepler.state.project;
      const { foundation, roof, earthworks, slabs } = project.envelope;
      return [foundation.pileDiameter, roof.overhang, roof.parapetHeight, earthworks.gradeOffset,
        slabs.thickness, project.levels[0].slabThickness];
    }), [350, 725, 205, -125, 345, 345]);
    assert.equal(await card.locator('#earthworksOffset').inputValue(), '-125');
    assert.equal(await card.locator('#linkedRoofParapet').inputValue(), '205');
    assert.deepEqual(app.errors, []);
  });
});
