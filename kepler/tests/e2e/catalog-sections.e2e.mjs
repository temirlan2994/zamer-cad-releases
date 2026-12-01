import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {chooseFurnitureRoom,clickToolbarTool,mobileSelectFamilyTool,openSample,startApp} from './helpers.mjs';

describe('Каталог мебели с фильтрами помещений',()=>{
  for(const mobile of [false,true]) it(`${mobile?'телефон':'компьютер'}: фильтры, категории, поиск и проёмы`,async()=>{
    const {page,errors,close}=await startApp(mobile?{mobile:true}:{width:1400,height:900});
    try {
      await openSample(page);
      if(mobile){await page.tap('#mobileBar [data-sheet="rooms"]');await page.tap('#mobileCat [data-cat="furniture"]');}
      else await page.click('#furnitureToolBtn');
      assert.equal(await page.locator('#furnitureFilters').isVisible(),true);
      assert.equal(await page.locator('#furnitureFilters button').count(),7);
      assert.equal(await page.locator('#furnitureBody').isVisible(),true);
      const filterLayout = await page.locator('#furnitureFilters').evaluate(row => ({
        height:row.getBoundingClientRect().height,
        tops:[...row.children].map(button=>button.offsetTop),
        colors:[...row.querySelectorAll('.room-dot')].map(dot=>getComputedStyle(dot).backgroundColor),
      }));
      assert.equal(new Set(filterLayout.tops).size,1,'filters stay in one row');
      assert.equal(new Set(filterLayout.colors).size,7,'each group has a distinct color');
      if(!mobile){
        assert.ok(filterLayout.height<=38,'compact filter row');
        const scale=await page.evaluate(()=>window.__kepler.state.view.scale);
        await page.locator('#furnitureFilters').hover();
        await page.mouse.wheel(0,220);
        await page.waitForFunction(()=>document.getElementById('furnitureFilters').scrollLeft>0);
        await page.mouse.wheel(0,-220);
        await page.waitForFunction(()=>document.getElementById('furnitureFilters').scrollLeft===0);
        await page.mouse.wheel(180,0);
        await page.waitForFunction(()=>document.getElementById('furnitureFilters').scrollLeft>0);
        assert.equal(await page.evaluate(()=>window.__kepler.state.view.scale),scale,'scrolling filters does not zoom the plan');
        await page.locator('[data-furniture-filter="all"]').focus();
      }
      for(const section of ['door','window'])assert.equal(await page.locator(`#objectSections [data-object-section="${section}"]`).isVisible(),false);
      for(const [room,category,kind] of [
        ['bedroom','beds','bed-double'],['bedroom','beds','nightstand'],['bedroom','storage','wardrobe'],
        ['kitchen','kitchen','kitchen-island'],['kitchen','appliance','fridge'],['bathroom','bath','washbasin'],['bathroom','bath','toilet'],
      ]){
        await chooseFurnitureRoom(page,room);await page.click(`#furnitureCategoryList [data-category="${category}"]`);
        if(!mobile){
          await page.locator(`#furnitureCategoryList [data-category="${category}"]`).focus();
          await page.keyboard.press('Enter');
          assert.equal(await page.evaluate(()=>document.activeElement?.dataset.category),category);
        }
        assert.equal(await page.locator(`#furnitureItems [data-kind="${kind}"]`).isVisible(),true,kind);
      }
      // Search respects the group filter rather than leaking unrelated items.
      if(mobile)await page.click('#catalogSearchToggle');
      await page.fill('#furnSearch','диван');
      assert.equal(await page.locator('#furnitureItems .furniture-chip').count(),0);
      await chooseFurnitureRoom(page);
      if(mobile)await page.click('#catalogSearchToggle');
      await page.fill('#furnSearch','диван 3400 х 2400');
      assert.equal(await page.locator('#furnitureItems [data-kind="sofa-corner"]').isVisible(),true);
      assert.equal(await page.locator('#furnitureCategoryList').isVisible(),false);
      await page.fill('#furnSearch','');
      assert.equal(await page.locator('#furnitureCategoryList').isVisible(),true);
      await chooseFurnitureRoom(page);
      await page.click('#furnitureCategoryList [data-category="seating"]');
      assert.equal(await page.locator('#furnitureCategoryList [data-category]').count(),16);
      const [rail,a,b]=await Promise.all([page.locator('#furnitureCategoryList').boundingBox(),page.locator('#furnitureItems button').first().boundingBox(),page.locator('#furnitureItems button').nth(1).boundingBox()]);
      assert.ok(rail.x+rail.width<=a.x+1 && b.x>=a.x+a.width-1 && b.y===a.y);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if(!mobile)await page.click('#selectToolBtn');
      const choose=async id=>{
        if(mobile){await page.tap('#mobileBar [data-sheet="draw"]');await mobileSelectFamilyTool(page,'openings',id);}
        else await clickToolbarTool(page,id);
      };
      await choose('doorToolBtn');assert.equal(await page.locator('#openingsTitle').innerText(),'Двери');
      assert.equal(await page.locator('#furnitureBar').isVisible(),false);
      await choose('windowToolBtn');assert.equal(await page.locator('#openingsTitle').innerText(),'Окна');
      assert.equal(await page.locator('#openingItems [data-preset]').first().isVisible(),true);
      assert.deepEqual(errors,[]);
    } finally {await close();}
  });
});
