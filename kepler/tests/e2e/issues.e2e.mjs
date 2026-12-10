// e2e кнопки замечаний «⚠ N» (ui/issues.js): число, панель по группам,
// переход к объекту, закрытие, живое обновление, телефон.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, openSample } from './helpers.mjs';

const issuesState = (page) => page.evaluate(() => {
  const s = window.__kepler.state.issues;
  return { count: s.count, ids: s.groups.flatMap((g) => g.items.map((i) => i.id)), groups: s.groups.map((g) => g.title) };
});
const domIds = (page) => page.$$eval('#issuesPanel [data-issue-id]', (ns) => ns.map((n) => n.dataset.issueId));

// Пример + гарантированное замечание с целью: самую большую комнату сужаем
// до 2 м в свойствах (площадь ниже нормы), выбор снимаем.
async function openWithIssue(page) {
  await openSample(page);
  await page.evaluate(() => {
    const k = window.__kepler;
    const room = [...k.state.project.rooms].sort((a, b) => b.w * b.h - a.w * a.h)[0];
    k.selectRoom(room.id);
    const input = document.getElementById('roomW');
    input.value = '2000';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    k.select(null);
  });
  // План уже показан; фоновый снимок считает только включённые группы.
  await page.waitForFunction(() => window.__kepler.state.analytics?.dirty === false);
}

// Первое предупреждение с целью-комнатой или предметом.
const firstTarget = (page) => page.evaluate(() => {
  const items = window.__kepler.state.issues.groups.flatMap((g) => g.items);
  return items.find((i) => i.severity === 'warn' && i.target && ['room', 'item'].includes(i.target.type)) || null;
});

describe('замечания: кнопка «⚠» и панель', () => {
  let app;
  before(async () => { app = await startApp({ issueGroups: 'all' }); await openWithIssue(app.page); });
  after(async () => { await app?.close(); });

  it('кнопка с числом замечаний; старых плашек и блоков норм нет', async () => {
    const s = await issuesState(app.page);
    assert.ok(s.count > 0, 'в примере есть замечания');
    assert.equal(await app.page.isVisible('#issuesBtn'), true);
    assert.equal((await app.page.textContent('#issuesCount')).trim(), String(s.count));
    assert.match(await app.page.getAttribute('#issuesBtn', 'class'), /\bwarn\b/);
    assert.equal(await app.page.$('#gapBar'), null);
    assert.equal(await app.page.$('#connectivityBar'), null);
    assert.equal(await app.page.$$eval('#propsPanel .norms, #propsPanel .norm-list', (ns) => ns.length), 0);
    assert.doesNotMatch(await app.page.textContent('#propsPanel'), /Площади, свет, высота|Инсоляция — /);
    await app.page.click('#propsTabTep');
    assert.match(await app.page.textContent('#tepRows'), /Площадь застройки/, 'ТЭП — на вкладке «ТЭП и площади»');
    await app.page.click('#propsTabMain');
  });

  it('панель: группы и все замечания из расчёта', async () => {
    assert.equal(await app.page.isVisible('#issuesPanel'), false);
    await app.page.click('#issuesBtn');
    assert.equal(await app.page.isVisible('#issuesPanel'), true);
    assert.equal(await app.page.getAttribute('#issuesBtn', 'aria-expanded'), 'true');
    const s = await issuesState(app.page);
    assert.deepEqual(await domIds(app.page), s.ids);
    const titles = await app.page.$$eval('#issuesPanel .issue-group h4', (ns) => ns.map((n) => n.textContent));
    assert.equal(titles.length, s.groups.length);
    for (const [i, g] of s.groups.entries()) assert.ok(titles[i].startsWith(g), `${titles[i]} / ${g}`);
    assert.equal(await app.page.$$eval('#issuesPanel .issue.warn', (ns) => ns.length) >= s.count, true);
  });

  it('длинный список прокручивается внутри шторки', async () => {
    const { page } = app;
    const viewport = page.viewportSize();
    await page.setViewportSize({ ...viewport, height: 360 });
    try {
      const list = page.locator('#issuesPanel .issues-body');
      assert.equal(await list.evaluate((node) => node.scrollHeight > node.clientHeight), true);
      await list.hover();
      await page.mouse.wheel(0, 120);
      await page.waitForFunction(() => document.querySelector('#issuesPanel .issues-body').scrollTop > 0);
      assert.equal(await page.locator('#issuesPanel .issues-head').isVisible(), true);
    } finally {
      await page.setViewportSize(viewport);
    }
  });

  it('клик по замечанию выбирает объект, показывает его на холсте и подсвечивает', async () => {
    const entry = await firstTarget(app.page);
    assert.ok(entry, 'есть замечание с комнатой или предметом');
    await app.page.evaluate(() => { const v = window.__kepler.state.view; v.panX += 3000; v.panY -= 2000; });
    await app.page.click(`#issuesPanel [data-issue-id="${entry.id}"] [data-goto]`);
    const got = await app.page.evaluate(() => ({ sel: window.__kepler.state.selection, flash: window.__kepler.state.flash }));
    assert.equal(got.sel?.type, entry.target.type);
    assert.equal(got.sel?.id, entry.target.id);
    assert.ok(got.flash?.rects?.length, 'подсветка места');
    // Центр объекта остаётся на видимой части холста слева от шторки.
    const pos = await app.page.evaluate((f) => {
      const c = document.getElementById('canvas').getBoundingClientRect();
      const p = document.getElementById('issuesPanel').getBoundingClientRect();
      const s = window.__kepler.planToScreen(f.x + f.w / 2, f.y + f.h / 2);
      return { x: s.x + c.left, y: s.y + c.top, c: { l: c.left, t: c.top, b: c.bottom }, panelLeft: p.left };
    }, entry.focus);
    assert.ok(pos.x > pos.c.l && pos.x < pos.panelLeft, `x ${pos.x} вне ${pos.c.l}…${pos.panelLeft}`);
    assert.ok(pos.y > pos.c.t && pos.y < pos.c.b, `y ${pos.y}`);
    assert.equal(await app.page.isVisible('#issuesPanel'), true);
    assert.match(await app.page.getAttribute(`#issuesPanel [data-issue-id="${entry.id}"]`, 'class'), /selected/);
    assert.equal(await app.page.evaluate(() => window.__kepler.state.modeName), 'plan');
  });

  it('список обновляется при правке; клик вне и Esc закрывают шторку', async () => {
    const entry = await firstTarget(app.page);
    if (entry.target.type === 'room') await app.page.evaluate((id) => window.__kepler.selectRoom(id), entry.target.id);
    const before = await issuesState(app.page);
    await app.page.locator('#canvas').focus().catch(() => {});
    await app.page.keyboard.press('Delete');
    await app.page.waitForFunction((ids) => JSON.stringify(window.__kepler.state.issues.groups.flatMap((g) => g.items.map((i) => i.id))) !== JSON.stringify(ids), before.ids);
    const after = await issuesState(app.page);
    assert.deepEqual(await domIds(app.page), after.ids, 'панель следует за расчётом');
    assert.equal((await app.page.textContent('#issuesCount')).trim(), String(after.count));
    assert.equal(await app.page.isVisible('#issuesCount'), after.count > 0);
    assert.equal(await app.page.isVisible('#issuesPanel'), true, 'правка не закрывает панель');
    await app.page.keyboard.press('Control+z');
    await app.page.click('.brand');
    assert.equal(await app.page.isVisible('#issuesPanel'), false);
    await app.page.click('#issuesBtn');
    assert.equal(await app.page.isVisible('#issuesPanel'), true);
    await app.page.keyboard.press('Escape');
    assert.equal(await app.page.isVisible('#issuesPanel'), false);
    assert.equal(await app.page.getAttribute('#issuesBtn', 'aria-expanded'), 'false');
  });

  it('замена проекта сразу убирает чужие нормы и бейдж, не дожидаясь idle', async () => {
    const result = await app.page.evaluate(async () => {
      const { createRoom } = await import('./core/model.js');
      const { flushAnalytics, mutate } = await import('./ui/store.js');
      const state = window.__kepler.state;
      window.__kepler.newProject();
      mutate(() => { state.project.rooms.push(createRoom('living', 0, 0, 4000, 4000)); });
      flushAnalytics();
      const before = state.issues?.count || 0;
      window.__kepler.newProject();
      return {
        before,
        rooms: state.project.rooms.length,
        issues: state.issues,
        norms: state.norms,
        dirty: state.analytics?.dirty,
        badgeHidden: document.getElementById('issuesCount')?.hidden,
      };
    });
    assert.ok(result.before > 0, 'у помещения без входа был готовый снимок замечаний');
    assert.equal(result.rooms, 0);
    assert.equal(result.dirty, true, 'новый снимок ещё будет собран в idle');
    assert.equal(result.issues, null);
    assert.equal(result.norms, null);
    assert.equal(result.badgeHidden, true);
  });

  it('без ошибок в консоли', () => { assert.deepEqual(app.errors, []); });
});

describe('замечания: группы и «Скрыть»', () => {
  let app;
  before(async () => { app = await startApp(); await openWithIssue(app.page); });
  after(async () => { await app?.close(); });
  const k = (page) => page.evaluate(() => {
    const s = window.__kepler.state.issues;
    return {
      count: s.count, summary: s.summary, hidden: s.hidden.map((i) => i.id),
      dismissed: window.__kepler.state.project.settings.dismissedIssues || [],
    };
  });
  const areaId = (page) => page.evaluate(() => window.__kepler.state.issues.groups.flatMap((g) => g.items)
    .find((i) => i.id.startsWith('area:') || i.id.startsWith('width:'))?.id || null);
  const badge = async (page) => ((await page.isVisible('#issuesCount')) ? Number((await page.textContent('#issuesCount')).trim()) : 0);

  it('умолчание: в рабочем плане включена только геометрия', async () => {
    const s = await k(app.page);
    assert.deepEqual(s.summary.filter((g) => g.enabled).map((g) => g.id), ['geometry']);
    const on = s.summary.filter((g) => g.enabled).reduce((n, g) => n + g.count, 0);
    assert.equal(s.count, on);
    assert.equal(await badge(app.page), s.count);
    await app.page.click('#issuesBtn');
    const chips = await app.page.$$eval('#issuesPanel [data-issue-group]', (ns) => ns.map((n) => [n.dataset.issueGroup, n.getAttribute('aria-pressed'), n.textContent]));
    assert.equal(chips.length, 7); // + «Эргономика» (по режиму, выключена)
    assert.deepEqual(chips.find((c) => c[0] === 'ergo').slice(1), ['false', 'Эргономика выкл']);
    assert.deepEqual(chips.find((c) => c[0] === 'norms').slice(1), ['false', 'Нормы выкл']);
    assert.match(chips.find((c) => c[0] === 'geometry')[2], /^Геометрия \d+$/);
    assert.equal(await app.page.$('#issuesPanel [data-group="norms"]'), null, 'выключенной группы нет в списке');
  });

  it('тап по группе включает её: бейдж растёт, выбор в localStorage', async () => {
    const before = await k(app.page);
    const dormant = before.summary.find((g) => g.id === 'norms');
    assert.equal(dormant.count, 0, 'выключенная аналитика не считается в фоне');
    assert.equal(dormant.computed, false);
    await app.page.click('#issuesPanel [data-issue-group="norms"]');
    const after = await k(app.page);
    const norms = after.summary.find((g) => g.id === 'norms').count;
    assert.ok(norms > 0, 'после включения найдено замечание о площади');
    assert.equal(after.count, before.count + norms);
    assert.equal(await badge(app.page), after.count);
    assert.equal(await app.page.getAttribute('#issuesPanel [data-issue-group="norms"]', 'aria-pressed'), 'true');
    assert.ok(JSON.parse(await app.page.evaluate(() => localStorage.getItem('kepler-issues-groups'))).includes('norms'));
    assert.equal(await app.page.isVisible('#issuesPanel'), true, 'панель не закрылась');
  });

  it('«✕» скрывает замечание; «Скрытые (N)» → «Вернуть»; отмена работает', async () => {
    const id = await areaId(app.page);
    const before = await k(app.page);
    await app.page.click(`#issuesPanel [data-dismiss="${id}"]`);
    let s = await k(app.page);
    assert.equal(s.count, before.count - 1);
    assert.deepEqual(s.hidden, [id]);
    assert.deepEqual(s.dismissed, [id], 'в проекте');
    assert.equal(await app.page.$(`#issuesPanel [data-issue-id="${id}"]`), null);
    assert.match(await app.page.textContent('#issuesPanel [data-hidden-toggle]'), /Скрытые \(1\)/);
    await app.page.keyboard.press('Control+z');
    await app.page.waitForFunction(() => window.__kepler.state.issues && !window.__kepler.state.issues.hidden.length);
    await app.page.keyboard.press('Control+Shift+z');
    await app.page.waitForFunction(() => window.__kepler.state.issues?.hidden.length === 1);
    s = await k(app.page);
    assert.equal(s.count, before.count - 1);
  });

  it('после перезагрузки: группы и скрытые на месте; «Вернуть» возвращает', async () => {
    const id = (await k(app.page)).hidden[0];
    await app.page.evaluate(async () => { (await import('./ui/store.js')).flushAutosave(); });
    await app.page.reload();
    await app.page.waitForFunction(() => Boolean(window.__kepler) && window.__kepler.state.project.rooms?.length > 0 && window.__kepler.state.issues);
    let s = await k(app.page);
    assert.deepEqual(s.hidden, [id]);
    assert.ok(s.summary.find((g) => g.id === 'norms').enabled);
    await app.page.click('#issuesBtn');
    await app.page.click('#issuesPanel [data-hidden-toggle]');
    await app.page.click(`#issuesPanel [data-hidden-id="${id}"] [data-restore]`);
    s = await k(app.page);
    assert.deepEqual(s.hidden, []);
    assert.deepEqual(s.dismissed, []);
    assert.ok(await app.page.$(`#issuesPanel [data-issue-id="${id}"]`), 'замечание снова в списке');
  });

  it('все группы выключены — спокойная кнопка и «Замечаний нет (включено групп: 0 из 7)»', async () => {
    for (const g of (await k(app.page)).summary.filter((x) => x.enabled)) {
      await app.page.click(`#issuesPanel [data-issue-group="${g.id}"]`);
    }
    assert.equal((await k(app.page)).count, 0);
    assert.equal(await app.page.isVisible('#issuesCount'), false);
    assert.doesNotMatch(await app.page.getAttribute('#issuesBtn', 'class'), /\bok\b/, 'выключенные проверки не дают зелёного результата');
    assert.match(await app.page.textContent('.issues-coverage'), /Проверяется групп: 0 из 7/);
    assert.match(await app.page.textContent('#issuesPanel'), /Замечаний нет \(включено групп: 0 из 7\)/);
    assert.match(await app.page.getAttribute('#issuesBtn', 'aria-label'), /включено групп: 0 из 7/);
  });

  it('без ошибок в консоли', () => { assert.deepEqual(app.errors, []); });
});

describe('замечания на телефоне', () => {
  let app;
  before(async () => { app = await startApp({ mobile: true, issueGroups: 'all' }); await openWithIssue(app.page); });
  after(async () => { await app?.close(); });

  it('кнопка видна; панель — нижний лист над панелью кнопок; переход закрывает лист', async () => {
    const vp = app.page.viewportSize();
    const btn = await app.page.locator('#issuesBtn').boundingBox();
    assert.ok(btn && btn.x >= 0 && btn.y >= 0 && btn.x + btn.width <= vp.width && btn.y + btn.height <= vp.height, 'кнопка в экране');
    await app.page.locator('#issuesBtn').tap();
    assert.equal(await app.page.isVisible('#issuesPanel'), true);
    const sheet = await app.page.locator('#issuesPanel').boundingBox();
    const bar = await app.page.locator('#mobileBar').boundingBox();
    assert.ok(Math.abs(sheet.x) < 1 && Math.abs(sheet.width - vp.width) < 2, 'во всю ширину');
    assert.ok(sheet.y + sheet.height <= bar.y + 1, 'над панелью кнопок');
    // Переключатель группы — тапом; лист остаётся открытым, чипы в экране.
    const chip = '#issuesPanel [data-issue-group="insolation"]';
    const cb = await app.page.locator(chip).boundingBox();
    assert.ok(cb.x >= 0 && cb.x + cb.width <= vp.width, 'чип в экране');
    await app.page.locator(chip).tap();
    assert.equal(await app.page.getAttribute(chip, 'aria-pressed'), 'false');
    await app.page.locator(chip).tap();
    assert.equal(await app.page.getAttribute(chip, 'aria-pressed'), 'true');
    assert.equal(await app.page.isVisible('#issuesPanel'), true);
    const entry = await firstTarget(app.page);
    await app.page.locator(`#issuesPanel [data-issue-id="${entry.id}"] [data-goto]`).tap();
    const sel = await app.page.evaluate(() => window.__kepler.state.selection);
    assert.equal(sel?.type, entry.target.type);
    assert.equal(sel?.id, entry.target.id);
    assert.equal(await app.page.isVisible('#issuesPanel'), false, 'лист закрылся — объект виден');
  });

  it('без ошибок в консоли', () => { assert.deepEqual(app.errors, []); });
});
