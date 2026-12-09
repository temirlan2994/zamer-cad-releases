import {it} from 'node:test';
import assert from 'node:assert/strict';
import {startApp,openSample} from './helpers.mjs';

for(const mobile of [false,true])it(`${mobile?'телефон':'компьютер'}: отображение в верхней строке, настройки своего вида и закрытие меню`,async()=>{
  const app=await startApp(mobile?{mobile:true}:{width:1600,height:900});const {page}=app;
  try{
    await openSample(page);
    await page.waitForSelector('#viewDisplayToggle:not([hidden])');
    assert.equal(await page.locator('#propsBody [data-sec="display"]').count(),0);
    if(!mobile){
      const [button,props,canvas]=await Promise.all(['#viewDisplayToggle','.props','#canvas'].map(selector=>page.locator(selector).boundingBox()));
      assert.ok(button.x+button.width<=props.x && button.y+button.height<=canvas.y,'display button is above the canvas, before properties');
    }
    const room=await page.evaluate(()=>window.__kepler.state.project.rooms[0].id);
    await page.evaluate(id=>window.__kepler.selectRoom(id),room);
    const selection=await page.evaluate(()=>JSON.stringify(window.__kepler.state.selection));
    await page.click('#viewDisplayToggle');
    assert.equal(await page.locator('#viewDisplayMenu').isVisible(),true);
    assert.equal(await page.locator('#viewsAnnotations').count(),1);
    assert.equal(await page.locator('#viewsDimOuter, #dimModeBtn').count(),0);
    assert.deepEqual(await page.locator('#viewsAnnotations option').allTextContents(),['Все','Минимум','Скрыть']);
    await page.selectOption('#viewsAnnotations','none');
    assert.equal(await page.inputValue('#viewsAnnotations'),'none');
    assert.equal(await page.locator('#viewDisplayBody input[name="viewsRooms"]').count(),0);
    assert.equal(await page.locator('#propsBody #viewsShadows').count(),0);
    await page.click('#viewAppearanceToggle');
    assert.equal(await page.locator('#viewDisplayMenu').isVisible(),false,'opening appearance closes dimensions');
    assert.equal(await page.locator('#viewAppearanceMenu').isVisible(),true);
    await page.uncheck('#viewsShadows');
    assert.equal(await page.locator('#viewsShadowLength').count(),0,'shadow options hide when shadows are off');
    await page.check('#viewsShadows');
    await page.click('input[name="viewsLight"][value="fixed"] + span');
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
    await page.click('input[name="viewsRooms"][value="gray"] + span');
    const id=await page.evaluate(()=>`plan:${window.__kepler.state.project.activeLevel}`);
    assert.equal(await page.evaluate(id=>window.__kepler.state.project.viewDisplay[id].rooms,id),'gray');
    assert.equal(await page.evaluate(id=>window.__kepler.state.project.viewDisplay[id].light,id),'fixed');
    assert.equal(await page.evaluate(id=>window.__kepler.state.project.viewDisplay[id].length,id),'long');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__kepler.state.selection)),selection,'view settings preserve object selection');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#viewAppearanceMenu').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'viewAppearanceToggle');
    await page.click('#modeSiteBtn');await page.click('#viewDisplayToggle');
    assert.equal(await page.inputValue('#viewsAnnotations'),'auto','site has its own annotation preference');
    await page.click('#viewAppearanceToggle');
    assert.equal(await page.isChecked('input[name="viewsRooms"][value="color"]'),true);
    await page.click('#viewAppearanceClose');
    assert.equal(await page.locator('#viewAppearanceMenu').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.click('#view3dBtn');
    await page.waitForSelector('#viewDisplayToggle[hidden]',{state:'attached'});
    assert.equal(await page.locator('#viewAppearanceToggle').isVisible(),false);
    await page.click('#modePlanBtn');
    await page.waitForSelector('#viewDisplayToggle:not([hidden])');
    if(!mobile){
      await page.click('#modePlanBtn');await page.click('#wallToolBtn');await page.click('#viewDisplayToggle');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(()=>window.__kepler.state.tool?.kind),'wall','Escape closes settings without cancelling the tool');
    }
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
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
