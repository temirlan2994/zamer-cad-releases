// e2e: правая панель — Свойства, Виды, Листы, Площади; замечания открываются
// кнопкой в полосе видов. У вкладок — aria-label, role=tab,
// мгновенная подсказка только название вкладки, не выходящая за экран;
// клик переключает панели и aria-selected. «Виды» — дерево видов; настройки
// вида (поворот — те же команды, что панель ⟲; ландшафт на плане) — во
// «Свойствах» без выбора; «Листы» — список листов, двойной клик открывает
// лист на холсте, PDF. Телефон: «Виды» и «Листы» есть в нижнем листе.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startApp, openSample, openRouteView } from './helpers.mjs';

const TABS = [
  { id: 'propsTabMain', label: 'Свойства', body: '#viewPropsTitle' },
  { id: 'propsTabViews', label: 'Виды', body: '#viewTree' },
  { id: 'propsTabSheets', label: 'Листы', body: '#sheetsList' },
  { id: 'propsTabTep', label: 'Площади', body: '#tepHouse' },
];
const TIPS = ['ptabTip-props', 'ptabTip-views', 'ptabTip-sheets', 'ptabTip-tep'];

describe('правая панель, компьютер 1280', () => {
  let app;
  before(async () => { app = await startApp(); await openSample(app.page); });
  after(async () => { await app?.close(); });

  it('четыре вкладки со значками, доступными именами и подписью активного раздела', async () => {
    const { page } = app;
    const btns = await page.$$eval('#propsPanel .props-tabs > button', (ns) => ns.map((n) => ({
      id: n.id, title: n.getAttribute('title'), label: n.getAttribute('aria-label'), role: n.getAttribute('role'), selected: n.getAttribute('aria-selected') === 'true',
      icon: Boolean(n.querySelector('svg')),
      text: n.querySelector('.ptab-label').offsetParent ? n.querySelector('.ptab-label').textContent : '',
    })));
    assert.deepEqual(btns.map((b) => b.id), TABS.map((t) => t.id));
    for (const [i, b] of btns.entries()) {
      assert.equal(b.title, null, `${b.id}: без title`);
      assert.ok(b.label?.startsWith(TABS[i].label), `${b.id}: aria-label ${b.label}`);
      assert.equal(b.role, 'tab');
      assert.ok(b.icon, `${b.id}: значок`);
      assert.equal(b.text, b.selected ? TABS[i].label : '', `${b.id}: подпись текущего раздела`);
    }
    const row = await page.locator('#propsPanel .props-tabs').boundingBox();
    const boxes = await Promise.all(TABS.map((t) => page.locator(`#${t.id}`).boundingBox()));
    for (const b of boxes) assert.ok(Math.abs(b.y - boxes[0].y) < 1 && b.height <= 44, `в один ряд ${JSON.stringify(b)}`);
    const last = boxes.at(-1);
    assert.ok(last.x + last.width <= row.x + row.width + 0.5);
  });

  it('подсказка — сразу при наведении, в экране, «название · что делает»', async () => {
    const { page } = app;
    await page.mouse.move(5, 5);
    for (const [i, t] of TABS.entries()) {
      const tip = `#${TIPS[i]}`;
      assert.equal(await page.isHidden(tip), true, `${t.id}: без наведения скрыта`);
      await page.hover(`#${t.id}`);
      const m = await page.$eval(tip, (n) => {
        const cs = getComputedStyle(n);
        const r = n.getBoundingClientRect();
        return { display: cs.display, tDur: cs.transitionDuration, tDelay: cs.transitionDelay, aName: cs.animationName, r: { x: r.x, y: r.y, w: r.width, h: r.height }, text: n.textContent };
      });
      assert.notEqual(m.display, 'none', `${t.id}: видна`);
      assert.ok(/^0s(, 0s)*$/.test(m.tDur) && /^0s(, 0s)*$/.test(m.tDelay) && m.aName === 'none', `${t.id}: без задержки`);
      assert.ok(m.r.x >= 0 && m.r.x + m.r.w <= 1280 && m.r.y >= 0 && m.r.y + m.r.h <= 820, `${t.id}: в экране ${JSON.stringify(m.r)}`);
      assert.equal(m.text.trim(), t.label, `${t.id}: только название, без описания: ${m.text}`);
    }
    await page.mouse.move(5, 5);
  });

  it('клик переключает панели и aria-selected', async () => {
    const { page } = app;
    for (const t of [...TABS.slice(1), TABS[0]]) {
      await page.click(`#${t.id}`);
      for (const o of TABS) {
        assert.equal(await page.getAttribute(`#${o.id}`, 'aria-selected'), String(o.id === t.id), `${t.id}: ${o.id}`);
      }
      assert.equal(await page.isVisible(t.body), true, `${t.id}: ${t.body}`);
      assert.match(await page.$eval(`#${t.id}`, (n) => n.className), /\bactive\b/);
    }
    assert.deepEqual(app.errors, []);
  });

  it('кнопка «Замечания» справа от «Отображения» и вровень с границей панели', async () => {
    const { page } = app;
    const button = page.locator('#workspaceViews .wv-view-settings #viewAppearanceToggle + #issuesBtn');
    const inspector = page.locator('#propsPanel');
    const viewport = page.viewportSize();
    try {
      for (const width of [viewport.width, 780]) {
        await page.setViewportSize({ ...viewport, width });
        const [display, issues, panel] = await Promise.all([
          page.locator('#viewAppearanceToggle').boundingBox(),
          button.boundingBox(),
          inspector.boundingBox(),
        ]);
        assert.equal(Math.round(issues.x + issues.width), Math.round(panel.x));
        assert.equal(issues.y, display.y);
        assert.ok(issues.x - display.x - display.width > 0);
      }
    } finally {
      await page.setViewportSize(viewport);
    }

    await button.hover();
    assert.equal(await page.locator('#issuesTip').isVisible(), true);
    await page.click('#propsTabTep');
    await button.focus();
    await page.keyboard.press('Enter');
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    const popup = page.locator('#workspaceViews #issuesPanel');
    const [triggerBox, popupBox] = await Promise.all([button.boundingBox(), popup.boundingBox()]);
    assert.equal(Math.round(popupBox.x + popupBox.width), Math.round(triggerBox.x + triggerBox.width));
    assert.equal(popupBox.y, triggerBox.y + triggerBox.height + 6);
    assert.equal(await inspector.locator('#propsBody').isVisible(), true);
    assert.equal(await page.getAttribute('#propsTabTep', 'aria-selected'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await button.getAttribute('aria-expanded'), 'false');
    assert.equal(await popup.isVisible(), false);

    await button.click();
    await button.click();
    assert.equal(await popup.isVisible(), false);
    await button.click();
    await popup.locator('[data-issues-close]').click();
    assert.equal(await popup.isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'issuesBtn');

    const displayMenu = page.locator('#viewAppearanceMenu');
    await page.click('#viewAppearanceToggle');
    await button.click();
    assert.equal(await displayMenu.isVisible(), false);
    assert.equal(await popup.isVisible(), true);
    await page.click('#viewAppearanceToggle');
    assert.equal(await displayMenu.isVisible(), true);
    assert.equal(await popup.isVisible(), false);
    await page.keyboard.press('Escape');
  });

  it('«Свойства» вида: кнопка поворота открывает настройки вида', async () => {
    const { page } = app;
    await page.click('#propsTabMain');
    await page.fill('#viewsAngleInput', '15');
    await page.press('#viewsAngleInput', 'Tab');
    await page.click('#viewBtn');
    assert.equal(await page.inputValue('#viewsAngleInput'), '15');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'viewsAngleInput');
    assert.equal(await page.isEnabled('#viewsAngleReset'), true);
    await page.click('#viewsAngleReset');
    assert.equal(await page.inputValue('#viewsAngleInput'), '0');
    assert.equal(await page.isVisible('#viewsLsPlanOnly'), true);
    assert.deepEqual(app.errors, []);
  });

  it('«Листы»: открытие на холсте и экспорт PDF и PNG из нижнего меню', async () => {
    const { page } = app;
    await page.click('#propsTabSheets');
    const names = await page.$$eval('#sheetsList .sheets-name', (ns) => ns.map((n) => n.textContent));
    assert.deepEqual(names, ['Генплан', 'План: 1 этаж']);
    await page.dblclick('#sheetsList [data-sheet="level:' + await page.evaluate(() => window.__kepler.state.project.activeLevel) + '"] .sheets-name');
    await page.waitForFunction(() => document.getElementById('sheetViewImg')?.naturalWidth > 0);
    assert.equal(await page.$eval('#sheetViewImg', (n) => n.naturalWidth), 2480);
    await page.keyboard.press('Escape');
    assert.equal(await page.isHidden('#sheetView'), true);
    const trigger = page.locator('#sheetsExportBtn');
    const menu = page.locator('#sheetsExportMenu');
    const viewport = page.viewportSize();
    await page.setViewportSize({ ...viewport, height: 420 });
    try {
      const panel = await page.locator('#propsPanel').boundingBox();
      const initial = await trigger.boundingBox();
      assert.ok(panel.y + panel.height - initial.y - initial.height <= 14);
      const scrollTop = await page.locator('.sheets-content').evaluate((content) => {
        content.scrollTop = content.scrollHeight;
        return content.scrollTop;
      });
      assert.ok(scrollTop > 0);
      assert.equal((await trigger.boundingBox()).y, initial.y);
    } finally {
      await page.setViewportSize(viewport);
    }
    assert.equal(await menu.isVisible(), false);
    await trigger.press('Enter');
    await menu.waitFor();
    const [buttonBox, menuBox] = await Promise.all([trigger.boundingBox(), menu.boundingBox()]);
    assert.ok(menuBox.y + menuBox.height < buttonBox.y, 'форматы раскрываются над кнопкой');
    assert.equal(await menu.getByRole('button').count(), 2);
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sheetsExportBtn');

    await trigger.click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sheetsPdfBtn')]);
    assert.match(dl.suggestedFilename(), /\.pdf$/);
    assert.match((await readFile(await dl.path())).toString('latin1'), /\/Count 2/);

    await trigger.click();
    assert.equal(await page.locator('#sheetsPngScope').textContent(), 'Лист текущего этажа');
    const [png] = await Promise.all([page.waitForEvent('download'), page.click('#sheetsPngBtn')]);
    assert.match(png.suggestedFilename(), /\.png$/);
    const image = await readFile(await png.path());
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(image.readUInt32BE(16), 2480);
    assert.equal(await menu.isVisible(), false);
    assert.deepEqual(app.errors, []);
  });
});

describe('правая панель — телефон 390', () => {
  let app;
  before(async () => { app = await startApp({ mobile: true }); await openSample(app.page); });
  after(async () => { await app?.close(); });

  it('свойства и листы открываются из нижней навигации, таблица площадей из аналитики, замечания с холста', async () => {
    const { page } = app;
    await page.tap('#mobileBar [data-sheet="props"]');
    await page.waitForTimeout(300);
    for (const id of ['propsTabMain', 'propsTabViews', 'propsTabSheets', 'propsTabTep']) assert.equal(await page.isVisible(`#${id}`), false, id);
    assert.equal(await page.$eval('#issuesBtn', (n) => Boolean(n.closest('.canvas-wrap'))), true);
    await page.tap('#mobileBar [data-sheet="sheets"]');
    await page.waitForTimeout(300);
    await page.tap('#sheetsExportBtn');
    assert.equal(await page.isVisible('#sheetsPdfBtn'), true);
    assert.equal(await page.isVisible('#sheetsPngBtn'), true);
    await page.tap('#sheetsExportBtn');
    assert.equal(await page.isVisible('#sheetsExportMenu'), false);
    await page.tap('#mobileBar [data-sheet="sheets"]');
    // 0.4.5: этап «Объём» открывается из палитры этапов внизу, а не вкладкой в окне аналитики.
    await openRouteView(page, 'envelope', { mobile: true });
    await page.tap('[data-analysis-fold="envelope-metrics"] > summary');
    await page.tap('[data-analysis-open="tep"]');
    assert.equal(await page.getAttribute('#propsTabTep', 'aria-selected'), 'true');
    assert.equal(await page.isVisible('#schedTable'), true);
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
    assert.deepEqual(app.errors, []);
  });
});
