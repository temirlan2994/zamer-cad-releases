const assert = require('node:assert/strict');
const path = require('node:path');
module.exports = async ({page,home,backup,penTap,artifacts}) => {
  const previous = await backup('before-reference-scale');
  await home();
  await page.evaluate(() => {
    const now = new Date().toISOString(), id = 'reference-scale';
    const project = {version:2,projectId:id,clientId:'offline',name:'Масштаб по точкам',createdAt:now,savedAt:now,revision:1,
      theme:'dark',view:{scale:.1,panX:80,panY:70},snaps:[],tapZoomEnabled:false,annotationLayers:1,
      measurementSettings:{unit:'cm',precision:1},visibleLayers:['measure','dimensions','text','areas'],entities:[
        {id:'first',type:'line',layer:'measure',x1:300,y1:1000,x2:1300,y2:1000},
        {id:'second',type:'line',layer:'measure',x1:1300,y1:1000,x2:1300,y2:2000}]};
    localStorage.setItem('zamer.apk.project.v1.'+id,JSON.stringify(project));
    const list=JSON.parse(localStorage.getItem('zamer.apk.projects.v1'));list.push({id,name:project.name,updatedAt:now,revision:1,entityCount:2});localStorage.setItem('zamer.apk.projects.v1',JSON.stringify(list));
  });
  await page.reload({waitUntil:'networkidle'});
  const open=async()=>{await page.locator('.project-card[data-project-id="reference-scale"] .project-card-open').click();await page.locator('#projectHome').waitFor({state:'hidden'});};
  await open();let project=await backup('reference-scale-original');const original=project.entities;
  const world=async(x,y)=>{const b=await page.locator('#cadCanvas').boundingBox();return {x:b.x+project.view.panX+x*project.view.scale,y:b.y+project.view.panY+y*project.view.scale};};
  const select=async()=>{
    await page.locator('#escapeSelectButton').click();await page.locator('#frameToolButton').click();await page.locator('[data-select-mode=multi]').click();
    await penTap(await world(800,1000));await penTap(await world(1300,1500));
  };
  const reference=async()=>{await penTap(await world(300,1000));await penTap(await world(1300,1000));};
  const expectScale=(p,factor)=>{
    for(const source of original){const after=p.entities.find(e=>e.id===source.id);for(const [key,base] of [['x1',300],['x2',300],['y1',1000],['y2',1000]])assert.ok(Math.abs(after[key]-(base+(source[key]-base)*factor))<1e-5,`${key} at ${factor}`);}
  };
  // Start with no preselection, select a pair, and scale about a chosen endpoint.
  await page.locator('#quickScaleTool').click();await penTap(await world(800,1000));await penTap(await world(1300,1500));await page.locator('#copyConfirm').click();
  assert.equal(await page.locator('.project-dialog').count(),0);
  await penTap(await world(300,1000));await penTap(await world(300,1000));
  assert.ok((await page.locator('#statusChip').textContent()).includes('расстоянии'));
  await penTap(await world(1300,1000));
  assert.ok(await page.locator('#topAngleInput').isVisible());
  assert.ok((await page.locator('#topLengthInput').getAttribute('aria-label')).includes('Новая длина'));
  const target=await world(300,2500);
  await page.evaluate(point=>window.dispatchEvent(new CustomEvent('zamer-spen-hover',{detail:{hovering:true,x:point.x,y:point.y,width:innerWidth,height:innerHeight}})),target);
  await page.waitForFunction(()=>Math.abs(Number(document.getElementById('topAngleReadout').textContent.replace(',','.'))-1.5)<1e-5);
  await page.screenshot({path:path.join(artifacts,'reference-scale-graphical-preview.png')});
  await penTap(target);project=await backup('reference-scale-graphical');expectScale(project,1.5);
  await page.locator('#undoButton').click();assert.deepEqual((await backup('reference-scale-undone')).entities,original);
  await page.locator('#redoButton').click();expectScale(await backup('reference-scale-redone'),1.5);await page.locator('#undoButton').click();
  // The length input uses project units (150 cm / 100 cm), with Enter committing once.
  project=await backup('reference-scale-reset');await select();await page.locator('#quickScaleTool').click();await reference();
  await page.locator('#topLengthInput').fill('150');
  for(const resized of [false,true]) {
    if(resized)await page.setViewportSize({width:390,height:480});
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('zamer-ime-insets',{detail:{visible:true,availableHeight:480}})));
    await page.waitForFunction(()=>{const input=document.getElementById('topLengthInput').getBoundingClientRect(),check=document.getElementById('keyboardConfirmButton').getBoundingClientRect();return input.top>=0&&input.bottom<=480&&check.bottom<=480&&check.width>0;});
    if(resized)await page.screenshot({path:path.join(artifacts,'reference-scale-keyboard.png')});
  }
  await page.locator('#topLengthInput').press('Enter');
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.dispatchEvent(new CustomEvent('zamer-ime-insets',{detail:{visible:false,availableHeight:innerHeight}})));
  project=await backup('reference-scale-length');expectScale(project,1.5);await page.locator('#undoButton').click();assert.deepEqual((await backup('reference-scale-length-undo')).entities,original);
  // Coefficients are unitless; invalid input cannot silently apply the last valid preview.
  project=await backup('reference-scale-reset-factor');await select();await page.locator('#quickScaleTool').click();await reference();
  await page.locator('#topAngleInput').fill('0');await page.locator('#keyboardConfirmButton').click();assert.equal(await page.locator('#topAngleInput').getAttribute('aria-invalid'),'true');
  await penTap(await world(300,2500));await penTap(await world(300,2500));
  await page.waitForFunction(()=>document.getElementById('statusChip').textContent.includes('Исправьте'));
  assert.equal(await page.locator('#topAngleInput').inputValue(),'0');
  await page.locator('#topAngleInput').fill('0,5');await page.locator('#keyboardConfirmButton').click();project=await backup('reference-scale-factor');expectScale(project,.5);
  await page.locator('#undoButton').click();project=await backup('reference-scale-factor-undo');assert.deepEqual(project.entities,original);
  // Preview is transient: cancellation, re-opening and selected layer locks preserve source geometry.
  await select();await page.locator('#quickScaleTool').click();await reference();await page.locator('#topAngleInput').fill('2');
  await page.locator('#escapeSelectButton').click();assert.deepEqual((await backup('reference-scale-cancelled')).entities,original);
  await select();await page.locator('#quickScaleTool').click();await reference();await page.keyboard.press('Escape');await page.waitForFunction(()=>document.getElementById('quickScaleTool').getAttribute('aria-pressed')==='false');
  await select();await page.locator('#quickScaleTool').click();await reference();await page.locator('#topAngleInput').fill('2');await page.locator('#topAngleInput').press('Escape');
  assert.deepEqual((await backup('reference-scale-keyboard-cancel')).entities,original);
  await page.locator('#layersButton').click();await page.locator('[data-layer-lock=measure]').click();await page.locator('#closeLayersButton').click();
  await page.locator('#quickScaleTool').click();await penTap(await world(800,1000));assert.ok(await page.locator('#copyConfirm').isDisabled());await page.locator('#escapeSelectButton').click();
  await home();await page.reload({waitUntil:'networkidle'});await open();assert.deepEqual((await backup('reference-scale-reopened')).entities,original);
  await home();await page.locator(`.project-card[data-project-id="${previous.projectId}"] .project-card-open`).click();await page.locator('#projectHome').waitFor({state:'hidden'});
};
