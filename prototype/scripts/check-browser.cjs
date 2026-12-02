// UI regressions in the offline Android shell. No account or hardware is required.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const artifacts = process.env.BROWSER_ARTIFACTS || path.join(os.tmpdir(), 'zamer-browser-artifacts');
const line = (id, x1, y1, x2, y2) => ({ id, type: 'line', layer: 'measure', x1, y1, x2, y2 });
async function freePort() { const server = net.createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port; }
async function main() {
  await fs.mkdir(artifacts, { recursive: true });
  const data = await fs.mkdtemp(path.join(os.tmpdir(), 'zamer-ui-')); const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLog = ''; server.stdout.on('data', value => { serverLog += value; }); server.stderr.on('data', value => { serverLog += value; });
  let browser, page;
  const errors = [];
  try {
    await Promise.race([new Promise(resolve => server.stdout.once('data', resolve)), new Promise((_, reject) => setTimeout(() => reject(new Error('Server did not start: ' + serverLog)), 10000).unref())]);
    browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    page = await context.newPage(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.ZamerAndroid = { setTheme() {}, spenState: () => JSON.stringify({ supported: false, active: false }) };
      if (localStorage.getItem('zamer.ui.seed')) return;
      localStorage.setItem('zamer.ui.seed', '1'); localStorage.setItem('zamer.homeTheme', '"dark"');
      const now = new Date().toISOString();
      const line = (id,x1,y1,x2,y2) => ({ id,type:'line',layer:'measure',x1,y1,x2,y2 });
      const project = { version:2,projectId:'inspection',clientId:'offline',name:'Проверка',createdAt:now,savedAt:now,serverSavedAt:now,revision:1,baseRevision:1,theme:'dark',
        view:{scale:.085,panX:80,panY:80},snaps:['end','polar'],entities:[line('a',0,0,1000,0),line('b',1001,0,2000,0),line('c',1000,0,0,0),
          {id:'open',type:'polyline',layer:'measure',closed:false,points:[{x:0,y:1000},{x:1000,y:1000},{x:1000,y:1500}]},
          {...line('dim',0,2000,1000,2000),layer:'dimensions',refStart:{entityId:'missing',pointKey:'start'}}] };
      localStorage.setItem('zamer.apk.project.v1.inspection', JSON.stringify(project));
      localStorage.setItem('zamer.apk.projects.v1', JSON.stringify([{id:'inspection',name:project.name,revision:1,updatedAt:now,entityCount:project.entities.length}]));
    });
    const home = async () => { await page.locator('#backToProjectsButton').click(); await page.locator('#projectHome').waitFor({state:'visible'}); };
    const download = async (type, name) => {
      if (!await page.locator('#exportSheet').isVisible()) await page.locator('#exportButton').click();
      const pending = page.waitForEvent('download'); pending.catch(()=>{}); await page.locator(`[data-export="${type}"]`).click(); const file = await pending;
      const filename = path.join(artifacts,name); await file.saveAs(filename); await page.locator('#closeExportButton').click(); return fs.readFile(filename);
    };
    const backup = async name => JSON.parse(await download('zamer', name + '.zamer'));
    const pointer = async (type, point, pointerType='pen', buttons=0) => page.locator('#cadCanvas').dispatchEvent(type, {pointerId: pointerType==='touch'?2:1, pointerType, isPrimary:true, button:0, buttons, clientX:point.x,clientY:point.y,width:4,height:4});
    const penTap = async point => { await pointer('pointerdown',point,'pen',1); await pointer('pointerup',point); };
    await page.goto(`http://127.0.0.1:${port}/?apk=1`, {waitUntil:'networkidle'});
    await page.locator('#projectHome').waitFor({state:'visible'});
    await page.locator('#createBlankProjectButton').click(); await page.locator('#projectTemplatesDialog').waitFor({state:'visible'});
    await page.screenshot({path:path.join(artifacts,'templates.png')});
    await page.locator('[data-template="furniture"]').click(); await page.locator('.project-dialog input').fill('Мебель — UI'); await page.locator('.project-dialog [type="submit"]').click();
    await page.locator('#exportButton').waitFor({state:'visible'});
    let project = await backup('template'); assert.equal(project.measurementSettings.printScale,'10'); assert.equal(project.measurementSettings.unit,'mm'); assert.equal(project.customLineLayers.length,3);
    // Pen contacts draw; a hovering pen updates direction without requiring a click.
    await page.locator('.tool[data-tool="line"]').click();
    const box=await page.locator('#cadCanvas').boundingBox(); const start={x:180,y:box.y+250}, end={x:290,y:box.y+250};
    await penTap(start); await pointer('pointermove',end);
    await page.waitForFunction(()=>document.getElementById('draftMetricLabels')?.hidden===false);
    await penTap(end); await page.locator('#undoButton').click(); assert.equal(await page.evaluate(()=>window.zamerDebug.entityCount()),0);
    await page.locator('#redoButton').click(); assert.equal(await page.evaluate(()=>window.zamerDebug.entityCount()),1);
    // Cancelling a command must keep its already accepted geometry.
    await page.locator('#cadCanvas').press('Escape');
    project = await backup('pen-line'); assert.equal(project.entities.length,1); assert.ok(Math.abs(project.entities[0].y2-project.entities[0].y1)<1e-7);
    // Deletion and undo must invalidate entity lookup membership.
    const selectedLine=project.entities[0]; const hit={x:(selectedLine.x1+selectedLine.x2)/2*project.view.scale+project.view.panX,y:box.y+(selectedLine.y1+selectedLine.y2)/2*project.view.scale+project.view.panY};
    await penTap(hit); await page.locator('#quickDeleteTool').click(); assert.equal(await page.evaluate(()=>window.zamerDebug.entityCount()),0);
    await page.locator('#undoButton').click(); assert.equal(await page.evaluate(()=>window.zamerDebug.entityCount()),1);
    await page.locator('#redoButton').click(); assert.equal(await page.evaluate(()=>window.zamerDebug.entityCount()),0);
    await page.locator('#undoButton').click(); assert.equal(await page.evaluate(()=>window.zamerDebug.entityCount()),1);
    project=await backup('restored-selection');
    const savedView={...project.view};
    // Native hover and a small finger contact coexist: the finger pans the view.
    await page.evaluate(point=>window.dispatchEvent(new CustomEvent('zamer-spen-hover',{detail:{hovering:true,x:point.x,y:point.y,width:innerWidth,height:innerHeight}})),end);
    await pointer('pointerdown',{x:280,y:box.y+320},'touch',1); await pointer('pointermove',{x:310,y:box.y+350},'touch',1); await pointer('pointerup',{x:310,y:box.y+350},'touch');
    project = await backup('finger-pan'); assert.equal(project.entities.length,1); assert.ok(Math.abs(project.view.panX-savedView.panX)>10);
    await home();
    const card=page.locator('.project-card').filter({hasText:'Мебель — UI'}); await card.locator('.project-card-menu').click(); await page.locator('[data-project-action="organize"]').click();
    const form=page.locator('#projectOrganizationForm'); await form.locator('[name="folder"]').fill('Заказы'); await form.locator('[name="client"]').fill('Иванов'); await form.locator('[name="floor"]').fill('2'); await form.locator('[name="favorite"]').check(); await form.locator('[type="submit"]').click();
    await page.locator('#projectOrganizationDialog').waitFor({state:'hidden'}); await page.locator('#projectOrganizationFilters button').filter({hasText:'Избранное'}).click(); assert.equal(await page.locator('.project-card').count(),1);
    await page.locator('#projectSearchInput').fill('иванов'); assert.equal(await page.locator('.project-card').count(),1); const overflow=await page.locator('.project-card-location').evaluate(node=>{const text=node.textContent;node.textContent='Длинное название '.repeat(20);const card=node.closest('.project-card');const overflow=card.scrollWidth>card.clientWidth+1;node.textContent=text;return overflow;}); assert.equal(overflow,false); await page.screenshot({path:path.join(artifacts,'organized-project.png')}); await page.reload(); await page.locator('#projectHome').waitFor({state:'visible'});
    await page.locator('.project-card').filter({hasText:'Мебель — UI'}).locator('.project-card-open').click();
    project=await backup('organized'); assert.deepEqual(project.organization,{folder:'Заказы',client:'Иванов',floor:'2',favorite:true});
    await home(); await page.locator('#projectSearchInput').fill(''); await page.locator('.project-card[data-project-id="inspection"] .project-card-open').click();
    const before=await backup('before-inspection'); await page.locator('#projectSettingsButton').click(); await page.locator('#openDrawingCheck').click();
    assert.equal(await page.locator('[data-kind="gap"]').count(),1); assert.equal(await page.locator('[data-kind="duplicate"]').count(),1); assert.equal(await page.locator('[data-kind="lost-anchor"]').count(),1); assert.equal(await page.locator('[data-kind="open-polyline"]').count(),1);
    await page.screenshot({path:path.join(artifacts,'drawing-check.png')});
    await page.locator('[data-kind="lost-anchor"]').click(); assert.equal(await page.locator('#drawingCheckDialog').isVisible(),false);
    const after=await backup('after-inspection'); assert.deepEqual(after.entities,before.entities);
    // Real PDF export goes through the renderer and the download, not a layout mock.
    await page.locator('#exportButton').click(); await page.locator('[data-export="pdf"]').click();
    await page.locator('[data-pdf-control=paper]').click(); await page.locator('#pdfPaperDialog [data-value=A3]').click(); await page.waitForFunction(()=>document.getElementById('pdfPreviewCanvas').dataset.ready==='true'); if(await page.locator('[data-pdf-control=orientation] small').textContent()==='Книжн.') { await page.locator('[data-pdf-control=orientation]').click(); await page.waitForFunction(()=>document.getElementById('pdfPreviewCanvas').dataset.ready==='true'); } await page.locator('[data-pdf-control=orientation]').click();
    await page.locator('#exportScaleOpener').click(); await page.locator('#exportScalePicker [data-scale="5"]').click(); await page.locator('[data-pdf-control=tiled]').click(); await page.locator('[data-pdf-control=editStamp]').click(); await page.locator('#pdfDesigner').fill('Автор'); await page.locator('#pdfDrawingNumber').fill('М-1'); await page.locator('#pdfStampDialog [type=submit]').click(); await page.waitForFunction(()=>document.getElementById('pdfPreviewCanvas').dataset.ready==='true');
    const previewPages=Number(await page.locator('#pdfPreviewCanvas').getAttribute('data-pages'));assert.ok(previewPages>1);await page.locator('#pdfNextPage').click();await page.waitForFunction(()=>document.getElementById('pdfPreviewCanvas').dataset.page==='1'&&document.getElementById('pdfPreviewCanvas').dataset.ready==='true');await page.locator('#pdfPreviousPage').click();await page.waitForFunction(()=>document.getElementById('pdfPreviewCanvas').dataset.page==='0'&&document.getElementById('pdfPreviewCanvas').dataset.ready==='true');
    await page.screenshot({path:path.join(artifacts,'pdf-settings.png')});
    const pending=page.waitForEvent('download',{timeout:30000}); await page.locator('#confirmPdfExport').click(); const pdf=await pending; const pdfFile=path.join(artifacts,'tiled-a3.pdf'); await pdf.saveAs(pdfFile);
    const bytes=await fs.readFile(pdfFile); const text=bytes.toString('latin1'); assert.ok(text.startsWith('%PDF-')); const pages=[...text.matchAll(/\/Type \/Page\b/g)].length; assert.ok(pages>1);assert.equal(pages,previewPages);
    const media = text.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)/); assert.ok(media && Math.abs(Number(media[1])-841.88976)<.01 && Math.abs(Number(media[2])-1190.55118)<.01, 'A3 page dimensions');
    await page.locator('#closeExportButton').click(); project=await backup('pdf-options'); assert.equal(project.plotSettings.paper,'A3'); assert.equal(project.plotSettings.tiled,true); assert.equal(project.plotSettings.designer,'Автор');
    await home(); await page.reload(); await page.locator('.project-card[data-project-id="inspection"] .project-card-open').click(); project=await backup('reloaded'); assert.equal(project.plotSettings.drawingNumber,'М-1'); assert.equal(project.plotSettings.orientation,'portrait');
    await require('./workflow-browser-scenarios.cjs')({page,home,backup,download,penTap,artifacts});
    await require('./line-pattern-browser-scenarios.cjs')({page,home,backup,artifacts});
    await require('./quick-line-browser-scenarios.cjs')({page,home,backup,penTap,artifacts});
    await require('./drawing-style-browser-scenarios.cjs')({page,home,backup,download,artifacts});
    await require('./layers-hatching-browser-scenarios.cjs')({page,home,backup,download,penTap,artifacts});
    await require('./hatch-pdf-browser-scenarios.cjs')({page,home,backup,penTap,artifacts});
    await require('./drafting-tools-browser-scenarios.cjs')({page,home,backup,penTap,artifacts});
    await require('./reference-scale-browser-scenarios.cjs')({page,home,backup,penTap,artifacts});
    // Phone and desktop layouts keep modal controls inside the viewport in both themes.
    for (const theme of ['light','dark']) {
    await page.locator('#themeButton').click();
    for (const width of [360,768,1280]) {
      await page.setViewportSize({width,height:900}); await page.locator('#projectSettingsButton').click(); await page.locator('#openDrawingCheck').click();
      const overflow=await page.locator('#drawingCheckDialog').evaluate(node=>node.scrollWidth>node.clientWidth+1); assert.equal(overflow,false,`checker overflow at ${width}`); if(width===360)await page.screenshot({path:path.join(artifacts,`checker-${theme}.png`)}); await page.locator('#drawingCheckDialog header button').click();
      await page.locator('.tool[data-tool="line"]').click();
      const canvasRect=await page.locator('#cadCanvas').boundingBox();
      const first={x:canvasRect.x+canvasRect.width*.4,y:canvasRect.y+130};
      await penTap(first);
      await page.evaluate(point=>window.dispatchEvent(new CustomEvent('zamer-spen-hover',{detail:{hovering:true,x:point.x+60,y:point.y+35,width:innerWidth,height:innerHeight}})),first);
      await page.locator('#inlineEditors').waitFor({state:'visible'});
      assert.equal(await page.locator('#commandDock').count(),0);
      const metricBox=await page.locator('#cornerMetrics').boundingBox();
      assert.ok(metricBox.y>=canvasRect.y && metricBox.y+metricBox.height<canvasRect.y+160,`compact top input at ${width}`);
      const input=page.locator('#lengthInput');
      await input.fill('400');
      await page.evaluate(()=>window.dispatchEvent(new CustomEvent('zamer-ime-insets',{detail:{visible:true,availableHeight:480}})));
      for(const selector of ['#lengthInput','#angleInput','#keyboardConfirmButton']) {
        const bounds=await page.locator(selector).boundingBox();
        assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=width+1 && bounds.y>=0 && bounds.y+bounds.height<=480,`${selector} above keyboard at ${width}`);
      }
      if(width===360)await page.screenshot({path:path.join(artifacts,`parameters-keyboard-${theme}.png`)});
      await page.locator('#keyboardConfirmButton').click();
      await page.evaluate(()=>window.dispatchEvent(new CustomEvent('zamer-ime-insets',{detail:{visible:false,availableHeight:innerHeight}})));
      await page.locator('#escapeSelectButton').click();
    }
    }
    const activity=await fs.readFile(path.join(root,'../android-offline/app/src/main/java/com/zamercad/offline/MainActivity.java'),'utf8');
    const scriptDeclaration=activity.match(/HANDLE_BACK_SCRIPT =([\s\S]*?);\n/)[1];
    const backScript=[...scriptDeclaration.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(match=>JSON.parse(match[0])).join('');
    await page.locator('#projectSettingsButton').click(); await page.locator('#openDrawingCheck').click();
    assert.equal(await page.evaluate(script=>eval(script),backScript),true); assert.equal(await page.locator('#drawingCheckDialog').isVisible(),false); assert.equal(await page.locator('#projectHome').isVisible(),false);
    const offlineContext=await browser.newContext(); const offlinePage=await offlineContext.newPage(); offlinePage.on('pageerror',error=>errors.push(error.message));
    await offlinePage.goto(`http://127.0.0.1:${port}/`,{waitUntil:'networkidle'});
    await offlinePage.evaluate(()=>navigator.serviceWorker.ready); await offlinePage.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
    const cached=await offlinePage.evaluate(async()=>Boolean(await caches.match('./core/project-toolkit-ui.js'))); assert.equal(cached,true);
    await offlineContext.setOffline(true); await offlinePage.reload({waitUntil:'networkidle'}); await offlinePage.locator('#authScreen').waitFor({state:'visible'}); await offlineContext.close();
    assert.deepEqual(errors,[]); console.log(`Browser regressions passed; PDF has ${pages} pages. Artifacts: ${artifacts}`);
  } catch(error) {
    if(page) { await page.screenshot({path:path.join(artifacts,'failure.png'),fullPage:true}).catch(()=>{}); await fs.writeFile(path.join(artifacts,'failure.txt'),JSON.stringify({error:String(error),errors,serverLog},null,2)); }
    throw error;
  } finally { await browser?.close(); server.kill(); await fs.rm(data,{recursive:true,force:true}); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
