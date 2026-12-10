// e2e теней на плане (ui/plan-shadows.js, core/plan-shadows.js) и настроек вида
// (core/view-display.js): пол у стены по направлению тени темнее, стена — нет;
// слой из кеша — сдвиг плана его не перестраивает, правка — перестраивает;
// пока тянут комнату — тени нет; настройки «Отображения» свои у каждого вида.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, openSample, openNew, settleView } from './helpers.mjs';

// Средняя яркость 5×5 точек холста в точке плана (мм, оси дома) — после
// синхронной перерисовки.
const lum = (page, x, y) => page.evaluate(async ([px, py]) => {
  const { renderer } = await import('./ui/dom.js');
  renderer.draw(window.__kepler.state);
  const c = document.getElementById('canvas');
  const dpr = c.width / c.clientWidth;
  const q = window.__kepler.planToScreen(px, py);
  const d = c.getContext('2d').getImageData(Math.round(q.x * dpr) - 2, Math.round(q.y * dpr) - 2, 5, 5).data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return s / (d.length / 4);
}, [x, y]);
const pixel = (page, x, y) => page.evaluate(async ([px, py]) => {
  const { renderer } = await import('./ui/dom.js');
  renderer.draw(window.__kepler.state);
  const canvas = document.getElementById('canvas');
  const dpr = canvas.width / canvas.clientWidth;
  const q = window.__kepler.planToScreen(px, py);
  const { data } = canvas.getContext('2d').getImageData(Math.round(q.x * dpr), Math.round(q.y * dpr), 1, 1);
  return Array.from(data).slice(0, 3);
}, [x, y]);
const builds = (page) => page.evaluate(() => window.__kepler.state._planShadow?.builds || 0);
const setOn = (page, on) => page.evaluate(async (v) => {
  const { setViewDisplay } = await import('./core/view-display.js');
  const st = window.__kepler.state;
  setViewDisplay(st.project, `plan:${st.project.activeLevel}`, { shadows: v });
}, on);

describe('тени на плане', () => {
  let app;
  let probe; // точка пола в тени и точка на стене
  before(async () => {
    app = await startApp({ planShadows: true });
    await openSample(app.page);
    probe = await app.page.evaluate(async () => {
      const st = window.__kepler.state;
      const { planShadowDir } = await import('./core/plan-shadows.js');
      const { landscapeShadow } = await import('./ui/render-landscape.js');
      const dir = planShadowDir(landscapeShadow(st.project.site), st.project.building);
      const r = st.project.rooms.find((x) => x.name === 'Гостиная');
      const bed = st.project.items.find((item) => /^bed(?:-|$)/.test(item.kind));
      const wall = st.walls.find((w) => !w.hidden && w.thickness >= 200 && w.polys?.length);
      const poly = wall.polys[0];
      const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
      // Тень падает вверх (−y): пол Гостиной у её нижней стены.
      return { dir, floor: { x: r.x + r.w * 0.7, y: r.y + r.h - 200 }, wall: { x: cx, y: cy },
        furniture: { x: bed.x + bed.w * 0.13, y: bed.y + bed.h * 0.2 } };
    });
  });
  after(async () => { await app?.close(); });

  it('пол у стены по направлению тени темнее, сама стена не темнеет', async () => {
    const { page } = app;
    assert.ok(probe.dir.y < -0.5, `в примере тень падает вверх: ${JSON.stringify(probe.dir)}`);
    await setOn(page, false);
    const floorOff = await lum(page, probe.floor.x, probe.floor.y);
    const wallOff = await lum(page, probe.wall.x, probe.wall.y);
    await setOn(page, true);
    const floorOn = await lum(page, probe.floor.x, probe.floor.y);
    const wallOn = await lum(page, probe.wall.x, probe.wall.y);
    assert.ok(floorOff - floorOn >= 10, `пол в тени: ${floorOff.toFixed(1)} → ${floorOn.toFixed(1)}`);
    assert.ok(Math.abs(wallOn - wallOff) <= 2, `стена не темнеет: ${wallOff.toFixed(1)} → ${wallOn.toFixed(1)}`);
  });

  it('слой из кеша: сдвиг плана не перестраивает, правка размера комнаты — перестраивает', async () => {
    const { page } = app;
    await lum(page, probe.floor.x, probe.floor.y);
    const b0 = await builds(page);
    for (let i = 0; i < 5; i += 1) {
      await page.evaluate(() => { window.__kepler.state.view.panX += 13; });
      await lum(page, probe.floor.x, probe.floor.y);
    }
    assert.equal(await builds(page), b0, 'сдвиг — без перестройки');
    const id = await page.evaluate(() => window.__kepler.state.project.rooms.find((x) => x.name === 'Гостиная').id);
    await page.evaluate((rid) => window.__kepler.selectRoom(rid), id);
    const w0 = Number(await page.inputValue('#roomW'));
    await page.fill('#roomW', String(w0 + 600));
    await page.press('#roomW', 'Enter');
    await page.waitForFunction((b) => (window.__kepler.state._planShadow?.builds || 0) > b, b0);
    assert.deepEqual(app.errors, []);
  });

  it('пока тянут комнату — тени нет и слой не перестраивается; отпустили — новая', async () => {
    const { page } = app;
    await page.click('#propsTabMain');
    await lum(page, probe.floor.x, probe.floor.y);
    const c = await page.evaluate(() => {
      const r = window.__kepler.state.project.rooms.find((x) => x.name === 'Кухня');
      const q = window.__kepler.planToScreen(r.x + r.w / 2, r.y + r.h / 2);
      const cb = document.getElementById('canvas').getBoundingClientRect();
      return { x: cb.x + q.x, y: cb.y + q.y };
    });
    const b0 = await builds(page);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    const previewCreated = await page.evaluate(async () => {
      const { createProject, createRoom } = await import('./core/model.js');
      const { createProjectThumbnail } = await import('./ui/project-thumbnail.js');
      const project = createProject('Другой проект');
      project.rooms.push(createRoom('bedroom', 0, 0, 5100, 4600));
      return Boolean(createProjectThumbnail(project)?.image);
    });
    assert.ok(previewCreated, 'карточка проекта сформирована между кадрами редактирования');
    for (let i = 1; i <= 6; i += 1) { await page.mouse.move(c.x + i * 10, c.y + i * 6); await page.waitForTimeout(30); }
    assert.equal(await page.evaluate(() => window.__kepler.state._planShadow.hidden), true, 'тянут — тень спрятана');
    assert.equal(await builds(page), b0, 'и не перестраивается');
    await page.mouse.up();
    await page.waitForFunction((b) => window.__kepler.state._planShadow.builds > b && !window.__kepler.state._planShadow.hidden, b0);
    await page.evaluate(() => document.getElementById('undoBtn').click());
  });

  it('«Тень» выключает тени вида, сохраняя заливку мебели', async () => {
    const { page } = app;
    await page.evaluate(() => window.__kepler.select(null));
    await page.click('#propsTabMain');
    await page.click('#viewAppearanceToggle');
    const shadow = page.getByRole('radiogroup', { name: 'Тень', exact: true });
    const show = shadow.getByRole('radio', { name: 'Показать' });
    const hide = shadow.getByRole('radio', { name: 'Скрыть' });
    assert.equal(await show.isChecked(), true);
    const on = await lum(page, probe.floor.x, probe.floor.y);
    const furnitureOn = await pixel(page, probe.furniture.x, probe.furniture.y);
    assert.deepEqual(furnitureOn, [255, 255, 255], 'светлая заливка мебели');
    await hide.click();
    const off = await lum(page, probe.floor.x, probe.floor.y);
    assert.ok(off - on >= 10, `выключили — пол светлее: ${on.toFixed(1)} → ${off.toFixed(1)}`);
    assert.deepEqual(await pixel(page, probe.furniture.x, probe.furniture.y), furnitureOn);
    assert.deepEqual(await page.evaluate(() => window.__kepler.state.project.viewDisplay), { 'plan:L1': { shadows: false } });
    assert.equal(await page.isVisible('#viewsShadowLength'), false, 'без теней длина скрыта');
    await show.click();
    await page.locator('#viewsShadowLength').focus();await page.keyboard.press('End');
    assert.deepEqual(await page.evaluate(() => window.__kepler.state.project.viewDisplay), { 'plan:L1': { length: 'long' } });
    await hide.click();
    await show.click();
    assert.equal(await page.inputValue('#viewsShadowLength'), '2');
    await page.click('#viewAppearanceToggle');
    assert.deepEqual(app.errors, []);
  });

  it('помещения и тени на плане и участке настраиваются независимо', async () => {
    const { page } = app;
    const sat = async () => {
      const rgb = await pixel(page, probe.floor.x, probe.floor.y - 1500);
      return Math.max(...rgb) - Math.min(...rgb);
    };
    const colored = await sat();
    await page.click('#viewAppearanceToggle');
    await page.getByRole('radio', { name: 'Серые' }).click();
    assert.ok(await sat() <= 4 && colored > 4, `серые: насыщенность ${colored} → ${await sat()}`);
    assert.equal(await page.evaluate(() => window.__kepler.state.project.viewDisplay['plan:L1'].rooms), 'gray');
    const shadow = page.getByRole('radiogroup', { name: 'Тень', exact: true });
    const show = shadow.getByRole('radio', { name: 'Показать' });
    const hide = shadow.getByRole('radio', { name: 'Скрыть' });
    await hide.click();
    await page.evaluate(() => window.__kepler.setEditorMode('site'));
    await page.click('#propsTabMain');
    await page.evaluate(() => { const d = document.getElementById('viewSection'); if (d) d.open = true; });
    await page.click('#viewAppearanceToggle');
    assert.equal(await page.isChecked('input[name="viewsRooms"][value="color"]'), true);
    assert.equal(await show.isChecked(), true);
    await hide.click();
    await show.click();
    assert.equal(await page.evaluate(() => window.__kepler.state.project.viewDisplay['plan:L1'].shadows), false);
    await page.click('#viewAppearanceToggle');
    await page.evaluate(() => window.__kepler.setEditorMode('plan'));
    assert.deepEqual(app.errors, []);
  });
});

describe('стыки стен с тенями', () => {
  let app;
  before(async () => {
    app = await startApp({ planShadows: true });
    await openNew(app.page);
    await app.page.evaluate(async () => {
      const { createRoom } = await import('./core/model.js');
      const { mutate } = await import('./ui/store.js');
      mutate(() => {
        const p = window.__kepler.state.project;
        p.settings.autoArrangeFurniture = false;
        p.rooms = [createRoom('bedroom', 0, 0, 5400, 4650), createRoom('bedroom', 5500, 0, 5400, 4650)];
        p.items = []; p.openings = [];
      });
      window.__kepler.fitView();
    });
    await settleView(app.page);
    await app.page.evaluate(() => {
      // Крупный масштаб: проба 5×5 пикселей целиком внутри перегородки 100 мм.
      const st = window.__kepler.state;
      st.view.scale = 0.15;
      st.view.panX = document.getElementById('canvas').clientWidth / 2 - 2750 * st.view.scale;
      st.view.panY = 150;
    });
  });
  after(async () => { await app?.close(); });

  it('тени не рисуют швы между наружными стенами и поперёк Т-стыка', async () => {
    const { page } = app;
    const points = [[5500, -125], [5450, 0], [-125, 0]];
    await setOn(page, false);
    const off = await Promise.all(points.map(([x, y]) => lum(page, x, y)));
    await setOn(page, true);
    const on = await Promise.all(points.map(([x, y]) => lum(page, x, y)));
    if (process.env.KEPLER_SHOTS) await page.screenshot({ path: `${process.env.KEPLER_SHOTS}/wall-junction-shadows.png` });
    for (let i = 0; i < points.length; i += 1) {
      assert.ok(Math.abs(on[i] - off[i]) <= 2, `${points[i]}: яркость стены ${off[i].toFixed(1)} → ${on[i].toFixed(1)}`);
    }
    assert.deepEqual(app.errors, []);
  });
});

describe('свойства вида — разделы по умолчанию', () => {
  let app;
  before(async () => { app = await startApp({ viewSections: 'default' }); await openSample(app.page); });
  after(async () => { await app?.close(); });

  it('отображение и тени доступны сверху, а лист, слои и поворот раскрываются в свойствах', async () => {
    const { page } = app;
    await page.click('#propsTabMain');
    const open = await page.$$eval('#propsBody details.vs-sec', (ns) => Object.fromEntries(ns.map((n) => [n.dataset.sec, n.open])));
    assert.equal(open.display, undefined);
    assert.equal(open.light, undefined);
    assert.equal(await page.isVisible('#viewAppearanceToggle'),true);
    assert.equal(await page.isVisible('#viewAppearanceMenu'),false);
    assert.equal(open.sheet, false);
    assert.equal(open.layers, false);
    assert.equal(open.rotation, false);
    assert.equal(open.grid, false);
    assert.equal(await page.isVisible('#viewsAngleInput'), false);
    assert.equal(await page.$('#views3dBtn'), null, '3D — кнопкой навигации, в свойствах не нужен');
    await page.click('details.vs-sec[data-sec="rotation"] > summary');
    assert.equal(await page.isVisible('#viewsAngleInput'), true);
    await page.evaluate(async () => (await import('./ui/props.js')).renderProps());
    assert.equal(await page.isVisible('#viewsAngleInput'), true, 'раскрытый раздел остаётся раскрытым после перерисовки');
    assert.deepEqual(app.errors, []);
  });
});
