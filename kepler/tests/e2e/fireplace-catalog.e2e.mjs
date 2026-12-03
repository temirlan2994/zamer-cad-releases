import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clickWorld,openNew,startApp,settleView} from './helpers.mjs';

for(const mobile of [false,true])test(`Камины: ${mobile?'телефон':'компьютер'} — подраздел, поиск и размещение`,async()=>{
  const {page,errors,close}=await startApp(mobile?{mobile:true}:{width:1440,height:1000});
  const kinds=['fireplace','fireplace-built-in','fireplace-corner','fireplace-island'];
  try{
    await openNew(page);
    if(mobile){await page.tap('#mobileBar [data-sheet="rooms"]');await page.tap('#mobileCat [data-cat="furniture"]');}
    else await page.click('#furnitureToolBtn');
    await page.click('[data-furniture-filter="living"]');
    await page.click('#furnitureCategoryList [data-subcategory="fireplaces"]');
    assert.deepEqual(await page.locator('#furnitureItems .furniture-chip').evaluateAll(cards=>cards.map(card=>card.dataset.kind)),kinds);
    assert.equal(await page.locator('#furnitureCategoryList [data-subcategory="fireplaces"]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#furnitureItems canvas').count(),4);
    await page.click('#furnitureCategoryList [data-category="decor"]');
    assert.ok(await page.locator('#furnitureItems .furniture-chip').count()>4,'parent category includes other decor');
    if(mobile)await page.click('#catalogSearchToggle');
    await page.fill('#furnSearch','камин');
    assert.deepEqual(await page.locator('#furnitureItems .furniture-chip').evaluateAll(cards=>cards.map(card=>card.dataset.kind)),kinds);
    await page.fill('#furnSearch','');
    await page.click('#furnitureCategoryList [data-subcategory="fireplaces"]');
    await page.click('#furnitureItems [data-kind="fireplace-island"]');
    await settleView(page);
    const point=await page.evaluate(()=>{
      const canvas=document.getElementById('canvas');
      return window.__kepler.screenToWorld(canvas.clientWidth/2,canvas.clientHeight/2);
    });
    await clickWorld(page,point.x,point.y);
    await page.waitForFunction(()=>window.__kepler.state.project.items.some(item=>item.kind==='fireplace-island'));
    const item=await page.evaluate(()=>window.__kepler.state.project.items.find(item=>item.kind==='fireplace-island'));
    assert.equal(item.w,900);assert.equal(item.h,800);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await page.waitForFunction(()=>!window.__kepler.state.project.items.some(item=>item.kind==='fireplace-island'));
    assert.deepEqual(errors,[]);
  }finally{await close();}
});
