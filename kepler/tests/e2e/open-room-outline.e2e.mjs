import test from 'node:test';
import assert from 'node:assert/strict';
import {openNew,startApp,settleView} from './helpers.mjs';

async function point(page,x,y){
  await settleView(page);
  return page.evaluate(([x,y])=>{
    const box=document.getElementById('canvas').getBoundingClientRect();
    const p=window.__kepler.planToScreen(x,y);return {x:box.left+p.x,y:box.top+p.y};
  },[x,y]);
}

for(const mobile of [false,true])test(`Outdoor outlines: ${mobile?'touch':'mouse'} split, drag, undo and escape`,async()=>{
  const app=await startApp(mobile?{mobile:true}:{width:1440,height:1000,viewSections:'default'});
  const {page}=app;
  const cdp=mobile?await page.context().newCDPSession(page):null;
  const press=async at=>mobile?page.touchscreen.tap(at.x,at.y):page.mouse.click(at.x,at.y);
  const drag=async(a,b)=>{
    if(mobile){
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...a,id:1}]});
      for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*i/8,y:a.y+(b.y-a.y)*i/8,id:1}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();}
  };
  try{
    await openNew(page);
    for(const type of ['balcony','porch','terrace','carport']){
      await page.evaluate(async type=>{
        const {createRoom}=await import('./core/model.js');
        const {refreshDerived,afterChange}=await import('./ui/store.js');
        window.__kepler.select(null);
        const p=window.__kepler.state.project;p.rooms=[createRoom(type,1000,1000,4000,3000)];p.items=[];
        refreshDerived();afterChange();window.__kepler.fitView();
      },type);
      await press(await point(page,4980,2200));
      await page.click(mobile?'[data-selection-action="outline-split"]':'#railOutlineSplit');
      await page.waitForFunction(()=>Boolean(window.__kepler.state.splitEdit));
      await page.keyboard.type('1500');await page.keyboard.press('Enter');
      await page.waitForFunction(()=>window.__kepler.state.project.rooms[0].outline?.length===6);
      const a=await point(page,5000,1750),b=await point(page,4000,1750);
      await drag(a,b);
      const result=await page.evaluate(async()=>{
        const {roomShapeArea,roomBoundaryEdges}=await import('./core/room-shape.js');
        const {roomRailings}=await import('./core/railings.js');
        const s=window.__kepler.state,r=s.project.rooms[0];
        return {type:r.type,area:roomShapeArea(r),edges:roomBoundaryEdges(r).length,rails:roomRailings(r,s.project.rooms,s.project.settings).length,pending:s.pendingRoomSplit,walls:s.walls.length};
      });
      assert.deepEqual(result,{type,area:10500000,edges:6,rails:6,pending:null,walls:0});
      await page.keyboard.press('Control+z');
      assert.equal(await page.evaluate(()=>window.__kepler.state.project.rooms[0].outline),undefined,'one undo restores the original rectangle');
      await page.keyboard.press('Control+y');
      assert.equal(await page.evaluate(()=>window.__kepler.state.project.rooms[0].outline.length),6);
      await page.keyboard.press('Control+z');
      // Empty railing lists still expose the outline itself as a splittable side.
      await page.evaluate(async()=>{
        const {mutate}=await import('./ui/store.js');mutate(()=>{window.__kepler.state.project.rooms[0].railings=[];});window.__kepler.select(null);
      });
      await press(await point(page,5000,2200));
      await page.click('[data-selection-action="split-wall"]');
      await page.waitForFunction(()=>Boolean(window.__kepler.state.splitEdit));
      await page.keyboard.type('1200');await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(()=>window.__kepler.state.project.rooms[0].outline),undefined,'escape without movement leaves the original contour');
    }
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});

test('outline beside the house changes without moving its walls',async()=>{
  const app=await startApp({width:1440,height:1000,viewSections:'default'}),{page}=app;
  try{
    await openNew(page);
    const before=await page.evaluate(async()=>{
      const {createRoom}=await import('./core/model.js');
      const {refreshDerived,afterChange}=await import('./ui/store.js');
      const s=window.__kepler.state;
      s.project.rooms=[createRoom('terrace',1000,1000,4000,3000),createRoom('living',5250,1000,4000,3000)];
      refreshDerived();afterChange();window.__kepler.fitView();return JSON.stringify(s.walls);
    });
    const pick=await point(page,4990,2200);await page.mouse.click(pick.x,pick.y);
    assert.ok(await page.evaluate(()=>window.__kepler.state.selection?.key?.startsWith('outline|')),'choose the outdoor boundary just beside the exterior wall');
    await page.click('[data-selection-action="split-wall"]');
    await page.waitForFunction(()=>Boolean(window.__kepler.state.splitEdit));
    await page.keyboard.type('1500');await page.keyboard.press('Enter');
    const a=await point(page,5000,1750),b=await point(page,4000,1750);
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();
    const result=await page.evaluate(async()=>{
      const s=window.__kepler.state,{roomShapeArea}=await import('./core/room-shape.js');
      return {area:roomShapeArea(s.project.rooms[0]),walls:JSON.stringify(s.walls)};
    });
    assert.equal(result.area,10500000);assert.equal(result.walls,before);
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});
