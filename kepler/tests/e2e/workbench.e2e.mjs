import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startApp, openNew, openSample } from './helpers.mjs';

const command = (page, id) => page.locator(`#wbCommands [data-command="${id}"]`).click();
const space = (page, id) => page.locator(`#workbenchNav [data-workspace="${id}"]`).click();
const settled = (page) => page.waitForSelector('#conceptContent[aria-busy="false"]');
const healthy = async (app) => assert.deepEqual(app.errors, []);

test('classic interface is the default for new and existing preferences, with a working return from experimental UI', async () => {
  const app = await startApp(); const { page } = app;
  try {
    await openSample(page);
    assert.equal(new URL(page.url()).searchParams.has('workbench'), false);
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('workbench-enabled')), false);
    assert.equal(await page.locator('#toolStrip').isVisible(), true);
    const rooms = await page.evaluate(() => window.__kepler.state.project.rooms.map(({id,x,y,w,h})=>({id,x,y,w,h})));
    await page.evaluate(async () => {
      const {setScopedItem} = await import('./ui/storage-scope.js');
      setScopedItem('kepler-classic-ui','false');
      setScopedItem('kepler-workbench-v1',JSON.stringify({workspace:'project',leftOpen:false,inspectorOpen:false}));
      await (await import('./ui/store.js')).flushAutosave();
    });
    await page.reload(); await page.waitForFunction(() => window.__kepler?.state.project?.rooms.length);
    await page.waitForSelector('#startScreen', {state:'hidden'});
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('workbench-enabled')), false);
    assert.deepEqual(await page.evaluate(() => window.__kepler.state.project.rooms.map(({id,x,y,w,h})=>({id,x,y,w,h}))),rooms);
    const url = new URL(page.url()); url.searchParams.set('workbench','on');
    await page.goto(url.href); await page.waitForSelector('#wbToolsToggle');
    await page.click('#startContinue');
    if(!await page.locator('#workbenchPanel').isVisible()) await page.click('#wbToolsToggle');
    await page.click('#wbClassic');
    await page.waitForURL(url => !url.searchParams.has('workbench'));
    await page.waitForFunction(() => window.__kepler?.state.project?.rooms.length);
    await page.click('#startContinue');
    assert.equal(await page.locator('#toolStrip').isVisible(), true);
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('workbench-enabled')), false);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator('#mobileBar').isVisible(), true);
    await healthy(app);
  } finally { await app.close(); }
});

test('new workbench: object inspectors keep one section order and retain real field handlers', async () => {
  const app = await startApp({ width: 1440, height: 1000, workbench: true }); const { page } = app;
  try {
    await openSample(page);
    for (const type of ['room', 'opening', 'item', 'wall']) {
      await page.evaluate(async (type) => {
        const {selectObject} = await import('./ui/tools.js');
        const {state} = window.__kepler;
        if(type==='item') (await import('./ui/render-ergonomics.js')).setErgoPref({on:true});
        const object = type === 'wall' ? state.walls.find(w => !w.hidden) : state.project[{room:'rooms',opening:'openings',item:'items'}[type]][0];
        selectObject(type === 'wall' ? {type,key:object.key,from:object.from} : {type,id:object.id});
      }, type);
      assert.deepEqual(await page.locator('.object-inspector > [data-section]').evaluateAll(nodes => nodes.map(n=>n.dataset.section)), ['relation','geometry','material','advanced']);
      assert.ok(await page.locator('.object-inspector-head h2').textContent());
      assert.equal(await page.locator('.object-inspector input').evaluateAll(nodes=>nodes.every(n=>n.closest('[data-section]') !== null)),true);
      if(type==='item')assert.equal(await page.locator('#ergoItem').evaluate(e=>e.closest('[data-section]').dataset.section),'advanced');
    }
    await page.evaluate(()=>window.__kepler.selectRoom(window.__kepler.state.project.rooms[0].id));
    assert.equal(await page.locator('#roomW').evaluate(e=>e.closest('[data-section]').dataset.section),'geometry');
    assert.equal(await page.locator('#roomCeilLinked').evaluate(e=>e.closest('[data-section]').dataset.section),'relation');
    const before = await page.inputValue('#roomW');
    await page.fill('#roomName','Проверка панели'); await page.locator('#roomName').blur();
    assert.equal(await page.evaluate(()=>window.__kepler.state.project.rooms[0].name),'Проверка панели');
    assert.equal(await page.inputValue('#roomW'),before);
    await page.keyboard.press('Control+z');
    assert.notEqual(await page.evaluate(()=>window.__kepler.state.project.rooms[0].name),'Проверка панели');
    await healthy(app);
  } finally { await app.close(); }
});

test('new workbench: normal walls, catalog placement, properties and toolbar have fixed regions', async () => {
  const app = await startApp({ width: 1440, height: 1000, workbench: true }); const { page } = app;
  try {
    await openNew(page);
    assert.equal(await page.locator('#workbenchNav [data-workspace]').count(), 5);
    await command(page, 'house.wall');
    assert.equal(await page.evaluate(() => window.__kepler.state.tool.wallType), 'exterior');
    const canvas = await page.locator('#canvas').boundingBox();
    const points = [[canvas.x+200,canvas.y+160],[canvas.x+550,canvas.y+160],[canvas.x+550,canvas.y+460],[canvas.x+200,canvas.y+460],[canvas.x+200,canvas.y+160]];
    for (const [x,y] of points) await page.mouse.click(x,y);
    await page.keyboard.press('Enter');
    await command(page, 'house.room');
    await page.mouse.click(canvas.x+370, canvas.y+300);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__kepler.state.project.rooms.length), 1);
    await page.mouse.click(canvas.x+370, canvas.y+300);
    const action = await page.locator('#selectionToolbar').boundingBox();
    const left = await page.locator('#workbenchPanel').boundingBox();
    assert.ok(action.x >= left.x+left.width-1, 'actions start after the library');
    const props = await page.locator('#propsPanel').boundingBox();
    assert.ok(action.x+action.width <= props.x+1, 'actions end before inspector');
    await healthy(app);
  } finally { await app.close(); }
});

test('new workbench: budget drafts survive tabs, analysis, closing, reload and switching variants', async () => {
  const app = await startApp({ width: 1440, height: 1000, workbench: true }); const { page } = app;
  try {
    await openSample(page); await space(page,'project'); await settled(page);
    await command(page,'project.budget'); await settled(page);
    await page.fill('[name="region"]','Бишкек — несохранённое');
    await page.fill('[name="source"]','Предложение подрядчика');
    await command(page,'project.variants'); await settled(page);
    await command(page,'project.budget'); await settled(page);
    assert.equal(await page.inputValue('[name="region"]'),'Бишкек — несохранённое');
    assert.match(await page.locator('.concept-summary').innerText(),/Стоимость не рассчитана/);
    await page.click('#conceptClose');
    await command(page,'project.budget'); await settled(page);
    assert.equal(await page.inputValue('[name="source"]'),'Предложение подрядчика');
    await page.reload(); await page.waitForFunction(() => window.__kepler?.state.project?.rooms.length);
    await space(page,'project'); await command(page,'project.budget'); await settled(page);
    assert.equal(await page.inputValue('[name="region"]'),'Бишкек — несохранённое');
    assert.equal(await page.evaluate(() => window.__kepler.state.project.concept.budget.region),'');
    await page.fill('[name="date"]','2026-11-30');
    await page.click('[data-concept-form="budget"] button[type="submit"]'); await settled(page);
    assert.equal(await page.evaluate(() => window.__kepler.state.project.concept.budget.region),'Бишкек — несохранённое');
    assert.equal(await page.locator('#conceptDraftStatus').innerText(),'Данные проекта');
    await command(page,'project.variants'); await settled(page);
    await page.fill('[data-concept-form="variant"] [name="name"]','Отдельный вариант');
    await page.click('[data-concept-form="variant"] button[type="submit"]'); await settled(page);
    await command(page,'project.budget'); await settled(page);
    await page.fill('[name="region"]','Черновик второго');
    await command(page,'project.variants'); await settled(page);
    const original = await page.evaluate(() => window.__kepler.state.project.variants[0].id);
    await page.click(`[data-concept-action="activate"][data-id="${original}"]`); await settled(page);
    await command(page,'project.budget'); await settled(page);
    assert.equal(await page.inputValue('[name="region"]'),'Бишкек — несохранённое');
    await healthy(app);
  } finally { await app.close(); }
});

test('new workbench: opening/closing view chooser preserves issues; changing mode clears stale actions', async () => {
  const app = await startApp({ width:1440,height:1000,workbench:true });const {page}=app;
  try {
    await openSample(page); await space(page,'checks');
    assert.equal(await page.locator('#issuesPanel').isVisible(),true);
    assert.match(await page.locator('.issues-coverage').innerText(),/из 7/);
    await page.click('#workspaceViewPicker');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#issuesPanel').isVisible(),true);
    await space(page,'house');
    await page.evaluate(() => window.__kepler.selectRoom(window.__kepler.state.project.rooms[0].id));
    assert.equal(await page.locator('#selectionToolbar').isVisible(),true);
    await space(page,'site');
    assert.equal(await page.evaluate(() => window.__kepler.state.selection),null);
    assert.equal(await page.locator('#selectionToolbar').isVisible(),false);
    await healthy(app);
  }finally{await app.close()}
});

test('new workbench: global command search opens canonical export and downloads a real FBX',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);await page.keyboard.press('Control+k');
    await page.fill('#wbGlobalSearch','FBX');
    await page.click('#wbSearchResults [data-command="export.fbx"]');
    assert.match(await page.locator('#wbExportComposition').innerText(),/все этажи/);
    const download=page.waitForEvent('download');await page.click('#wbExportDownload');
    const file=await download;const bytes=await readFile(await file.path());
    assert.equal(bytes.subarray(0,18).toString(),'Kaydara FBX Binary');
    assert.equal(bytes.readUInt32LE(23),7400);
    assert.equal(await page.locator('#workbenchNav [data-workspace="deliverables"]').getAttribute('aria-current'),'page');
    await healthy(app);
  }finally{await app.close()}
});

for(const settings of [{width:768,height:1024},{mobile:true}])test(`new workbench: responsive panels preserve canvas and document navigation · ${settings.mobile?'phone':'tablet'}`,async()=>{
  const app=await startApp({...settings,workbench:true});const {page}=app;
  try{
    await openSample(page);
    assert.ok(await page.locator('#canvas').evaluate(e=>e.clientWidth)>=390);
    await page.click('#wbInspectorToggle');
    assert.equal(await page.locator('#propsPanel').isVisible(),true);
    assert.equal(await page.locator('#workbenchPanel').isVisible(),false);
    await page.click('#wbToolsToggle');
    assert.equal(await page.locator('#workbenchPanel').isVisible(),true);
    assert.equal(await page.locator('#propsPanel').isVisible(),false);
    await page.click('#wbToolsToggle');
    assert.equal(await page.locator('#workbenchPanel').isVisible(),false);
    assert.equal(await page.locator('#propsPanel').isVisible(),false);
    await page.click('#wbToolsToggle');
    await space(page,'project');
    await page.click('#wbToolsToggle');
    if(!await page.locator('#wbCommands').isVisible())await page.click('#wbToolsToggle');
    await command(page,'project.budget');await settled(page);
    assert.equal(await page.locator('[name="region"]').isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await space(page,'deliverables');
    assert.equal(await page.locator('#workbenchPanel').isVisible(),false);
    assert.equal(await page.locator('#propsPanel').isVisible(),true);
    assert.equal(await page.locator('#sheetsAddBtn').isVisible(),true);
    assert.equal(await page.locator('#wbInspectorToggle').getAttribute('aria-expanded'),'true');
    assert.equal(await page.locator('#wbInspectorToggle').textContent(),'К модели');
    await page.click('#wbInspectorToggle');
    assert.equal(await page.locator('body').evaluate(b=>b.classList.contains('wb-document-browser')),false);
    assert.equal(await page.locator('#wbInspectorToggle').textContent(),'Свойства');
    await healthy(app);
  }finally{await app.close()}
});

test('new workbench: facade catalog, analytical modes and sheet workspace use existing editors',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);
    await command(page,'house.facade');
    assert.equal(await page.locator('#canvas3d').isVisible(),true);
    assert.ok(await page.locator('#workbenchPanel [data-facade-kind]').count()>3);
    assert.equal(await page.locator('#workbenchPanel [data-facade-kind]').first().isVisible(),true);
    await page.click('#wbCatalogBack');await space(page,'checks');
    await command(page,'checks.light');
    assert.equal(await page.evaluate(()=>window.__kepler.state.analyticalView.analysis),'light');
    await space(page,'deliverables');
    assert.equal(await page.locator('#sheetsAddBtn').isVisible(),true);
    await command(page,'deliverables.views');
    assert.equal(await page.locator('#viewTree').isVisible(),true);
    await healthy(app);
  }finally{await app.close()}
});

test('new workbench: phone catalog yields to canvas, selection actions stay in the action band and snapping is reachable',async()=>{
  const app=await startApp({mobile:true,workbench:true});const {page}=app;
  try{
    await openSample(page);
    await command(page,'house.window');
    assert.equal(await page.locator('#openingItems').isVisible(),true);
    await page.locator('#openingItems button').first().tap();
    assert.equal(await page.locator('#workbenchPanel').isVisible(),false);
    assert.equal(await page.locator('#mobileCard').isVisible(),false);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>window.__kepler.selectRoom(window.__kepler.state.project.rooms[0].id));
    assert.equal(await page.locator('#workbenchActions #selectionToolbar').isVisible(),true);
    await page.tap('#mobileSnapBtn');
    assert.equal(await page.locator('#mobileSnapRow').isVisible(),true);
    await page.locator('#mobileSnapRow [data-snap="ortho"]').tap();
    await healthy(app);
  }finally{await app.close()}
});

test('new workbench: numeric errors never mutate geometry and Escape restores the last valid field',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);
    await page.evaluate(()=>window.__kepler.selectRoom(window.__kepler.state.project.rooms[0].id));
    const width=await page.inputValue('#roomW');
    await page.fill('#roomW','-20');await page.locator('#roomW').blur();
    assert.equal(await page.locator('#roomW').getAttribute('aria-invalid'),'true');
    assert.equal(await page.evaluate(()=>String(window.__kepler.state.project.rooms[0].w)),width);
    await page.locator('#roomW').focus();await page.keyboard.press('Escape');
    assert.equal(await page.inputValue('#roomW'),width);
    assert.equal(await page.locator('.wb-field-error').count(),0);
    await healthy(app);
  }finally{await app.close()}
});

test('new workbench: window purpose is separate, historical IDs and dimension editing remain supported',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);
    await page.evaluate(async()=>{const {selectObject}=await import('./ui/tools.js');const window=globalThis.__kepler.state.project.openings.find(o=>o.kind==='window');selectObject({type:'opening',id:window.id})});
    assert.equal(await page.locator('#openPurpose').isVisible(),true);
    await page.selectOption('#openPurpose','panoramic');
    assert.ok(['panoramic','french','clerestory','lift-slide'].includes(await page.inputValue('#openType')));
    const before=await page.inputValue('#openW');
    await page.fill('#openW',String(Number(before)+100));await page.locator('#openW').blur();
    assert.equal(await page.inputValue('#openW'),String(Number(before)+100));
    await healthy(app);
  }finally{await app.close()}
});

test('new workbench: selecting a saved view reveals its canvas; sheet assembly remains usable',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);await space(page,'deliverables');
    await command(page,'deliverables.views');
    await page.locator('#viewTree [data-view="3d"]').click();
    assert.equal(await page.locator('#canvas3d').isVisible(),true);
    assert.equal(await page.locator('body').evaluate(b=>b.classList.contains('wb-document-browser')),false);
    const canvas=await page.locator('#canvas3d').boundingBox(),props=await page.locator('#propsPanel').boundingBox();
    assert.ok(canvas.x+canvas.width<=props.x+1);
    await command(page,'deliverables.sheets');
    await page.click('#sheetsAddBtn');
    await page.waitForFunction(()=>window.__kepler.state.sheetOpen?.startsWith('user:'));
    assert.equal(await page.locator('#sheetCanvas').isVisible(),true);
    await healthy(app);
  }finally{await app.close()}
});

test('new workbench: walkthrough temporarily expands scene and restores the editor on exit',async()=>{
  const app=await startApp({width:1440,height:1000,workbench:true});const {page}=app;
  try{
    await openSample(page);await page.click('#wbModelView');
    const initial=await page.locator('#canvas3d').boundingBox();
    await page.click('#v3Walk');
    await page.waitForFunction(()=>document.body.classList.contains('v3-walk-choosing'));
    assert.equal(await page.locator('#propsPanel').isVisible(),false);
    assert.equal(await page.locator('#workbenchPanel').isVisible(),false);
    const expanded=await page.locator('#canvas3d').boundingBox();
    assert.ok(expanded.width>initial.width+400);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.body.classList.contains('v3-walk-choosing'));
    assert.equal(await page.locator('#propsPanel').isVisible(),true);
    await healthy(app);
  }finally{await app.close()}
});
