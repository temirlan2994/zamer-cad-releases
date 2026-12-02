const assert = require('node:assert/strict');
const path = require('node:path');
module.exports = async ({page,home,backup,penTap,artifacts,png}) => {
  const images = p => p.entities.filter(e => e.type === 'underlay');
  await home();
  await page.evaluate(png => {
    const id='underlay-objects',now=new Date().toISOString();
    const project={version:2,projectId:id,clientId:'offline',name:'Объект подложки',createdAt:now,savedAt:now,revision:1,theme:'light',annotationLayers:1,
      view:{scale:.1,panX:80,panY:100},snaps:[],tapZoomEnabled:false,visibleLayers:['measure','dimensions','text','areas'],
      entities:[{id:'foreground',type:'line',layer:'measure',x1:200,y1:1500,x2:1800,y2:1500}],
      underlays:[{id:'photo',name:'Старый план',data:'data:image/png;base64,'+png,x:0,y:1000,width:2000,height:1200,rotation:0,opacity:.5,visible:true,locked:false}]};
    localStorage.setItem('zamer.apk.project.v1.'+id,JSON.stringify(project));
    const list=JSON.parse(localStorage.getItem('zamer.apk.projects.v1'));list.push({id,name:project.name,updatedAt:now,revision:1,entityCount:1});localStorage.setItem('zamer.apk.projects.v1',JSON.stringify(list));
  },png);
  await page.reload({waitUntil:'networkidle'});
  const open=async()=>{await page.locator('.project-card[data-project-id="underlay-objects"] .project-card-open').click();await page.locator('#projectHome').waitFor({state:'hidden'});};
  await open();
  let project=await backup('underlay-object-migrated');
  assert.equal(project.underlays,undefined);assert.equal(images(project).length,1);assert.equal(images(project)[0].layer,'underlays');assert.ok(project.visibleLayers.includes('underlays'));
  const world=async(x,y)=>{const box=await page.locator('#cadCanvas').boundingBox();return {x:box.x+project.view.panX+x*project.view.scale,y:box.y+project.view.panY+y*project.view.scale};};
  const selectImage=async()=>{await page.locator('#escapeSelectButton').click();await penTap(await world(1400,1900));};
  // A vector drawn over the image wins a tap; tapping image interior selects the image itself.
  await penTap(await world(1000,1500));await page.locator('#quickDeleteTool').click();
  project=await backup('underlay-foreground-priority');assert.equal(images(project).length,1);assert.ok(!project.entities.some(e=>e.id==='foreground'));
  await page.locator('#undoButton').click();
  await selectImage();await page.locator('#quickDeleteTool').click();
  project=await backup('underlay-object-delete');assert.equal(images(project).length,0);assert.ok(project.entities.some(e=>e.id==='foreground'));
  await page.locator('#undoButton').click();
  // Ordinary Move/Copy/Scale/Rotate act on the image and remain one-step undoable.
  await selectImage();await page.locator('#quickMoveTool').click();await penTap(await world(1400,1900));await penTap(await world(1800,2200));
  project=await backup('underlay-object-move');assert.ok(Math.abs(images(project)[0].x-400)<1e-5);assert.ok(Math.abs(images(project)[0].y-1300)<1e-5);
  await page.locator('#undoButton').click();project=await backup('underlay-object-move-undo');
  await selectImage();await page.locator('#quickCopyTool').click();await penTap(await world(1400,1900));await penTap(await world(1900,2200));await page.locator('#escapeSelectButton').click();
  project=await backup('underlay-object-copy');assert.equal(images(project).length,2);assert.equal(new Set(images(project).map(e=>e.id)).size,2);assert.ok(images(project).some(e=>Math.abs(e.x-500)<1e-5));
  await page.locator('#undoButton').click();project=await backup('underlay-object-copy-undo');assert.equal(images(project).length,1);
  await selectImage();await page.locator('#quickScaleTool').click();await penTap(await world(1000,1600));await penTap(await world(1500,1600));await page.locator('#topAngleInput').fill('1.2');await page.locator('#keyboardConfirmButton').click();
  project=await backup('underlay-object-scale');assert.equal(images(project)[0].width,2400);assert.equal(images(project)[0].height,1440);
  await page.locator('#undoButton').click();project=await backup('underlay-object-scale-undo');
  await selectImage();await page.locator('#quickRotateTool').click();await penTap(await world(1000,1600));await penTap(await world(1500,1600));await penTap(await world(1000,2100));
  project=await backup('underlay-object-rotate');assert.ok(Math.abs(images(project)[0].rotation-90)<1e-5);
  await page.locator('#undoButton').click();project=await backup('underlay-object-rotate-undo');
  await selectImage();await page.locator('#quickMirrorTool').click();await page.locator('[data-mirror-axis=vertical]').click();await page.locator('#lineEditApply').click();
  project=await backup('underlay-object-mirror');assert.equal(images(project).length,2);assert.ok(images(project).some(e=>e.flipX));
  await page.locator('#undoButton').click();project=await backup('underlay-object-mirror-undo');
  // Underlay and tracing paper have distinct icons.
  await page.locator('[data-tool=annotation]').click();
  assert.notEqual(await page.locator('#underlayToolButton svg').innerHTML(),await page.locator('[data-annotation-tool=trace] svg').innerHTML());
  await page.locator('#escapeSelectButton').click();
  await page.locator('#layersButton').click();
  const row=page.locator('.layer-item[data-layer=underlays]');await row.waitFor({state:'visible'});
  for(const width of [390,320]) {await page.setViewportSize({width,height:844});assert.ok(await row.locator('[data-layer-lock]').isVisible());const bounds=await row.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width);}
  await page.screenshot({path:path.join(artifacts,'underlay-layer-locks.png')});await page.setViewportSize({width:390,height:844});
  await row.locator('input[type=checkbox]').uncheck();await page.locator('#closeLayersButton').click();
  await selectImage();assert.ok(!(await page.locator('#statusChip').textContent()).includes('Выбрано'));
  await page.locator('#layersButton').click();await row.locator('input[type=checkbox]').check();await row.locator('[data-layer-lock]').click();assert.equal(await row.locator('[data-layer-lock]').getAttribute('aria-pressed'),'true');
  await page.locator('#closeLayersButton').click();await selectImage();assert.ok(!(await page.locator('#statusChip').textContent()).includes('Выбрано'));
  project=await backup('underlay-layer-locked');assert.ok(project.lockedLayers.includes('underlays'));
  await home();await page.reload({waitUntil:'networkidle'});await open();
  const reloaded=await backup('underlay-object-reopened');assert.deepEqual(reloaded.entities,project.entities);assert.ok(reloaded.lockedLayers.includes('underlays'));
  await page.locator('#layersButton').click();await row.locator('[data-layer-lock]').click();await page.locator('#closeLayersButton').click();await selectImage();await page.locator('#quickDeleteTool').click();
  assert.equal(images(await backup('underlay-unlocked-delete')).length,0);await page.locator('#undoButton').click();
  // Ordinary line layers expose the same lock and protect their geometry too.
  await page.locator('#escapeSelectButton').click();await page.locator('#layersButton').click();await page.locator('[data-layer-lock=measure]').click();await page.locator('#closeLayersButton').click();
  await penTap(await world(1000,1500));await page.locator('#quickDeleteTool').click();
  const protectedLine=await backup('ordinary-layer-locked');assert.ok(protectedLine.entities.some(e=>e.id==='foreground'));assert.equal(images(protectedLine).length,0);
  await page.locator('#undoButton').click();await page.locator('#escapeSelectButton').click();
};
