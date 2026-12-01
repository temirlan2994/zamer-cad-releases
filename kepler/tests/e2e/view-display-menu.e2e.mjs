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
    await page.uncheck('#viewsDimOuter');
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.settings.dimOuter),false);
    await page.check('#viewsDimOuter');
    await page.selectOption('#viewsAnnotations','none');
    assert.equal(await page.inputValue('#viewsAnnotations'),'none');
    await page.click('input[name="viewsRooms"][value="gray"] + span');
    const id=await page.evaluate(()=>`plan:${window.__kepler.state.project.activeLevel}`);
    assert.equal(await page.evaluate(id=>window.__kepler.state.project.viewDisplay[id].rooms,id),'gray');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__kepler.state.selection)),selection,'view settings preserve object selection');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#viewDisplayMenu').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'viewDisplayToggle');
    await page.click('#modeSiteBtn');await page.click('#viewDisplayToggle');
    assert.equal(await page.inputValue('#viewsAnnotations'),'auto','site has its own annotation preference');
    assert.equal(await page.isChecked('input[name="viewsRooms"][value="color"]'),true);
    await page.click('#viewDisplayClose');
    assert.equal(await page.locator('#viewDisplayMenu').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.click('#view3dBtn');
    await page.waitForSelector('#viewDisplayToggle[hidden]',{state:'attached'});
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
