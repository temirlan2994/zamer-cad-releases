import {it} from 'node:test';
import assert from 'node:assert/strict';
import {openSample,startApp,settleView} from './helpers.mjs';

for(const mobile of [false,true])it(`${mobile?'телефон':'компьютер'}: боковой выбор проёма и доступная кнопка завершения контура`,async()=>{
  const app=await startApp(mobile?{mobile:true}:{width:1400,height:900});const {page}=app;
  try{
    await openSample(page);
    if(mobile){await page.tap('#mobileBar [data-sheet="draw"]');await page.tap('[data-draw-family="openings"]');}
    else await page.click('#openingsGroupBtn');
    assert.equal(await page.locator('#openingsChooser').isVisible(),true);
    assert.equal(await page.locator('#openingsToolFlyout').isVisible(),false);
    assert.deepEqual(await page.locator('#openingChoices button').allTextContents(),['Дверь','Окно','Проём в перекрытии']);
    const colors=await page.locator('#openingChoices .room-dot').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor));
    assert.equal(new Set(colors).size,3);
    await page.locator('[data-opening-tool="slabOpeningToolBtn"]').click();
    await page.waitForSelector('#draftDone:not([hidden])');
    assert.equal(await page.locator('#openingsChooser').isVisible(),false);
    const hit=await page.locator('#draftDone').evaluate(button=>{
      const b=button.getBoundingClientRect();const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
      const route=document.getElementById('projectRoute').getBoundingClientRect();
      return {onTop:top===button||button.contains(top),overlapsRoute:b.x<route.right&&b.right>route.x&&b.y<route.bottom&&b.bottom>route.y};
    });
    assert.equal(hit.onTop,true,'Готово доступна для нажатия поверх сцены');
    if(!mobile){
      assert.equal(await page.locator('#projectRoute').isVisible(),true);
      assert.equal(hit.overlapsRoute,false,'Готово расположена выше нижней панели');
    }
    const before=await page.evaluate(()=>window.__kepler.state.project.levels[0].slabOpenings?.length||0);
    const points=await page.evaluate(()=>{
      const r=window.__kepler.state.project.rooms[0];return [[r.x+400,r.y+400],[r.x+1600,r.y+400],[r.x+1600,r.y+1800]];
    });
    // Zoom to the chosen room so all three points are reachable on a phone.
    await page.evaluate(async points=>{
      const s=window.__kepler.state;const {planToScreen,requestDraw}=await import('./ui/view.js');
      const c=document.getElementById('canvas');s.view.scale=0.12;
      const p=planToScreen((points[0][0]+points[1][0])/2,(points[0][1]+points[2][1])/2);
      s.view.panX+=c.clientWidth/2-p.x;s.view.panY+=c.clientHeight/2-p.y;requestDraw();
    },points);
    for(const point of points){
      await settleView(page);
      const p=await page.evaluate(([x,y])=>{const p=window.__kepler.planToScreen(x,y),b=document.getElementById('canvas').getBoundingClientRect();return{x:p.x+b.x,y:p.y+b.y}},point);
      if(mobile)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
    }
    await page.locator('#draftDone').click();
    await page.waitForFunction(before=>(window.__kepler.state.project.levels[0].slabOpenings?.length||0)===before+1,before);
    assert.equal(await page.evaluate(()=>window.__kepler.state.tool),null);
    await page.keyboard.press('Control+z');
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.levels[0].slabOpenings?.length||0),before);
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});
