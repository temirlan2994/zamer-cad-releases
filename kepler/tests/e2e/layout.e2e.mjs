// e2e раскладки «Интерфейс, шаг 2»: шапка без инструментов рисования;
// колонка инструментов слева (только значки, подсказка .tb-tip — сразу, без
// title); библиотека выезжает у колонки только для «Помещения» / «Мебели»
// (холст не сдвигается); строка параметров над холстом — дверь/окно, стена;
// правая панель — «Свойства», «ТЭП», «⚠ Замечания», настройки проекта —
// свёрнутой секцией; телефон — строка инструментов и «⚠» на холсте.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { clickToolbarTool, mobileSelectFamilyTool, pickWorkspaceView, startApp, openSample } from './helpers.mjs';

const box = (page, sel) => page.locator(sel).boundingBox();
const tool = (page) => page.evaluate(() => {
  const t = window.__kepler.state.tool;
  return t ? { kind: t.kind, item: t.itemKind || null } : null;
});
const active = (page, sel) => page.$eval(sel, (n) => n.classList.contains('active'));
const same = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 0.5);

describe('раскладка: колонка инструментов, библиотека, строка параметров', () => {
  let app;
  before(async () => { app = await startApp({ width: 1440, height: 860 }); await openSample(app.page); });
  after(async () => { await app?.close(); });

  it('во время загрузки виден экран ожидания, затем текущий проект получает единую панель видов', async () => {
    const context = await app.page.context().browser().newContext();
    try {
      const page = await context.newPage();
      let releaseScript;
      const canLoad = new Promise((resolve) => { releaseScript = resolve; });
      await page.route('**/app.js', async (route) => { await canLoad; await route.continue(); });
      await page.goto(app.page.url(), { waitUntil: 'commit' });
      await page.locator('#modePlanBtn').waitFor({ state: 'attached' });
      assert.equal(await page.locator('#editorBoot').isVisible(), true);
      assert.equal(await page.locator('.app').evaluate((app) => app.inert), true);
      assert.equal(await page.locator('.topbar [role="tablist"]').count(), 0);
      assert.equal(await page.locator('#workspaceViews [role="tab"]').count(), 4);
      assert.equal(await page.locator('#workspaceViews').isVisible(), false);
      releaseScript();
      await openSample(page);
      await page.locator('#editorBoot').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.app').evaluate((app) => app.inert), false);
      await page.locator('#modeSiteBtn').click();
      await page.waitForFunction(() => window.__kepler.state.modeName === 'site');
    } finally { await context.close(); }
  });

  it('виды — вкладками над холстом, инструменты — в колонке слева', async () => {
    const { page } = app;
    assert.equal(await page.locator('#workspaceViewPicker').isVisible(), true);
    for (const id of ['modePlanBtn', 'modeSiteBtn', 'landscapeBtn', 'view3dBtn']) {
      assert.equal(await page.$eval(`#${id}`, (n) => Boolean(n.closest('#workspaceViews [role=tablist]'))), true, `#${id} — в строке видов`);
    }
    assert.equal(await page.$$eval('.topbar .tb-btn, .topbar #wallToolBtn, .topbar #doorToolBtn', (ns) => ns.length), 0, 'в шапке нет инструментов');
    const [top, strip, canvas, opts] = await Promise.all(['.topbar', '#toolStrip', '#canvas', '#toolOptions'].map((s) => box(page, s)));
    assert.ok(strip.width <= 56, `колонка узкая: ${strip.width}`);
    assert.ok(strip.y >= top.y + top.height - 1 && strip.x < 2, 'колонка под шапкой у левого края');
    assert.ok(strip.x + strip.width <= canvas.x + 1, 'колонка слева от холста');
    assert.ok(opts.y >= top.y + top.height - 1 && opts.y + opts.height <= canvas.y + 1 && opts.height <= 44, 'строка параметров — тонкая, над холстом');
    const ids = ['selectToolBtn', 'wallToolBtn', 'boundRoomBtn', 'openingsGroupBtn', 'furnitureToolBtn', 'stairsToolBtn', 'massGroupBtn', 'roofToolBtn', 'docsGroupBtn', 'viewBtn', 'fitBtn'];
    const rects = [];
    for (const id of ids) {
      assert.equal(await page.$eval(`#${id}`, (n) => Boolean(n.closest('#toolStrip'))), true, `#${id} в колонке`);
      rects.push(await box(page, `#${id}`));
    }
    for (let i = 1; i < rects.length; i += 1) {
      assert.ok(rects[i].y >= rects[i - 1].y + rects[i - 1].height - 1, `${ids[i]} ниже ${ids[i - 1]}`);
      assert.ok(Math.abs(rects[i].x - rects[0].x) < 2, `${ids[i]} в одной колонке`);
    }
  });

  it('стрелки переключают виды с клавиатуры и сохраняют фокус во вкладках', async () => {
    const { page } = app;
    await page.focus('#modePlanBtn');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.activeElement?.id === 'view3dBtn' && document.activeElement.getAttribute('aria-selected') === 'true');
    assert.equal(await page.isVisible('#view3d'), true);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.activeElement?.id === 'modeSiteBtn' && document.activeElement.getAttribute('aria-selected') === 'true');
    assert.equal(await page.evaluate(() => window.__kepler.state.modeName), 'site');
    await page.keyboard.press('ArrowLeft');
    await page.waitForSelector('#view3d:not([hidden])');
    assert.ok(await page.locator('#planTools').isVisible());
    assert.equal(await page.locator('#siteTools').isVisible(), false);
    assert.match(await page.locator('#viewPropsTitle').innerText(), /Вид: 3D/);
    await page.keyboard.press('Home');
    await page.waitForFunction(() => document.activeElement?.id === 'modePlanBtn' && document.activeElement.getAttribute('aria-selected') === 'true');
    assert.equal(await page.evaluate(() => window.__kepler.state.modeName), 'plan');
  });

  it('меню видов показывает текущий план, управляется стрелками и закрывается с холста', async () => {
    const { page } = app;
    const picker = page.locator('#workspaceViewPicker');
    const menu = page.getByRole('dialog', { name: 'Все виды проекта' });
    const plans = menu.getByRole('tab', { name: 'Планы' });
    const model = menu.getByRole('tab', { name: 'Модель и участок' });
    const site = menu.locator('[data-view-key="site"]');
    await page.locator('#modePlanBtn').click();
    await picker.press('Enter');
    assert.equal(await picker.getAttribute('aria-expanded'), 'true');
    assert.equal(await plans.getAttribute('aria-selected'), 'true');
    assert.equal(await menu.getByRole('button', { name: '1 этаж', exact: true }).getAttribute('aria-current'), 'true');

    const planTool = await tool(page);
    await plans.press('w');
    assert.deepEqual(await tool(page), planTool, 'горячая клавиша не включает инструмент под меню');

    await plans.press('ArrowDown');
    assert.equal(await model.getAttribute('aria-selected'), 'true');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.viewKey), '3d');
    await page.keyboard.press('ArrowDown');
    assert.ok(await site.evaluate((button) => document.activeElement === button));
    await page.keyboard.press('Enter');
    await menu.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.__kepler.state.modeName), 'site');

    await picker.press('Enter');
    assert.equal(await model.getAttribute('aria-selected'), 'true');
    assert.equal(await site.getAttribute('aria-current'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await picker.getAttribute('aria-expanded'), 'false');
    assert.ok(await picker.evaluate((button) => document.activeElement === button));
    await picker.click();
    const canvas = await box(page, '#canvas');
    await page.mouse.click(canvas.x + canvas.width - 90, canvas.y + canvas.height - 90);
    await menu.waitFor({ state: 'hidden' });
    await page.locator('#modePlanBtn').click();
  });

  it('закрытая вкладка фасада возвращает предыдущий вид, фасад остаётся в каталоге', async () => {
    const { page } = app;
    await page.click('#modeSiteBtn');
    await pickWorkspaceView(page, 'facades', 'elev-N');
    const facade = page.locator('.wv-tabs [data-workspace-view="elev-N"]');
    await facade.hover();
    await facade.locator('.wv-tab-x').click();
    await page.waitForFunction(() => document.activeElement?.id === 'modeSiteBtn' && document.activeElement.getAttribute('aria-selected') === 'true');
    assert.equal(await page.locator('.wv-tabs [data-workspace-view="elev-N"]').count(), 0);
    await pickWorkspaceView(page, 'facades', 'elev-N');
    const tab = page.locator('.wv-tabs [data-workspace-view="elev-N"]');
    await tab.focus();
    await page.keyboard.press('Delete');
    await tab.waitFor({ state: 'detached' });
    await page.click('#modePlanBtn');
  });

  it('значки без title; подсказка — сразу при наведении: название, что делает, клавиша', async () => {
    const { page } = app;
    const titled = await page.$$eval('#toolStrip .tb-btn', (ns) => ns.filter((n) => n.offsetParent && n.hasAttribute('title')).map((n) => n.id || n.getAttribute('aria-label')));
    assert.deepEqual(titled, [], 'без title');
    const labels = await page.$$eval('#toolStrip .tb-btn', (ns) => ns.filter((n) => n.offsetParent).map((n) => n.querySelector('.tb-label')?.offsetParent ? n.id : null).filter(Boolean));
    assert.deepEqual(labels, [], 'только значки, без подписей');
    await page.hover('#wallToolBtn');
    const tip = await page.$eval('#wallToolBtn .tb-tip', (n) => {
      const cs = getComputedStyle(n);
      const r = n.getBoundingClientRect();
      return { display: cs.display, transition: cs.transitionDuration, text: n.textContent, x: r.x, right: r.right };
    });
    assert.equal(tip.display, 'block');
    assert.match(tip.text, /Стена/);
    assert.match(tip.text, /\bW\b/);
    assert.ok(/^0s/.test(tip.transition), 'без перехода');
    const btn = await box(page, '#wallToolBtn');
    assert.ok(tip.x >= btn.x + btn.width && tip.right <= 1440, 'справа от колонки, в экране');
    await page.mouse.move(700, 450);
    assert.equal(await page.$eval('#wallToolBtn .tb-tip', (n) => getComputedStyle(n).display), 'none');
  });

  it('библиотека: только для «Помещения» и «Мебели», холст не сдвигается', async () => {
    const { page } = app;
    const canvas0 = await box(page, '#canvas');
    assert.equal(await page.isVisible('.library'), false, 'в «Выборе» библиотеки нет');
    await page.click('#boundRoomBtn');
    assert.deepEqual(await tool(page), { kind: 'bound-room', item: null });
    assert.equal(await page.isVisible('#roomCards'), true, 'типы комнат');
    const lib = await box(page, '.library');
    const strip = await box(page, '#toolStrip');
    assert.ok(Math.abs(lib.x - (strip.x + strip.width)) < 2, 'рядом с колонкой');
    const canvasWithCatalog = await box(page, '#canvas');
    assert.equal(canvasWithCatalog.x, canvas0.x);
    assert.equal(canvasWithCatalog.width, canvas0.width, 'каталог лежит поверх плана');
    assert.ok(canvasWithCatalog.y - canvas0.y <= (await box(page, '#toolOptions')).height + 1, 'по высоте добавляется только строка параметров');
    await page.click('#roomCards .room-card >> text=Кухня');
    assert.equal((await tool(page)).kind, 'place-room');
    assert.equal(await page.isVisible('#roomCards'), true, 'библиотека остаётся при размещении');
    assert.equal(await active(page, '#boundRoomBtn'), true);
    assert.match(await page.textContent('#toolOptionsBody'), /Кухня/, 'строка — выбранный тип');
    await page.keyboard.press('Escape');
    assert.equal(await tool(page), null);
    assert.equal(await page.isVisible('.library'), true, 'первый Esc — выход из размещения');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('.library'), false, 'второй Esc закрывает библиотеку');
    await page.click('#furnitureToolBtn');
    assert.equal(await page.isVisible('#furnitureBar'), true);
    assert.equal(await active(page, '#furnitureToolBtn'), true);
    assert.equal(await active(page, '#selectToolBtn'), false);
    await page.click('#wallToolBtn');
    assert.equal((await tool(page)).kind, 'wall');
    assert.equal(await page.isVisible('.library'), false, 'другой инструмент закрывает библиотеку');
    await page.click('#furnitureToolBtn');
    assert.equal(await tool(page), null, '«Мебель» выключает стену');
    assert.equal(await page.isVisible('#furnitureBar'), true);
    await page.click('#furnitureToolBtn');
    assert.equal(await page.isVisible('.library'), false, 'повторный клик закрывает');
    await page.click('#stairsToolBtn');
    assert.deepEqual(await tool(page), { kind: 'place-furniture', item: 'stairs' });
    assert.equal(await active(page, '#stairsToolBtn'), true);
    assert.equal(await active(page, '#furnitureToolBtn'), false);
    assert.equal(await page.isVisible('.library'), true, 'у лестницы открыт свой каталог');
    assert.equal(await page.isVisible('#stairsBar'), true);
    const stairCats = await box(page, '#stairCats');
    const stairItems = await box(page, '#stairItems');
    assert.ok(stairCats.x + stairCats.width <= stairItems.x, 'категории слева от карточек лестниц');
    assert.ok(await page.$$eval('#stairItems [data-stair-preset]', (nodes) => nodes.length) >= 3, 'в каталоге есть готовые лестницы');
    await page.click('#stairCats [data-stair-environment="exterior"]');
    await page.click('#stairItems [data-stair-preset="exterior-concrete"]');
    assert.equal(await page.evaluate(() => window.__kepler.state.tool?.stairPreset), 'exterior-concrete');
    await page.click('#stairsToolBtn');
    assert.equal(await tool(page), null);
    assert.ok(same(await box(page, '#canvas'), canvas0), 'холст не менял размер');
  });

  it('строка параметров: дверь — тип и размеры, стена — тип и толщина; подсказка справа', async () => {
    const { page } = app;
    assert.equal(await page.$eval('#toolOptionsBody', (n) => n.childElementCount), 0, '«Выбор» — без параметров');
    await clickToolbarTool(page, 'doorToolBtn');
    for (const sel of ['#presetType', '#presetW', '#presetH']) {
      assert.equal(await page.$eval(sel, (n) => Boolean(n.closest('#toolOptions'))), true, `${sel} в строке параметров`);
      assert.equal(await page.isVisible(sel), true);
    }
    assert.equal(await page.$('#propsPanel #presetW'), null, 'в правой панели параметров вставки нет');
    assert.equal(await page.$eval('#canvasHint', (n) => Boolean(n.closest('#toolOptions')) && !n.hidden), true, 'подсказка — справа в строке');
    const [w, hint] = await Promise.all([box(page, '#presetH'), box(page, '#canvasHint')]);
    assert.ok(hint.x > w.x + w.width, 'подсказка правее полей');
    await page.fill('#presetW', '900');
    await page.press('#presetW', 'Tab');
    assert.equal(await page.evaluate(() => window.__kepler.state.tool.preset.width), 900);
    await clickToolbarTool(page, 'windowToolBtn');
    assert.equal(await page.isVisible('#presetSill'), true, 'окно — подоконник');
    await page.keyboard.press('Escape');
    await page.click('#wallToolBtn');
    const ext = await page.evaluate(() => window.__kepler.state.project.settings);
    await page.selectOption('#toWallType', 'exterior');
    const t = await page.evaluate(() => ({ type: window.__kepler.state.tool.wallType, th: window.__kepler.state.tool.thickness }));
    assert.equal(t.type, 'exterior');
    assert.ok(t.th > 0 && t.th === Number(await page.inputValue('#toWallT')), `толщина ${t.th}`);
    assert.ok(ext, 'настройки есть');
    await page.fill('#toWallT', '150');
    await page.press('#toWallT', 'Tab');
    assert.equal(await page.evaluate(() => window.__kepler.state.tool.thickness), 150);
    // 0.4.5: за толщиной в строке — поле «Ось» (привязка стены); Tab ведёт в него,
    // а Esc в поле формы инструмент не завершает — уводим фокус на план.
    assert.equal(await page.evaluate(() => document.activeElement.id), 'toWallJustify', 'Tab ведёт в поле «Ось»');
    assert.equal(await page.$eval('#toWallJustify', (n) => Boolean(n.closest('#toolOptions'))), true, '«Ось» в строке параметров');
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Escape');
    assert.equal(await page.$eval('#toolOptionsBody', (n) => n.childElementCount), 0);
  });

  it('настройки проекта открываются из шапки поверх текущего вида', async () => {
    const { page } = app;
    const tabs = await page.$$eval('#propsPanel .props-tabs > button', (ns) => ns.map((n) => n.id));
    assert.deepEqual(tabs, ['propsTabMain', 'propsTabViews', 'propsTabSheets', 'propsTabTep']);
    assert.equal(await page.$('#propsPanel .library, #propsPanel #roomCards'), null, 'библиотеки в правой панели нет');
    assert.equal(await page.locator('#propsPanel #unitsSel').count(), 0);
    const trigger = page.locator('.topbar #projectSettingsBtn');
    const settings = page.getByRole('dialog', { name: 'Настройки проекта' });
    const [help, gear] = await Promise.all([page.locator('#helpBtn').boundingBox(), trigger.boundingBox()]);
    assert.ok(gear.x >= help.x + help.width, 'шестерёнка сразу после справки');
    assert.equal(await settings.isVisible(), false);
    await trigger.press('Enter');
    assert.equal(await settings.isVisible(), true);
    assert.equal(await page.isVisible('#levelName'), true);
    assert.equal(await page.isVisible('#unitsSel'), true);
    // Перерисовка свойств не закрывает настройки проекта.
    await page.evaluate(() => window.__kepler.select(null));
    assert.equal(await settings.isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await settings.isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'projectSettingsBtn');
    await page.click('#issuesBtn');
    assert.equal(await page.locator('#workspaceViews #issuesPanel:popover-open').isVisible(), true);
    assert.equal(await page.isVisible('#propsBody'), true);
    assert.equal(await page.getAttribute('#propsTabMain', 'aria-selected'), 'true');
    await page.click('#propsTabMain');
    assert.equal(await page.isHidden('#issuesPanel'), true);
    assert.equal(await page.isVisible('#propsBody'), true);
    assert.equal(await page.getAttribute('#propsTabMain', 'aria-selected'), 'true');
    const id = await page.evaluate(() => window.__kepler.state.project.rooms[0].id);
    await page.evaluate((rid) => window.__kepler.selectRoom(rid), id);
    assert.equal(await page.isVisible('#roomName'), true, 'свойства выбранной комнаты');
    await trigger.click();
    assert.equal(await settings.isVisible(), true);
    assert.equal(await page.isVisible('#roomName'), true);
    await settings.getByRole('button', { name: 'Закрыть настройки проекта' }).click();
    assert.deepEqual(app.errors, []);
  });
});

describe('раскладка на телефоне', () => {
  let app;
  before(async () => { app = await startApp({ mobile: true }); await openSample(app.page); });
  after(async () => { await app?.close(); });

  it('план во всю ширину (колонки нет), «⚠» на холсте, параметры — только у инструмента', async () => {
    const { page } = app;
    const [canvas, nav] = await Promise.all([box(page, '#canvas'), box(page, '#mobileBar')]);
    assert.equal(await page.isVisible('#toolStrip'), false, 'колонки инструментов нет');
    assert.ok(canvas.x <= 0.5 && canvas.width >= 389, `план во всю ширину ${JSON.stringify(canvas)}`);
    assert.ok(nav.y >= canvas.y + canvas.height - 1 && nav.y + nav.height <= 844.5, 'навигация — внизу экрана');
    assert.equal(await page.$eval('#issuesBtn', (n) => Boolean(n.closest('.canvas-wrap'))), true);
    assert.equal(await page.isVisible('#issuesBtn'), true);
    assert.equal(await page.isVisible('#toolOptions'), false, '«Выбор» — строки параметров нет');
    await page.tap('#mobileBar [data-sheet="draw"]');
    await mobileSelectFamilyTool(page, 'openings', 'doorToolBtn');
    assert.equal(await page.isVisible('#toolOptions'), false, 'при выборе двери место отведено каталогу');
    await page.locator('#openingItems [data-preset]').first().tap();
    assert.equal(await page.isVisible('#presetW'), true, 'дверь — параметры');
    const opts = await box(page, '#toolOptions');
    assert.ok(opts.x >= 0 && opts.x + opts.width <= 390.5, 'в экране');
    assert.equal(await page.$eval('#canvasHint', (n) => Boolean(n.closest('.canvas-wrap'))), true, 'подсказка — на холсте');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#toolOptions'), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'не шире экрана');
    assert.deepEqual(app.errors, []);
  });
});
