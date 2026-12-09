// Временные размеры выбранной мебели (как в Revit): от предмета до стен и
// соседней мебели; клик по подписи — ввод расстояния, предмет сдвигается.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { settleView, startApp, openNew, setPlanDimensions, zoomToItems } from './helpers.mjs';

// Комната 5×4 м, стол 1200×800 в (1500, 2000), диван справа 1000×800 в (3700, 2000).
async function scene(page) {
  return page.evaluate(async () => {
    const m = await import('./core/model.js');
    const s = await import('./ui/store.js');
    const k = window.__kepler.state;
    const table = m.createItem('table', 1500, 2000, 1200, 800);
    const sofa = m.createItem('sofa', 3700, 2000, 1000, 800);
    s.mutate(() => {
      k.project.rooms.push(m.createRoom('living', 0, 0, 5000, 4000));
      k.project.items.push(table, sofa);
    });
    window.__kepler.fitView();
    return { table: table.id, sofa: sofa.id };
  });
}
const canvasBox = (page) => page.$('#canvas').then((c) => c.boundingBox());
async function planToClient(page, x, y) {
  // Панель выделения сдвигает холст; вид компенсирует это на следующем кадре.
  await settleView(page);
  const box = await canvasBox(page);
  const s = await page.evaluate(([px, py]) => window.__kepler.planToScreen(px, py), [x, y]);
  return { x: box.x + s.x, y: box.y + s.y };
}
const dims = (page) => page.evaluate(() => {
  const ui = window.__kepler.state._tempDimsUI;
  return ui ? Object.fromEntries(ui.dims.map((d) => [d.dir, { value: Math.round(d.value), x: d.x, y: d.y, box: d.box }])) : null;
});
const tableX = (page, id) => page.evaluate((tid) => window.__kepler.state.project.items.find((i) => i.id === tid).x, id);

it('стена, нарисованная через W, останавливает размер до мебели за ней; ввод и Undo', async () => {
  const app = await startApp({width:1400,height:900}); const {page} = app;
  try {
    await openNew(page);
    await setPlanDimensions(page, 'all');
    const id = await page.evaluate(async () => {
      const {createRoom,createItem} = await import('./core/model.js');
      const {mutate} = await import('./ui/store.js');
      const s = window.__kepler.state;
      const table = createItem('table',3000,2500,1200,800);
      mutate(() => {
        s.project.settings.partition = 200;
        s.project.rooms.push(createRoom('living',0,0,6000,5000));
        s.project.items.push(table,createItem('chair',800,2500,400,400));
      });
      window.__kepler.fitView();
      return table.id;
    });
    await page.keyboard.press('w');
    await page.waitForFunction(() => window.__kepler.state.tool?.kind === 'wall');
    for (const y of [800,4200]) {
      const at = await planToClient(page,1500,y); await page.mouse.click(at.x,at.y);
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__kepler.state.project.walls.length === 1);
    await zoomToItems(page,0.12,[id]);
    const at = await planToClient(page,3000,2500); await page.mouse.click(at.x,at.y);
    await page.waitForFunction(() => window.__kepler.state._tempDimsUI?.dims.some(d=>d.dir==='left' && Math.round(d.value)===800));
    const d = await dims(page), box = await canvasBox(page);
    await page.mouse.click(box.x+d.left.x,box.y+d.left.y);
    assert.equal(await page.inputValue('#dimInputField'),'800');
    await page.fill('#dimInputField','500'); await page.press('#dimInputField','Enter');
    await page.waitForFunction((id) => window.__kepler.state.project.items.find(i=>i.id===id).x===2700,id);
    await settleView(page); // Dimension labels refresh on the next canvas frame.
    assert.equal((await dims(page)).left.value,500);
    await page.keyboard.press('Control+z');
    assert.equal(await tableX(page,id),3000);
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => window.__kepler.state.project.walls.length===0);
    const empty = await planToClient(page,5500,4500); await page.mouse.click(empty.x,empty.y);
    const again = await planToClient(page,3000,2500); await page.mouse.click(again.x,again.y);
    await page.waitForFunction(() => window.__kepler.state._tempDimsUI?.dims.some(d=>d.dir==='left' && Math.round(d.value)===1400));
    assert.equal(await page.evaluate(() => window.__kepler.state.project.walls.length),0);
    assert.deepEqual(app.errors,[]);
  } finally { await app.close(); }
});

describe('временные размеры мебели (мышь)', () => {
  let app; let ids;
  before(async () => {
    app = await startApp({ width: 1400, height: 900 });
    await openNew(app.page);
    await setPlanDimensions(app.page, 'all');
    ids = await scene(app.page);
  });
  after(async () => { await app?.close(); });

  it('выбранный стол: размеры до стен и дивана', async () => {
    const p = await planToClient(app.page, 1500, 2000);
    await app.page.mouse.click(p.x, p.y);
    await app.page.waitForTimeout(80);
    const d = await dims(app.page);
    assert.deepEqual(
      Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.value])),
      { left: 900, right: 1100, up: 1600, down: 1600 },
    );
  });

  it('клик по подписи → ввод 500 → стол сдвинут, противоположный размер пересчитан; Undo', async () => {
    const box = await canvasBox(app.page);
    const d = await dims(app.page);
    await app.page.mouse.click(box.x + d.left.x, box.y + d.left.y);
    assert.equal(await app.page.isVisible('#dimInput'), true);
    assert.equal(await app.page.inputValue('#dimInputField'), '900');
    await app.page.fill('#dimInputField', '500');
    await app.page.press('#dimInputField', 'Enter');
    await app.page.waitForTimeout(80);
    assert.equal(await app.page.isVisible('#dimInput'), false);
    assert.equal(await tableX(app.page, ids.table), 1100);
    const after1 = await dims(app.page);
    assert.equal(after1.left.value, 500);
    assert.equal(after1.right.value, 1500);
    assert.equal(await app.page.evaluate(() => window.__kepler.state.selection?.type), 'item');
    await app.page.keyboard.press('Control+z');
    await app.page.waitForTimeout(80);
    assert.equal(await tableX(app.page, ids.table), 1500);
  });

  it('недопустимое расстояние — стол на месте, сообщение; Esc закрывает', async () => {
    const box = await canvasBox(app.page);
    const p = await planToClient(app.page, 1500, 2000);
    await app.page.mouse.click(box.x + 5, box.y + 5); // снять выбор
    await app.page.mouse.click(p.x, p.y);
    await app.page.waitForTimeout(80);
    const d = await dims(app.page);
    await app.page.mouse.click(box.x + d.right.x, box.y + d.right.y);
    await app.page.fill('#dimInputField', '2500'); // влево на 1400 > 900 до стены
    await app.page.press('#dimInputField', 'Enter');
    await app.page.waitForTimeout(80);
    assert.equal(await tableX(app.page, ids.table), 1500);
    assert.match(await app.page.textContent('#toast'), /стену/);
    assert.equal(await app.page.isVisible('#dimInput'), true, 'поле остаётся для исправления');
    await app.page.press('#dimInputField', 'Escape');
    assert.equal(await app.page.isVisible('#dimInput'), false);
    assert.equal(await tableX(app.page, ids.table), 1500);
  });

  it('перетаскивание — размеры обновляются вживую; в режиме поворота скрыты', async () => {
    const a = await planToClient(app.page, 1500, 2000);
    const b = await planToClient(app.page, 1800, 2000);
    await app.page.mouse.move(a.x, a.y);
    await app.page.mouse.down();
    await app.page.mouse.move((a.x + b.x) / 2, a.y);
    await app.page.mouse.move(b.x, b.y);
    const mid = await dims(app.page);
    await app.page.mouse.up();
    const x = await tableX(app.page, ids.table);
    assert.notEqual(x, 1500, 'стол сдвинут');
    assert.equal(mid.left.value, Math.round(x - 600), 'левый размер во время перетаскивания');
    // Повторный клик — режим поворота: временных размеров нет.
    const c = await planToClient(app.page, x, 2000);
    await app.page.mouse.click(c.x, c.y);
    await app.page.waitForTimeout(80);
    const mode = await app.page.evaluate(() => window.__kepler.state.itemHandle?.mode);
    assert.equal(mode, 'rotate');
    assert.equal(await dims(app.page), null);
    assert.deepEqual(app.errors, []);
  });
});

describe('временные размеры мебели (телефон)', () => {
  let app; let ids;
  before(async () => {
    app = await startApp({ mobile: true });
    await openNew(app.page);
    await setPlanDimensions(app.page, 'all');
    ids = await scene(app.page);
  });
  after(async () => { await app?.close(); });

  it('тап по столу, тап по подписи (цель ≥ 36 px), ✓ — стол сдвинут', async () => {
    // На узком экране вид дальше 1:45 — мебель не отвечает на касание: приближаем.
    await zoomToItems(app.page, 0.12, [ids.table]);
    const p =await planToClient(app.page, 1500, 2000);
    await app.page.touchscreen.tap(p.x, p.y);
    await app.page.waitForTimeout(120);
    const d = await dims(app.page);
    assert.ok(d?.up, 'размер вверх есть');
    assert.ok(d.up.box.w >= 36 && d.up.box.h >= 36, 'цель касания не меньше 36 px');
    const box = await canvasBox(app.page);
    // Касание у края цели (не по центру подписи) — тоже открывает поле.
    await app.page.touchscreen.tap(box.x + d.up.x, box.y + d.up.box.y + 3);
    await app.page.waitForTimeout(120);
    assert.equal(await app.page.isVisible('#dimInput'), true);
    await app.page.fill('#dimInputField', '1000');
    await app.page.tap('#dimInputOk');
    await app.page.waitForTimeout(80);
    assert.equal(await app.page.isVisible('#dimInput'), false);
    const y = await app.page.evaluate((tid) => window.__kepler.state.project.items.find((i) => i.id === tid).y, ids.table);
    assert.equal(y, 1400);
    assert.deepEqual(app.errors, []);
  });
});

describe('временные размеры кровати с тумбами', () => {
  let app;
  let ids;
  before(async () => {
    app = await startApp({ width: 1400, height: 900 });
    await openNew(app.page);
    await setPlanDimensions(app.page, 'all');
    ids = await app.page.evaluate(async () => {
      const { createRoom, createItem } = await import('./core/model.js');
      const { mutate } = await import('./ui/store.js');
      const { snapSettings } = await import('./ui/draw-snap-ui.js');
      const { state } = window.__kepler;
      const items = [
        createItem('bed-double', 3000, 2500, 1600, 2000),
        createItem('nightstand', 1800, 3250, 500, 500),
        createItem('nightstand', 4200, 3250, 500, 500),
      ];
      for (const item of items) item.group = 'bed-set';
      mutate(() => {
        state.project.rooms.push(createRoom('bedroom', 0, 0, 6000, 5000));
        state.project.items.push(...items);
      });
      snapSettings().guides = false;
      window.__kepler.fitView();
      return items.map((item) => item.id);
    });
    await zoomToItems(app.page, 0.12, ids);
  });
  after(async () => { await app?.close(); });
  const positions = () => app.page.evaluate((ids) => ids.map((id) => {
    const item = window.__kepler.state.project.items.find((item) => item.id === id);
    return { x: item.x, y: item.y };
  }), ids);

  it('клик по кровати выбирает комплект и показывает четыре расстояния до стен', async () => {
    const { page } = app;
    const at = await planToClient(page, 3000, 2500);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => window.__kepler.state._tempDimsUI?.itemIds?.length === 3);
    const d = await dims(page);
    assert.deepEqual(Object.fromEntries(Object.entries(d).map(([dir, dim]) => [dir, dim.value])), {
      left: 1550, right: 1550, up: 1500, down: 1500,
    });
  });

  it('при переносе кровати размеры обновляются вместе с рамкой группы', async () => {
    const { page } = app;
    const a = await planToClient(page, 3000, 2500);
    const b = await planToClient(page, 3400, 2700);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    const during = await dims(page);
    await page.mouse.up();
    const moved = await positions();
    assert.deepEqual(moved[0], { x: 3400, y: 2700 });
    assert.equal(during.left.value, 1950);
    assert.equal(during.right.value, 1150);
    assert.equal(during.up.value, 1700);
    assert.deepEqual(moved.slice(1), [{ x: 2200, y: 3450 }, { x: 4600, y: 3450 }]);
  });

  it('ввод расстояния сдвигает весь комплект, отмена возвращает все предметы', async () => {
    const { page } = app;
    const before = await positions();
    const d = await dims(page);
    const box = await canvasBox(page);
    await page.mouse.click(box.x + d.up.x, box.y + d.up.y);
    assert.equal(await page.isVisible('#dimInput'), true);
    await page.fill('#dimInputField', '800');
    await page.press('#dimInputField', 'Enter');
    await page.waitForFunction(() => window.__kepler.state._tempDimsUI?.dims.some((dim) => dim.dir === 'up' && Math.round(dim.value) === 800));
    assert.deepEqual(await positions(), before.map((p) => ({ x: p.x, y: p.y - 900 })));
    await page.keyboard.press('Control+z');
    assert.deepEqual(await positions(), before);
    assert.deepEqual(app.errors, []);
  });
});
