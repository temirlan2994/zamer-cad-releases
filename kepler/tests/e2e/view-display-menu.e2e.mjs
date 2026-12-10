import {it} from 'node:test';
import assert from 'node:assert/strict';
import { openNew, openSample, setPlanDimensions, startApp, zoomToItems } from './helpers.mjs';

for(const mobile of [false,true])it(`${mobile?'телефон':'компьютер'}: отображение в верхней строке, настройки своего вида и закрытие меню`,async()=>{
  const app=await startApp(mobile?{mobile:true}:{width:1600,height:900});const {page}=app;
  try{
    await openSample(page);
    await page.waitForSelector('#viewAppearanceToggle:not([hidden])');
    assert.equal(await page.locator('#propsBody [data-sec="display"]').count(),0);
    assert.equal(await page.getByRole('button',{name:'Размеры',exact:true}).count(),0);
    if(!mobile){
      const [button,props,canvas]=await Promise.all(['#viewAppearanceToggle','.props','#canvas'].map(selector=>page.locator(selector).boundingBox()));
      assert.ok(button.x+button.width<=props.x && button.y+button.height<=canvas.y,'display button is above the canvas, before properties');
    }
    const room=await page.evaluate(()=>window.__kepler.state.project.rooms[0].id);
    await page.evaluate(id=>window.__kepler.selectRoom(id),room);
    const selection=await page.evaluate(()=>JSON.stringify(window.__kepler.state.selection));
    await page.click('#viewAppearanceToggle');
    const appearance=page.getByRole('dialog',{name:'Отображение'});
    assert.equal(await appearance.isVisible(),true);
    const dimensions=appearance.getByRole('radiogroup',{name:'Размеры'});
    assert.equal(await dimensions.count(),1);
    const [shadowBox,dimensionsBox]=await Promise.all([appearance.locator('#viewsShadowSettings').boundingBox(),dimensions.boundingBox()]);
    assert.ok(dimensionsBox.y>=shadowBox.y+shadowBox.height,'размеры находятся под тенями');
    assert.equal(await page.locator('#viewsDimOuter, #dimModeBtn').count(),0);
    assert.deepEqual(await dimensions.locator('.views-icon-title').allTextContents(),['Все','Минимум','Скрыть']);
    assert.equal(await dimensions.locator('svg').count(),3);
    const [nameBox,iconBox]=await Promise.all([dimensions.locator('.views-icon-title').first().boundingBox(),dimensions.locator('svg').first().boundingBox()]);
    assert.ok(nameBox.y+nameBox.height<=iconBox.y,'названия находятся над иконками');
    const hide=dimensions.getByRole('radio',{name:'Скрыть'});
    await hide.click();
    assert.equal(await hide.isChecked(),true);
    if(!mobile){
      await hide.press('ArrowLeft');
      const minimum=dimensions.getByRole('radio',{name:'Минимум'});
      assert.equal(await minimum.isChecked(),true);
      assert.equal(await minimum.evaluate(input=>input===document.activeElement),true);
      await hide.click();
    }
    const rooms=appearance.getByRole('radiogroup',{name:'Помещения'});
    assert.deepEqual(await rooms.locator('.views-icon-title').allTextContents(),['Цветные','Серые']);
    assert.equal(await rooms.locator('svg').count(),2);
    assert.equal(await appearance.getByRole('radiogroup',{name:'Свет'}).count(),0);
    assert.equal(await appearance.getByRole('checkbox',{name:'Тень дома по солнцу'}).count(),0);
    const shadow=appearance.getByRole('radiogroup',{name:'Тень',exact:true});
    assert.equal(await shadow.locator('svg').count(),2);
    assert.deepEqual(await shadow.locator('.views-icon-title').allTextContents(),['Показать','Скрыть']);
    const showShadow=shadow.getByRole('radio',{name:'Показать'});
    const hideShadow=shadow.getByRole('radio',{name:'Скрыть'});
    assert.equal(await appearance.locator('label[for="viewsShadowLength"] svg').isVisible(),true);
    assert.equal(await page.locator('#propsBody input[name="viewsShadows"]').count(),0);
    await hideShadow.click();
    assert.equal(await hideShadow.isChecked(),true);
    assert.equal(await page.locator('#viewsShadowLength').count(),0,'shadow options hide when shadows are off');
    if(mobile) await showShadow.click();
    else await hideShadow.press('ArrowLeft');
    assert.equal(await showShadow.isChecked(),true);
    await page.locator('#viewsShadowLength').focus();await page.keyboard.press('End');
    if(!mobile){
      const slider=await page.locator('#viewsShadowLength').elementHandle();
      const box=await slider.boundingBox();
      await page.mouse.move(box.x+box.width-8,box.y+box.height/2);await page.mouse.down();
      await page.mouse.move(box.x+8,box.y+box.height/2,{steps:8});
      assert.equal(await page.inputValue('#viewsShadowLength'),'0');
      await page.mouse.move(box.x+box.width-8,box.y+box.height/2,{steps:8});await page.mouse.up();
      assert.equal(await slider.evaluate(node=>node.isConnected),true,'slider stays under the pointer during live updates');
      assert.equal(await page.inputValue('#viewsShadowLength'),'2');
    }
    await rooms.getByRole('radio',{name:'Серые'}).click();
    const id=await page.evaluate(()=>`plan:${window.__kepler.state.project.activeLevel}`);
    assert.equal(await page.evaluate(id=>window.__kepler.state.project.viewDisplay[id].rooms,id),'gray');
    assert.equal(await page.evaluate(id=>window.__kepler.state.project.viewDisplay[id].length,id),'long');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__kepler.state.selection)),selection,'view settings preserve object selection');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#viewAppearanceMenu').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'viewAppearanceToggle');
    await page.click('#modeSiteBtn');await page.click('#viewAppearanceToggle');
    assert.equal(await dimensions.getByRole('radio',{name:'Минимум'}).isChecked(),true,'site has its own annotation preference');
    assert.equal(await page.isChecked('input[name="viewsRooms"][value="color"]'),true);
    await page.click('#viewAppearanceClose');
    assert.equal(await page.locator('#viewAppearanceMenu').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.evaluate(async()=> (await import('./ui/props-views.js')).openView('landscape'));
    await page.click('#viewAppearanceToggle');
    await dimensions.getByRole('radio',{name:'Все',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.viewDisplay.landscape.annotations),'all');
    await page.click('#viewAppearanceClose');
    await page.click('#view3dBtn');
    await page.waitForSelector('#viewAppearanceToggle[hidden]',{state:'attached'});
    assert.equal(await page.locator('#viewAppearanceToggle').isVisible(),false);
    await page.click('#modePlanBtn');
    await page.waitForSelector('#viewAppearanceToggle:not([hidden])');
    if(!mobile){
      await page.click('#modePlanBtn');await page.click('#wallToolBtn');await page.click('#viewAppearanceToggle');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(()=>window.__kepler.state.tool?.kind),'wall','Escape closes settings without cancelling the tool');
    }
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});

it('слой мебели скрывает предмет и его размеры, возвращает по кнопке и сохраняет предмет в проекте', async () => {
  const app = await startApp({ width: 1440, height: 900 });
  try {
    const { page } = app;
    await openNew(page);
    const id = await page.evaluate(async () => {
      const { createItem, createRoom } = await import('./core/model.js');
      const { mutate } = await import('./ui/store.js');
      const { project } = window.__kepler.state;
      const table = createItem('table', 1800, 2200, 1200, 750);
      mutate(() => { project.rooms.push(createRoom('living', 0, 0, 6000, 4400)); project.items.push(table); });
      return table.id;
    });
    await zoomToItems(page, 0.1, [id]);
    await setPlanDimensions(page, 'all');
    const inspect = () => page.evaluate(async () => {
      const { renderer } = await import('./ui/dom.js');
      const { hitItem } = await import('./ui/hit.js');
      const { state, planToScreen } = window.__kepler;
      const canvas = document.getElementById('canvas');
      const ctx = canvas.getContext('2d');
      const labels = [];
      const fillText = ctx.fillText;
      ctx.fillText = function (text, ...args) { labels.push(text); fillText.call(this, text, ...args); };
      try { renderer.draw(state); } finally { ctx.fillText = fillText; }
      const dpr = canvas.width / canvas.clientWidth;
      const p = planToScreen(1980, 2310);
      return { fill: Array.from(ctx.getImageData(Math.round(p.x * dpr), Math.round(p.y * dpr), 1, 1).data),
        labels, hit: hitItem({ x: 1800, y: 2200 })?.id, count: state.project.items.length, selection: state.selection };
    });
    await page.evaluate(id => window.__kepler.select({ type: 'item', id }), id);
    await page.click('#viewAppearanceToggle');
    const furniture = page.getByRole('radiogroup', { name: 'Мебель' });
    const show = furniture.getByRole('radio', { name: 'Показать' });
    const hide = furniture.getByRole('radio', { name: 'Скрыть' });
    assert.ok(await show.isChecked());
    const shown = await inspect();
    assert.ok(shown.labels.includes('1200 × 750'));
    assert.equal(shown.hit, id);
    await hide.click();
    assert.ok(await hide.isChecked());
    const hidden = await inspect();
    assert.notDeepEqual(hidden.fill, shown.fill);
    assert.ok(!hidden.labels.includes('1200 × 750'));
    assert.equal(hidden.hit, undefined);
    assert.equal(hidden.count, 1);
    assert.equal(hidden.selection, null);
    await show.click();
    assert.ok(await show.isChecked());
    const restored = await inspect();
    assert.deepEqual(restored.fill, shown.fill);
    assert.ok(restored.labels.includes('1200 × 750'));
    assert.equal(restored.hit, id);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

it('три режима размеров различаются на плане с мебелью, окном и дверью', async () => {
  const app = await startApp({ width: 1500, height: 900 });
  try {
    const { page } = app;
    await openNew(page);
    await page.evaluate(async () => {
      const { createItem, createOpening, createRoom } = await import('./core/model.js');
      const { mutate } = await import('./ui/store.js');
      const { project } = window.__kepler.state;
      const room = createRoom('living', 0, 0, 6400, 4200);
      const bedroom = createRoom('bedroom', 6500, 0, 3000, 4200);
      mutate(() => {
        project.rooms.push(room, bedroom);
        project.openings.push(
          createOpening('window', room.id, 0, 2600, 1750),
          createOpening('door', room.id, 2, 5200, 950),
          createOpening('door', room.id, 1, 2850, 850),
        );
        project.items.push(createItem('table', 1850, 2300, 1200, 700), createItem('sofa', 4500, 2300, 1400, 900));
      });
    });
    const readLabels = () => page.evaluate(async () => {
      const { createRenderer } = await import('./render.js');
      const { project, modeName } = window.__kepler.state;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const labels = [];
      ctx.fillText = (text, x, y) => {
        const position = ctx.getTransform().transformPoint({ x, y });
        labels.push({ text, x: position.x, y: position.y, color: ctx.fillStyle });
      };
      createRenderer(canvas).draw({ project, modeName, view: { scale: 0.1, panX: 200, panY: 200 } },
        { width: 1400, height: 900, dpr: 1, site: false });
      return labels;
    });
    const architecture = ['10000', '4700', '6400', '4200', '1750', '950', '2425', '850', '925'];
    const furniture = ['1200 × 700', '1400 × 900', '1350', '1250'];
    const checkOpenings = (labels) => {
      const get = (value) => labels.filter(({ text }) => text === value);
      assert.equal(get('1750').length, 1, 'одно измерение окна');
      assert.equal(get('950').length, 1, 'одно измерение наружной двери');
      assert.ok(get('1750')[0].y < 175, 'окно измеряется за наружной гранью верхней стены');
      assert.ok(get('950')[0].y > 645, 'наружная дверь измеряется снаружи нижней стены');
      for (const value of ['2425', '850', '925']) assert.equal(get(value).length, 1, value);
      const chain = ['2425', '850', '925'].map((value) => get(value)[0]);
      assert.ok(chain.every(({ x }) => x > 850 && x < 905), 'цепочка на стороне примыкающей комнаты');
      assert.ok(chain[0].y < chain[1].y && chain[1].y < chain[2].y, 'размеры идут от угла через дверной проём');
    };

    await setPlanDimensions(page, 'all');
    const all = await readLabels();
    for (const label of [...architecture, ...furniture]) assert.ok(all.some(({ text }) => text === label), label);
    const furnitureGap = all.filter(({ text }) => text === '1350');
    assert.equal(furnitureGap.length, 1);
    assert.equal(furnitureGap[0].color, all.find(({ text }) => text === '1750').color);
    checkOpenings(all);

    await setPlanDimensions(page, 'auto');
    const minimum = await readLabels();
    for (const label of architecture) assert.ok(minimum.some(({ text }) => text === label), label);
    for (const label of furniture) assert.ok(!minimum.some(({ text }) => text === label), label);
    checkOpenings(minimum);
    assert.ok(minimum.find(({ text }) => text === '1750').y > all.find(({ text }) => text === '1750').y);

    await setPlanDimensions(page, 'none');
    const hidden = (await readLabels()).map(({ text }) => text);
    for (const label of [...architecture, ...furniture]) assert.ok(!hidden.includes(label), label);
    assert.ok(hidden.includes('Гостиная'));
  } finally { await app.close(); }
});

it('габарит мебели по центру, встречный зазор показан один раз и исчезает при отдалении', async () => {
  const app = await startApp();
  try {
    const { page } = app;
    await openNew(page);
    await page.evaluate(async () => {
      const { createItem, createRoom } = await import('./core/model.js');
      const { withDefaultComp } = await import('./core/composite.js');
      const { mutate } = await import('./ui/store.js');
      const { project } = window.__kepler.state;
      mutate(() => {
        project.rooms.push(createRoom('living', 0, 0, 9000, 6600));
        project.items.push(withDefaultComp(createItem('sofa-corner', 2000, 3000)),
          withDefaultComp(createItem('sofa-corner', 5750, 2700)));
      });
    });
    await setPlanDimensions(page, 'all');

    const draw = (scale, select = false) => page.evaluate(async ({ scale, select }) => {
      const { createRenderer } = await import('./render.js');
      const { tempDimensions } = await import('./core/temp-dims.js');
      const { project, modeName } = window.__kepler.state;
      const [first, second] = project.items;
      const forward = tempDimensions(project, first).find((dim) => dim.targetId === second.id);
      const backward = tempDimensions(project, second).find((dim) => dim.targetId === first.id);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const labels = [];
      ctx.fillText = (text, x, y) => {
        const point = ctx.getTransform().transformPoint({ x, y });
        labels.push({ text, x: point.x, y: point.y, color: ctx.fillStyle, alpha: ctx.globalAlpha, baseline: ctx.textBaseline });
      };
      const lineTo = ctx.lineTo.bind(ctx);
      let lines = 0;
      ctx.lineTo = (x, y) => {
        for (const gap of [forward, backward]) {
          const end = Math.max(gap.from.x, gap.to.x) * scale + 200 + 6;
          const start = Math.min(gap.from.x, gap.to.x) * scale + 200 - 6;
          if (Math.abs(y - (gap.from.y * scale + 200)) < 0.001 &&
              (Math.abs(x - end) < 0.001 || Math.abs(x - start) < 0.001)) lines += 1;
        }
        lineTo(x, y);
      };
      const state = { project, modeName, view: { scale, panX: 200, panY: 200 },
        selection: select ? { type: 'item', id: first.id } : null };
      createRenderer(canvas).draw(state, { width: 1600, height: 1200, dpr: 1, site: false });
      return { labels, lines, editable: state._tempDimsUI?.dims, gapY: [forward.from.y, backward.from.y] };
    }, { scale, select });

    const near = await draw(0.14);
    assert.notEqual(...near.gapY, 'встречные замеры попадают на разные модули дивана');
    assert.equal(near.labels.filter(({ text }) => text === '350').length, 1);
    assert.equal(near.lines, 1);
    const [size] = near.labels.filter(({ text }) => text === '3400 × 2400');
    const roomSize = near.labels.find(({ text }) => text === '9000');
    assert.deepEqual(size, { text: '3400 × 2400', x: 480, y: 620, color: roomSize.color, alpha: roomSize.alpha, baseline: 'middle' });

    const selected = await draw(0.14, true);
    assert.equal(selected.labels.filter(({ text }) => text === '350').length, 1);
    assert.ok(selected.editable.some(({ value }) => value === 350));
    assert.deepEqual(selected.labels.find(({ text }) => text === '3400 × 2400'), size);
    const distant = await draw(0.05);
    assert.equal(distant.lines, 0);
    assert.ok(!distant.labels.some(({ text }) => text === '350'));
    assert.ok(distant.labels.some(({ text }) => text === '9500'), 'общий габарит сохраняется');
    const distantSelected = await draw(0.05, true);
    assert.ok(!distantSelected.editable.some(({ value }) => value === 350));
    assert.equal((await draw(0.14)).lines, 1);
  } finally { await app.close(); }
});

it('наружные размеры в старом проекте привязаны к внешнему углу стены', async () => {
  const app = await startApp();
  try {
    const { legacySetting, labels, witnessStarts } = await app.page.evaluate(async () => {
      const { createProject, createRoom, deserializeProject, serializeProject } = await import('./core/model.js');
      const { createRenderer } = await import('./render.js');
      const saved = createProject();
      saved.settings.dimOuter = false;
      saved.settings.exterior = 250;
      saved.rooms.push(createRoom('living', 0, 0, 5000, 4000));
      const project = deserializeProject(serializeProject(saved));
      const canvas = document.createElement('canvas');
      const labels = [];
      const witnessStarts = [];
      const ctx = canvas.getContext('2d');
      const moveTo = ctx.moveTo.bind(ctx);
      ctx.fillText = (label) => labels.push(label);
      ctx.moveTo = (x, y) => {
        if (Math.abs(ctx.globalAlpha - 0.3) < 0.001) witnessStarts.push([x, y]);
        moveTo(x, y);
      };
      createRenderer(canvas).draw({
        modeName: 'plan', project, view: { scale: 0.1, panX: 200, panY: 200 },
      }, { width: 1000, height: 800, dpr: 1, print: true, site: false });
      return { legacySetting: Object.hasOwn(project.settings, 'dimOuter'), labels, witnessStarts };
    });
    assert.equal(legacySetting, false);
    for (const label of ['5000', '4000', '5500', '4500']) assert.ok(labels.includes(label), label);
    for (const label of ['5250', '4250']) assert.ok(!labels.includes(label), label);
    assert.equal(witnessStarts.filter(([x, y]) => x === 725 && y === 175).length, 2, 'обе выноски идут от внешнего угла');
  } finally { await app.close(); }
});
