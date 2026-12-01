import {it} from 'node:test';
import assert from 'node:assert/strict';
import {startApp,openNew,clickWorld} from './helpers.mjs';

it('ось стены: схемы поверхностей, клавиатура, построение и Undo в свойствах',async()=>{
  const app=await startApp({width:1440,height:900});const {page}=app;
  try{
    await openNew(page);
    await page.evaluate(()=>{const s=window.__kepler.state;s.view.scale=.08;s.view.panX=300;s.view.panY=250;});
    await page.click('#wallToolBtn');
    await page.click('#toWallJustify');
    const menu=page.locator('#toWallJustify-menu');
    assert.deepEqual((await menu.locator('[role="option"]').allTextContents()).map(text=>text.trim()),['Наружная поверхность','По центру','Внутренняя поверхность']);
    assert.equal(await menu.locator('[role="option"] svg').count(),3);
    assert.equal(await menu.locator('[data-axis-value="right"]').evaluate(n=>{
      const b=n.getBoundingClientRect();return n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    }),true,'menu is above canvas and not clipped by toolbar');
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(),false);
    assert.equal(await page.evaluate(()=>window.__kepler.state.tool?.kind),'wall','Escape only closes the menu');
    await page.keyboard.press('ArrowDown');await page.keyboard.press('Home');await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>window.__kepler.state.tool.justify),'left');
    await page.keyboard.press('ArrowDown');await page.keyboard.press('End');await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>window.__kepler.state.tool.justify),'right');
    await page.click('#toWallJustify');await page.click('#toWallT');
    assert.equal(await menu.isVisible(),false,'outside click dismisses menu');
    await clickWorld(page,0,0);await clickWorld(page,3000,0);await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.walls[0].justify),'right');
    await page.click('#wallJustify');await page.locator('#wallJustify-menu [data-axis-value="left"]').click();
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.walls[0].justify),'left');
    await page.keyboard.press('Control+z');
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.walls[0].justify),'right');
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});
