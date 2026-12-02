const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
module.exports = async ({page,home,backup,penTap,artifacts}) => {
  const images = project => project.entities.filter(e => e.type === 'underlay');
  const previous = await backup('before-drafting-tools');
  await home();
  await page.evaluate(() => {
    const now=new Date().toISOString(), line=(id,x1,y1,x2,y2)=>({id,type:'line',layer:'measure',x1,y1,x2,y2});
    const parts=[{type:'rectangle',layer:'measure',x1:-300,y1:-200,x2:300,y2:200}];
    const definition={id:'table-def',name:'Стол',parts,attributes:{article:'A-1',material:'Дуб',note:'Тест'}};
    const block=(id,x)=>({id,type:'block',kind:'reusable',layer:'measure',definitionId:'table-def',name:'Стол',parts,x,y:1000,width:600,height:400,rotation:0,scale:1,attributes:definition.attributes});
    const fixtures=[
      ['corner-tools','Фаска',[line('a',0,0,2000,0),line('b',0,0,0,2000)]],
      ['array-tools','Тираж',[line('a',0,0,1000,0)]],
      ['block-tools','Блоки',[block('one',500),block('two',2000)]],
      ['underlay-tools','Подложки',[]],
      ['schedule-tools','Площади',[{id:'kitchen',type:'area',layer:'areas',label:'Кухня',points:[{x:0,y:0},{x:4000,y:0},{x:4000,y:3000},{x:0,y:3000}]}]],
    ];
    const index=JSON.parse(localStorage.getItem('zamer.apk.projects.v1')||'[]');
    for(const [id,name,entities] of fixtures) {
      const project={version:2,projectId:id,clientId:'offline',name,createdAt:now,savedAt:now,revision:1,theme:'light',
        view:{scale:.1,panX:80,panY:100},snaps:[],tapZoomEnabled:false,entities,visibleLayers:['measure','dimensions','text','areas'],annotationLayers:1,
        reusableBlocks:id==='block-tools'?[definition]:[]};
      localStorage.setItem('zamer.apk.project.v1.'+id,JSON.stringify(project));index.push({id,name,updatedAt:now,revision:1,entityCount:entities.length});
    }
    localStorage.setItem('zamer.apk.projects.v1',JSON.stringify(index));
  });
  await page.reload({waitUntil:'networkidle'});
  const open=async id=>{await page.locator(`.project-card[data-project-id="${id}"] .project-card-open`).click();await page.locator('#projectHome').waitFor({state:'hidden'});};
  const world=async(x,y)=>{const p=await backup('drafting-position');const b=await page.locator('#cadCanvas').boundingBox();return {x:b.x+p.view.panX+x*p.view.scale,y:b.y+p.view.panY+y*p.view.scale};};
  const annotation=async id=>{if(await page.locator('#annotationToolMenu').isHidden())await page.locator('[data-tool=annotation]').click();await page.locator('#'+id).click();};
  // Two-line chamfer, preview and one-step undo/redo.
  await open('corner-tools');
  await page.locator('#frameToolButton').click(); await page.locator('[data-select-mode=multi]').click();
  await penTap(await world(1000,0)); await penTap(await world(0,1000));
  await page.locator('[data-action=chamfer]').click();
  await page.locator('#chamferDistance1').fill('200');await page.locator('#chamferDistance2').fill('300');
  await page.locator('#lineEditApply').waitFor({state:'visible'});await page.screenshot({path:path.join(artifacts,'chamfer-preview.png')});
  await page.locator('#lineEditApply').click();
  let saved=await backup('chamfer-applied');assert.equal(saved.entities.length,3);assert.equal(saved.entities.find(e=>e.id==='a').x1,200);assert.equal(saved.entities.find(e=>e.id==='b').y1,300);
  await page.locator('#undoButton').click();saved=await backup('chamfer-undo');assert.equal(saved.entities.length,2);assert.equal(saved.entities.find(e=>e.id==='a').x1,0);
  await page.locator('#redoButton').click();assert.equal((await backup('chamfer-redo')).entities.length,3);await home();
  // Existing copy selection flow opens grid/radial arrays and checks exact output.
  await open('array-tools');await penTap(await world(500,0));await page.locator('#quickCopyTool').click();await page.locator('[data-copy-mode=grid]').click();
  await page.locator('#arrayDialog [name=rows]').fill('2');await page.locator('#arrayDialog [name=columns]').fill('3');await page.locator('#arrayDialog [name=stepX]').fill('1500');await page.locator('#arrayDialog [name=stepY]').fill('700');
  await page.screenshot({path:path.join(artifacts,'array-grid.png')});await page.locator('#arrayDialog [type=submit]').click();
  saved=await backup('array-grid');assert.equal(saved.entities.length,6);assert.ok(saved.entities.some(e=>e.x1===3000&&e.y1===700));
  await page.locator('#undoButton').click();assert.equal((await backup('array-undo')).entities.length,1);
  await page.locator('#escapeSelectButton').click();await penTap(await world(500,0));await page.locator('#quickCopyTool').click();await page.locator('[data-copy-mode=radial]').click();
  await page.locator('#arrayDialog [name=centerX]').fill('0');await page.locator('#arrayDialog [name=centerY]').fill('0');await page.locator('#arrayDialog [name=count]').fill('4');
  await page.screenshot({path:path.join(artifacts,'array-radial.png')});await page.locator('#arrayDialog [type=submit]').click();
  saved=await backup('array-radial');assert.equal(saved.entities.length,4);assert.ok(saved.entities.some(e=>Math.abs(e.x2)<1e-6&&Math.abs(e.y2-1000)<1e-6));await home();
  // Definition editing happens in an isolated workspace; autosave/export keeps the real plan.
  await open('block-tools');const original=await backup('blocks-before');
  await page.locator('#figureToolButton').click();await page.locator('#blockPaletteButton').click();await page.locator('[data-edit-block="table-def"]').click();
  await page.locator('#blockEditorDialog [name=article]').fill('A-2');
  const viewport=page.viewportSize();
  for(const resized of [false,true]) {
    if(resized)await page.setViewportSize({width:viewport.width,height:480});
    await page.locator('#blockEditorDialog [name=note]').focus();
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('zamer-ime-insets',{detail:{visible:true,availableHeight:480}})));
    await page.waitForFunction(()=>{const d=document.getElementById('blockEditorDialog'),r=d.querySelector('[name=note]').getBoundingClientRect(),h=d.querySelector('header').getBoundingClientRect();return h.top>=0&&r.top>=h.bottom&&r.bottom<=480;});
    if(resized)await page.screenshot({path:path.join(artifacts,'block-editor-keyboard.png')});
  }
  await page.setViewportSize(viewport);await page.evaluate(()=>window.dispatchEvent(new CustomEvent('zamer-ime-insets',{detail:{visible:false,availableHeight:innerHeight}})));
await page.locator('#blockEditorDialog [name=scope]').selectOption('all');await page.locator('#editBlockGeometryButton').click();
  assert.ok(await page.locator('#blockEditBar').isVisible());
  const b=await page.locator('#cadCanvas').boundingBox();await page.locator('[data-tool=line]').click();await penTap({x:b.x+130,y:b.y+260});await penTap({x:b.x+240,y:b.y+300});await page.locator('#escapeSelectButton').click();
  await page.locator('#exportButton').evaluate(node=>node.click());const during=await backup('blocks-during-edit');assert.deepEqual(during.entities,original.entities);assert.deepEqual(during.reusableBlocks,original.reusableBlocks);
  await page.locator('#saveBlockGeometryButton').click();await page.locator('#blockEditorDialog [type=submit]').click();
  saved=await backup('blocks-updated');assert.equal(saved.entities.length,2);for(const instance of saved.entities){assert.equal(instance.parts.length,2);assert.equal(instance.attributes.article,'A-2');}
  assert.equal(saved.reusableBlocks[0].parts.length,2);await page.locator('#undoButton').click();assert.deepEqual((await backup('blocks-undo')).entities,original.entities);
  await page.locator('#redoButton').click();assert.equal((await backup('blocks-redo')).entities[0].parts.length,2);
  const beforeCancel=await backup('blocks-before-cancel');
  await page.locator('#figureToolButton').click();await page.locator('#blockPaletteButton').click();await page.locator('[data-edit-block="table-def"]').click();await page.locator('#editBlockGeometryButton').click();
  await page.locator('#blockEditBar button').last().click();assert.deepEqual((await backup('blocks-cancelled')).entities,beforeCancel.entities);
  await page.locator('#escapeSelectButton').click();await penTap(await world(800,1000));await page.locator('[data-action=edit-block]').click();
  assert.equal(await page.locator('#blockEditorDialog [name=scope]').inputValue(),'selected');await page.locator('#blockEditorDialog [name=material]').fill('Бук');await page.locator('#blockEditorDialog [type=submit]').click();
  saved=await backup('block-selected-update');assert.equal(saved.entities.find(e=>e.id==='one').attributes.material,'Бук');assert.equal(saved.entities.find(e=>e.id==='two').attributes.material,'Дуб');
  await home();
  // PDF and CSV are built from measured area entities, including Unicode names.
  await open('schedule-tools');await annotation('areaScheduleButton');assert.ok((await page.locator('.tool-totals').textContent()).includes('12,00'));
  let pending=page.waitForEvent('download');await page.locator('[data-schedule-export=csv]').click();let file=await pending;const csvPath=path.join(artifacts,'areas.csv');await file.saveAs(csvPath);const csv=await fs.readFile(csvPath,'utf8');assert.ok(csv.includes('Кухня'));assert.ok(csv.includes('12,00'));assert.ok(csv.includes('14,00'));
  pending=page.waitForEvent('download');await page.locator('[data-schedule-export=pdf]').click();file=await pending;const reportPath=path.join(artifacts,'areas.pdf');await file.saveAs(reportPath);assert.ok((await fs.readFile(reportPath)).subarray(0,5).toString()==='%PDF-');
  await page.screenshot({path:path.join(artifacts,'area-schedule.png')});await page.locator('#areaScheduleDialog header button').click();await home();
  // Raster underlays and PDF pages are decoded locally, calibrated and preserved in .zamer.
  await open('underlay-tools');await annotation('underlayToolButton');
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=400;c.height=200;const x=c.getContext('2d');x.fillStyle='#ffffff';x.fillRect(0,0,400,200);x.strokeStyle='#205f89';x.lineWidth=4;x.strokeRect(30,30,340,140);x.fillStyle='#205f89';x.font='24px sans-serif';x.fillText('План',140,110);return c.toDataURL('image/png').split(',')[1];});
  await page.locator('#underlayDialog input[type=file]').setInputFiles({name:'План.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('#underlayImportDialog [type=submit],#underlayImportDialog form > button').last().click();
  await page.locator('#underlayDialog form [name=rotation]').fill('90');await page.locator('#underlayDialog form [type=submit]').click();
  saved=await backup('underlay-rotated');const beforeCalibrationWidth=images(saved)[0].width,calibrationScale=saved.view.scale;assert.equal(images(saved).length,1);assert.equal(images(saved)[0].rotation,90);
  await page.locator('#undoButton').click();assert.equal(images(await backup('underlay-undo'))[0].rotation,0);await page.locator('#redoButton').click();
  await annotation('underlayToolButton');await page.locator('#calibrateUnderlayButton').click();
  let box=await page.locator('#cadCanvas').boundingBox();await penTap({x:box.x+140,y:box.y+250});await penTap({x:box.x+240,y:box.y+250});
  await page.locator('#underlayLengthDialog [name=length]').fill('2000');await page.locator('#underlayLengthDialog form button').click();
  saved=await backup('underlay-calibrated');assert.ok(images(saved)[0].width>0);assert.ok(Math.abs(images(saved)[0].width-beforeCalibrationWidth*2000/(100/calibrationScale))<1e-5);
  await page.locator('#exportButton').click();await page.locator('[data-export=pdf]').click();await page.waitForFunction(()=>document.getElementById('pdfPreviewCanvas').dataset.ready==='true');
  await page.screenshot({path:path.join(artifacts,'underlay-pdf-preview.png')});pending=page.waitForEvent('download');await page.locator('#confirmPdfExport').click();file=await pending;const underlayPdf=path.join(artifacts,'underlay.pdf');await file.saveAs(underlayPdf);assert.ok((await fs.readFile(underlayPdf)).toString('latin1').includes('/Subtype /Image'));await page.locator('#closeExportButton').click();
  const {VectorPdf}=await import('../core/vector-pdf.js');const font=await fs.readFile(path.join(__dirname,'../core/fonts/DejaVuSans.ttf'));const document=new VectorPdf(font,font);
  for(const label of ['Первая страница','Вторая страница']){const {ctx}=document.addPage({width:250,height:350});ctx.font='20px sans-serif';ctx.fillText(label,20,80);}
  const twoPages=path.join(artifacts,'two-pages.pdf');await fs.writeFile(twoPages,Buffer.from(await (await document.save()).arrayBuffer()));
  await annotation('underlayToolButton');await page.locator('#underlayDialog input[type=file]').setInputFiles(twoPages);
  await page.waitForFunction(()=>document.querySelector('#underlayImportDialog [name=page]').max==='2');
  await page.locator('#underlayImportDialog [name=page]').fill('2');await page.locator('#underlayImportDialog [name=page]').dispatchEvent('change');
  await page.locator('#underlayImportDialog form > button').last().click();await page.locator('#underlayDialog header button').click();
  saved=await backup('pdf-underlay');assert.equal(images(saved).length,2);assert.ok(images(saved)[1].name.includes('two-pages.pdf · 2'));
  await home();await page.reload({waitUntil:'networkidle'});await open('underlay-tools');const reloaded=await backup('underlays-reloaded');assert.deepEqual(images(reloaded),images(saved));
  await page.screenshot({path:path.join(artifacts,'underlays-on-plan.png')});
  await require('./underlay-objects-browser-scenarios.cjs')({page,home,backup,penTap,artifacts,png});
  await home();await open(previous.projectId);
};
