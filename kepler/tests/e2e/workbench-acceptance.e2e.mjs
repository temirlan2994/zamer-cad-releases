import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startApp,openNew,openSample,settleCanvas} from './helpers.mjs';

const client=async(page,p)=>{
  await settleCanvas(page);
  return page.evaluate(p=>{const b=document.getElementById('canvas').getBoundingClientRect(),q=window.__kepler.planToScreen(p.x,p.y);return {x:b.x+q.x,y:b.y+q.y}},p);
};
for(const options of [{width:1440,height:1000},{mobile:true}])test(`free-angle wall: place, select, resize and undo a real window · ${options.mobile?'phone':'desktop'}`,async()=>{
  const app=await startApp({...options,workbench:true});const {page}=app;
  try{
    await openNew(page);
    await page.evaluate(async()=>{
      const {createProject}=await import('./core/model.js'),{addManualWall}=await import('./core/wall-manual.js');
      const {restoreFrom}=await import('./ui/store.js');
      const p=createProject('Наклонная стена');p.levels[0].height=3000;addManualWall(p,{x:1000,y:1000},{x:5000,y:4000},{thickness:200});restoreFrom(p);
      (await import('./ui/view.js')).fitView();
    });
    await page.click('#wbCommands [data-command="house.window"]');
    await page.locator('#openingItems button').first().click();
    const point=await client(page,{x:3000,y:2500});await page.mouse.click(point.x,point.y);
    await page.waitForFunction(()=>window.__kepler.state.project.openings.length===1);
    await page.keyboard.press('Escape');
    const width=await page.evaluate(()=>window.__kepler.state.project.openings[0].width);
    const center=await client(page,{x:3000,y:2500});await page.mouse.click(center.x,center.y);
    assert.equal(await page.evaluate(()=>window.__kepler.state.selection?.type),'opening');
    const end=await page.evaluate(async()=>{
      const {openingHandles}=await import('./render.js'),s=window.__kepler.state;
      return openingHandles(s.project,s.project.openings[0],s.walls)[1];
    });
    const a=await client(page,end),b=await client(page,{x:end.x+240,y:end.y+180});
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();
    const after=await page.evaluate(()=>window.__kepler.state.project.openings[0].width);
    assert.ok(after>width,`${after}>${width}`);
    await page.keyboard.press('Control+z');
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.openings[0].width),width);
    await page.click('#wbModelView');
    const hits=await page.evaluate(()=>{
      const b=document.getElementById('canvas3d').getBoundingClientRect();let wall=0,opening=0;
      for(let y=b.y+20;y<b.bottom-20;y+=12)for(let x=b.x+20;x<b.right-20;x+=12){const h=window.__kepler.pick3d(x,y);if(h?.type==='wall')wall++;if(h?.type==='opening')opening++;}
      return {wall,opening};
    });
    assert.ok(hits.wall>0);assert.ok(hits.opening>0);
    assert.deepEqual(app.errors,[]);
  }finally{await app.close()}
});

test('workbench keyboard: command navigation, export Escape and inspector tabs return focus correctly',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);
    await page.locator('#wbCommandSearch').focus();await page.keyboard.press('Enter');
    await page.fill('#wbGlobalSearch','FBX');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
    assert.equal(await page.locator('#wbExportFormat').evaluate(e=>document.activeElement===e),true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#workbenchExportPanel').isVisible(),false);
    assert.equal(await page.locator('#exportBtn').evaluate(e=>document.activeElement===e),true);
    await page.click('#workbenchNav [data-workspace="house"]');
    await page.locator('#propsTabMain').focus();await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#propsTabViews').getAttribute('aria-selected'),'true');
    await page.keyboard.press('Home');assert.equal(await page.locator('#propsTabMain').getAttribute('aria-selected'),'true');
    assert.deepEqual(app.errors,[]);
  }finally{await app.close()}
});

test('automatic annotations avoid each other under scale/rotation and never mutate project geometry',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);
    await settleCanvas(page);
    const before=await page.evaluate(()=>JSON.parse(JSON.stringify(window.__kepler.state.project)));
    for(const rotation of [0,Math.PI/6,Math.PI/2])for(const scale of [.035,.07,.14]){
      await page.evaluate(async({rotation,scale})=>{Object.assign(window.__kepler.state.view,{rotation,scale});(await import('./ui/view.js')).requestDraw()}, {rotation,scale});
      await settleCanvas(page);
      const result=await page.evaluate(()=>{
        const layout=window.__kepler.state._annotationLayout;
        if(!layout)return {missing:true};
        const overlaps=[];
        for(let i=0;i<layout.boxes.length;i++)for(let j=i+1;j<layout.boxes.length;j++){
          const a=layout.boxes[i],b=layout.boxes[j];
          if(a.x<b.x+b.w+3 && a.x+a.w+3>b.x && a.y<b.y+b.h+3 && a.y+a.h+3>b.y)overlaps.push([a.id,b.id]);
        }
        return {missing:false,overlaps};
      });
      assert.equal(result.missing,false);assert.deepEqual(result.overlaps,[]);
    }
    assert.deepEqual(await page.evaluate(()=>JSON.parse(JSON.stringify(window.__kepler.state.project))),before);
    assert.deepEqual(app.errors,[]);
  }finally{await app.close()}
});
