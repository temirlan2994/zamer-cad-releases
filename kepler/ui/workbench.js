import { COMMANDS, WORKSPACES, commandById, commandUnavailable, initialWorkbenchState, searchCommands } from '../core/workbench.js';
import { floorAnalyticalViewId } from '../core/analytical-views.js';
import { applyViewPreset, viewIdOf } from '../core/view-display.js';
import { sortedLevels } from '../core/model.js';
import { state } from './state.js';
import { el, escapeHtml as esc, toast } from './dom.js';
import { getScopedItem, setScopedItem } from './storage-scope.js';
import { openConceptWorkspace } from './concept-workspace.js';
import { openHomeMission, openAnalyticalView, closeAnalyticalView } from './project-route.js';
import { activateSiteTool } from './toolstrip.js';
import { activeViewTitle, openView } from './props-views.js';
import { renderProps } from './props.js';
import { renderSelectionToolbar } from './selection-toolbar.js';
import { cancelTool, selectObject } from './tools.js';
import { setEditorMode } from './modes.js';
import { activeViewId } from './props-views.js';
import { fitView } from './view.js';
import { addLevel, switchLevel } from './levels.js';
import { is3dOpen } from './view3d.js';
import { setIssuesOpen } from './issues.js';
import { handleExport } from './files.js';
import { closeSheets, isPhone, toggleSheet } from './mobile.js';
import { startLandscapeArray } from './landscape-array.js';
import { labelLandscapeSelection } from './landscape.js';
import { startSectionTool } from './landscape-section.js';
import { flushAutosave, tweak } from './store.js';
import { bindNumericInputs } from './numeric-input.js';
import { viewIcon } from './workspace-view-menu.js';

const PREF = 'kepler-workbench-v1';
let wb, panel, commands, search, palette, lastFocus, queued = false, bound = false, availability = '', paletteExecuting = false;
const click = (id) => el(id)?.click();
function savePreference() {
  try { setScopedItem(PREF, JSON.stringify({ workspace: wb.workspace, leftOpen: wb.leftOpen, inspectorOpen: wb.inspectorOpen })); } catch { /* optional preference */ }
}
function closeTasks(keepConcept = false) {
  if (!keepConcept && el('conceptDialog').open) el('conceptDialog').close();
  if (!el('projectRoutePanel').hidden) click('projectRouteClose');
  el('workbenchExportPanel').hidden = true;
}
function showInspector(tab = 'props') {
  wb.inspectorOpen = true;
  if (window.innerWidth < 1100) wb.leftOpen = false;
  setIssuesOpen(false);
  state.propsTab = tab;
  renderProps();
  if (isPhone()) toggleSheet('props');
  sync();
}
export function setWorkbenchWorkspace(id, { keepTask = false } = {}) {
  if (!wb || !WORKSPACES.some((space) => space.id === id)) return;
  const changed = wb.workspace !== id;
  if (!keepTask) closeTasks();
  if (changed) {
    if (id !== 'checks') setIssuesOpen(false);
    state.propsTab = 'props';
    cancelTool();
    selectObject(null);
    wb.command = null;
    wb.catalog = false;
    wb.query = '';
    search.value = '';
    closeSheets();
  }
  wb.workspace = id;
  if (!keepTask) {
    if (id === 'house' && !is3dOpen()) openView(`plan:${state.project.activeLevel}`);
    if (id === 'site' && !is3dOpen() && !['site', 'landscape'].includes(state.modeName)) openView('site');
    if (id === 'project') openConceptWorkspace('overview');
    if (id === 'checks') { wb.inspectorOpen = true; if (innerWidth < 1100) wb.leftOpen = false; setIssuesOpen(true); }
    if (id === 'deliverables') {
      wb.documentBrowser = true;
      wb.inspectorOpen = true;
      if (innerWidth < 1100) wb.leftOpen = false;
      state.propsTab = 'sheets'; renderProps();
    }
  }
  if (changed) renderProps();
  renderCommands(); sync(); savePreference();
}
function prepareMode(mode) {
  if (!mode) return;
  if (mode === 'plan') openView(`plan:${state.project.activeLevel}`);
  else {
    if (is3dOpen()) openView(mode);
    else setEditorMode(mode);
  }
}
async function executeCommand(id) {
  const command = commandById(id);
  if (!command || !wb) return false;
  const unavailable = commandReason(command);
  if (unavailable) { toast(unavailable, true); return false; }
  if (palette.open) { paletteExecuting = true; palette.close(); }
  closeTasks(command.action === 'concept');
  if (command.workspace !== 'common') {
    if (wb.workspace !== command.workspace && !command.requires) { cancelTool(); setIssuesOpen(false); state.propsTab = 'props'; selectObject(null); }
    wb.workspace = command.workspace;
    wb.query = ''; search.value = '';
  }
  wb.command = id;
  wb.catalog = false;
  closeSheets();
  // A click on a command and a click on the classic toolbar use the same handler.
  prepareMode(command.mode);
  switch (command.action) {
    case 'concept':
      openConceptWorkspace(command.target);
      break;
    case 'mission':
      openHomeMission(command.target, command.mission, el('workbenchPanel'));
      break;
    case 'analysis':
      openAnalyticalView(floorAnalyticalViewId(command.target, state.project.activeLevel), { showProperties: true });
      wb.inspectorOpen = true;
      break;
    case 'button': {
      const target = el(command.target);
      if (!target || target.disabled) { toast(target?.title || 'Команда недоступна в текущем контексте', true); return false; }
      target.click();
      if (command.wallType && state.tool?.kind === 'wall') {
        state.tool.wallType = command.wallType;
        state.tool.thickness = state.project.settings[command.wallType] || (command.wallType === 'exterior' ? 400 : 100);
        renderProps();
      }
      wb.catalog = ['boundRoomBtn', 'doorToolBtn', 'windowToolBtn', 'furnitureToolBtn'].includes(command.target);
      break;
    }
    case 'open-file': el('fileInput').click(); break;
    case 'view': openView(command.target); break;
    case 'level': addLevel(); showInspector(); break;
    case 'site':
      prepareMode('site');
      activateSiteTool(command.target);
      wb.catalog = command.target === 'entry';
      if (command.target === 'underlay') { selectObject(null); showInspector(); }
      break;
    case 'landscape':
      prepareMode('landscape');
      el('lsSearch').value = '';
      document.querySelector(`[data-ls-cat="${command.target}"]`)?.click();
      if (command.search) { el('lsSearch').value = command.search; el('lsSearch').dispatchEvent(new Event('input')); }
      wb.catalog = true;
      break;
    case 'quick':
      prepareMode('landscape');
      document.querySelector(`[data-ls-quick="${command.target}"]`).click();
      wb.inspectorOpen = true;
      break;
    case 'stair-part':
      selectObject({ ...state.selection, part: state.selection.part || 'step-1' });
      showInspector();
      break;
    case 'porch':
      prepareMode('landscape');
      toast('Выберите входную дверь или её крыльцо на плане. Площадка связана с дверью.');
      showInspector();
      break;
    case 'landscape-tool':
      prepareMode('landscape');
      if (command.target === 'array') startLandscapeArray();
      else if (command.target === 'callout') labelLandscapeSelection();
      else startSectionTool();
      wb.inspectorOpen = true;
      break;
    case 'inspect':
      if (command.mode) prepareMode(command.mode);
      if (command.target) selectObject(null);
      showInspector();
      if (command.target) {
        const section = el(command.target) || (command.target === 'levelSection' ? el('projectSection') : null);
        if (section) { section.open = true; section.scrollIntoView({ block: 'nearest' }); }
      }
      break;
    case 'props': wb.documentBrowser = command.workspace === 'deliverables'; showInspector(command.target); break;
    case 'issues':
      if (el('issuesPanel').hidden) click('issuesBtn');
      wb.inspectorOpen = true;
      break;
    case 'facade':
      openView('3d');
      wb.catalog = true;
      el('v3Facade').open = true;
      break;
    case 'walk': openView('3d'); click('v3Walk'); break;
    case 'selection':
      document.querySelector(`#selectionToolbar [data-selection-action="${command.target}"]`).click();
      break;
    case 'display-preset':
      tweak(() => applyViewPreset(state.project, viewIdOf(state.project, state.modeName), command.target));
      renderProps();
      break;
    case 'fit': is3dOpen() ? click('v3Fit') : fitView(); break;
    case 'export-panel': showExportPanel(); break;
    case 'export':
      if (command.target === 'project' || command.target === 'landscape-csv') await handleExport(command.target);
      else showExportPanel(command.target);
      break;
    default: return false;
  }
  if (window.innerWidth < 1100) wb.leftOpen = false;
  if (wb.catalog) { wb.leftOpen = true; if (window.innerWidth < 1100) wb.inspectorOpen = false; }
  renderCommands(); sync(); savePreference();
  return true;
}
export async function executeWorkbenchCommand(id) {
  try { return await executeCommand(id); }
  catch (error) { toast(`Не удалось выполнить команду: ${error.message}`, true); return false; }
}
function commandReason(command) {
  const reason = commandUnavailable(command, state);
  if (reason) return reason;
  if (command.action === 'selection') { const button = document.querySelector(`#selectionToolbar [data-selection-action="${command.target}"]`); if (!button || button.disabled) return button?.title || 'Операция недоступна для выбранного объекта'; }
  return null;
}
function commandMarkup(command) {
  const reason = commandReason(command);
  return `<button type="button" data-command="${command.id}"${reason ? ' aria-disabled="true"' : ''}${wb.command === command.id ? ' aria-current="true"' : ''} title="${esc(reason || command.title)}"><span>${esc(command.title)}</span>${reason ? `<small>${esc(reason)}</small>` : ''}</button>`;
}
function renderCommands() {
  if (!commands) return;
  const matches = searchCommands(wb.query, wb.query ? null : wb.workspace);
  const groups = new Map();
  for (const command of matches) {
    if (!wb.query && command.requires === 'selection' && commandReason(command)) continue;
    const title = wb.query ? `${WORKSPACES.find((w) => w.id === command.workspace)?.title || 'Общее'} · ${command.group}` : command.group;
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(command);
  }
  const focused = document.activeElement?.closest('#wbCommands [data-command]')?.dataset.command;
  const scroll = commands.scrollTop;
  commands.innerHTML = groups.size ? [...groups].map(([title, list]) => `<section><h3>${esc(title)}</h3>${list.map(commandMarkup).join('')}</section>`).join('') : '<p class="empty-hint">Команда не найдена. Попробуйте «окно», «калитка» или «FBX».</p>';
  commands.scrollTop = scroll;
  if (focused) commands.querySelector(`[data-command="${focused}"]`)?.focus({ preventScroll: true });
  el('wbSearchCount').textContent = wb.query ? `Найдено команд: ${matches.length}` : '';
}
function updateViewBar() {
  const level = el('wbLevelSelect'), title = el('wbViewTitle');
  const levels = sortedLevels(state.project);
  const signature = JSON.stringify(levels.map((l) => [l.id, l.name]));
  if (level.dataset.signature !== signature) {
    level.innerHTML = levels.map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
    level.dataset.signature = signature;
  }
  level.value = state.project.activeLevel;
  title.textContent = state.sheetOpen ? 'Лист альбома' : activeViewTitle();
  const id = activeViewId();
  el('wbPlanView').setAttribute('aria-pressed', String(Boolean(id?.startsWith('plan:') || ['site', 'landscape', 'roofplan'].includes(id))));
  el('wbModelView').setAttribute('aria-pressed', String(id === '3d'));
}
function sync() {
  if (!wb || !state.project) return;
  const body = document.body;
  body.dataset.workspace = wb.workspace;
  const narrow = window.innerWidth < 1100;
  // A panel hidden by the narrow layout must not reopen when its sibling closes.
  if (narrow && wb.leftOpen) wb.inspectorOpen = false;
  body.classList.toggle('wb-left-open', wb.leftOpen);
  body.classList.toggle('wb-inspector-open', wb.inspectorOpen && (!narrow || !wb.leftOpen));
  body.classList.toggle('wb-catalog', wb.catalog);
  body.classList.toggle('wb-facade', wb.catalog && wb.command === 'house.facade');
  if (state.selection && wb.workspace === 'deliverables') wb.documentBrowser = false;
  body.classList.toggle('wb-document-browser', Boolean(wb.documentBrowser));
  body.classList.toggle('wb-sheet-open', Boolean(state.sheetOpen));
  body.classList.toggle('wb-export-open', !el('workbenchExportPanel').hidden);
  for (const button of document.querySelectorAll('#workbenchNav [data-workspace]')) {
    const selected = button.dataset.workspace === wb.workspace;
    button.setAttribute('aria-current', selected ? 'page' : 'false');
  }
  el('wbPanelTitle').textContent = wb.catalog ? 'Библиотека' : WORKSPACES.find((space) => space.id === wb.workspace).title;
  el('wbCatalogBack').hidden = !wb.catalog;
  el('wbToolsToggle').setAttribute('aria-expanded', String(wb.leftOpen));
  el('wbInspectorToggle').setAttribute('aria-expanded', String(wb.inspectorOpen && (!narrow || !wb.leftOpen)));
  el('wbInspectorToggle').textContent = wb.documentBrowser && wb.workspace === 'deliverables' ? 'К модели' : 'Свойства';
  updateViewBar();
  const selectedStair = !commandUnavailable(commandById('site.edit-step'), state);
  el('wbContext').textContent = state.selection?.part ? `Часть объекта · ${state.selection.part === 'landing' ? 'Площадка' : `Ступень ${state.selection.part.slice(5)}`}`
    : state.selection ? 'Выбран объект' : state.tool ? 'Активен инструмент' : `Вид · ${activeViewTitle()}`;
  if (selectedStair) {
    const edit = document.createElement('button'); edit.type = 'button';
    edit.textContent = state.selection.part ? '← Вся лестница' : 'Редактировать ступени';
    edit.addEventListener('click', () => { const sel = { ...state.selection }; if (sel.part) delete sel.part; else sel.part = 'step-1'; selectObject(sel); sync(); });
    el('wbContext').append(edit);
  }
  const sofa = isPhone() && state.selection?.type === 'item' ? state.project.items.find((item) => item.id === state.selection.id && item.comp?.type === 'sofa') : null;
  if (sofa) {
    const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = state.phoneSofaEdit === sofa.id ? 'Завершить правку модулей' : 'Редактировать модули дивана';
    edit.addEventListener('click', () => { closeSheets(); click('mobileSofaModules'); sync(); }); el('wbContext').append(edit);
  }
  const nextAvailability = JSON.stringify([state.selection, Boolean(state.project.site?.underlay), state.editLocked]);
  if (availability !== nextAvailability) { availability = nextAvailability; renderCommands(); }
  el('workbenchPanel').setAttribute('aria-label', `${WORKSPACES.find((space) => space.id === wb.workspace).title}: инструменты и библиотека`);
  el('wbTaskStatus').textContent = (commandById(wb.command)?.title || 'Выберите объект или инструмент')
    + (state.annotationHidden ? ` · Скрыто пересекающихся подписей: ${state.annotationHidden}. Приблизьте план или включите «Все доступные».` : '');
  el('wbTaskStatus').title=el('wbTaskStatus').textContent;
}
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; sync(); });
}
function showExportPanel(format = 'fbx') {
  el('workbenchExportPanel').hidden = false;
  el('wbExportFormat').value = format;
  updateExportDescription();
  el('wbExportFormat').focus({preventScroll:true});
}
function updateExportDescription() {
  const kind = el('wbExportFormat').value;
  const model = ['fbx', 'ifc', 'json', 'dxf-revit'].includes(kind);
  el('wbExportComposition').textContent = model
    ? 'Вся модель: все этажи, мебель, участок и ландшафт. Видимость на экране и выделение не ограничивают состав файла.'
    : kind === 'sheet-png' ? 'Текущий лист. Выберите нужный лист перед сохранением.' : kind === 'sheet-pdf' ? 'Все листы текущего альбома.' : 'Состав определяется выбранной ведомостью или комплектом. Исходный проект продолжает храниться отдельно.';
  el('wbExportUnits').textContent = model ? 'Геометрия в миллиметрах. Оси и начало координат — по формату обмена. FBX: бинарный 7.4; IFC: IFC4.' : 'Масштаб и единицы — по настройкам листа или ведомости.';
}
function bindExportPanel(workspace) {
  const formats = [['fbx', '3D-модель FBX'], ['ifc', 'Модель BIM IFC4'], ['dxf', 'Планы этажей DXF'], ['dxf-site', 'Генплан DXF'], ['sheet-pdf', 'Альбом PDF'], ['sheet-png', 'Лист PNG'], ['json', 'Для Revit JSON'], ['dxf-revit', 'Слои Revit DXF'], ['schedule-csv', 'Помещения CSV'], ['landscape-csv', 'Ландшафт CSV'], ['zip', 'Комплект ZIP'], ['solar-report', 'Световой отчёт']];
  const node = el('workbenchExportPanel'); node.hidden = true;
  node.setAttribute('aria-label', 'Экспорт проекта');
  node.innerHTML = `<header><div><small>Выдача</small><h1>Экспорт проекта</h1></div><button type="button" id="wbExportClose" aria-label="Закрыть экспорт">×</button></header><div class="wb-document-body"><label>Формат файла<select id="wbExportFormat">${formats.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label><h2>Состав</h2><p id="wbExportComposition"></p><p id="wbExportUnits" class="hint"></p><p>FBX передаёт геометрию и материалы. Для продолжения редактирования сохраните также файл проекта .kepler.json.</p><button type="button" class="primary" id="wbExportDownload">Подготовить и скачать</button><p role="status" id="wbExportStatus"></p><h2>Последние выгрузки</h2><ol id="wbExportHistory"></ol></div>`;
  workspace.append(node);
  const close = () => { node.hidden = true; sync(); el('exportBtn').focus({preventScroll:true}); };
  el('wbExportClose').addEventListener('click', close);
  node.addEventListener('keydown',(event)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}});
  el('wbExportFormat').addEventListener('change', updateExportDescription);
  el('wbExportDownload').addEventListener('click', async () => {
    const button = el('wbExportDownload'), kind = el('wbExportFormat').value;
    button.disabled = true; el('wbExportStatus').textContent = 'Подготавливаем файл…';
    try {
      const result = await handleExport(kind);
      el('wbExportStatus').textContent = result.message;
      if (result.status === 'saved') {
        const li = document.createElement('li');
        li.textContent = `${result.filename} · ${new Date().toLocaleTimeString('ru-RU')}`;
        el('wbExportHistory').prepend(li);
      }
    } catch (error) { el('wbExportStatus').textContent = `Ошибка: ${error.message}`; }
    finally { button.disabled = false; }
  });
}
function bindPalette() {
  palette = el('workbenchSearch');
  palette.innerHTML = '<header><h2>Найти команду</h2><button type="button" id="wbSearchClose" aria-label="Закрыть поиск">×</button></header><label>Название или действие<input id="wbGlobalSearch" type="search" placeholder="Калитка, толщина ступени, FBX…" autocomplete="off"></label><div id="wbSearchResults"></div>';
  document.body.append(palette);
  const input = el('wbGlobalSearch');
  const render = () => { el('wbSearchResults').innerHTML = searchCommands(input.value).map(commandMarkup).join('') || '<p>Команда не найдена</p>'; };
  const open = () => { if(palette.open){input.focus();return;} lastFocus = document.activeElement; input.value = ''; render(); palette.showModal(); input.focus(); };
  el('wbCommandSearch').addEventListener('click', open);
  input.addEventListener('input', render);
  el('wbSearchClose').addEventListener('click', () => palette.close());
  palette.addEventListener('close', () => {
    if (paletteExecuting) { paletteExecuting = false; return; }
    if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
  });
  palette.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'ArrowDown' && event.target === input) { event.preventDefault(); el('wbSearchResults').querySelector('button')?.focus(); }
    if (event.key === 'Enter' && event.target === input) { event.preventDefault(); el('wbSearchResults').querySelector('button')?.click(); }
    if (event.target.closest('#wbSearchResults') && ['ArrowUp','ArrowDown','Home','End'].includes(event.key)) {
      event.preventDefault();
      const buttons=[...el('wbSearchResults').querySelectorAll('button')], i=buttons.indexOf(event.target);
      const index=event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
      buttons[index]?.focus();
    }
  });
  palette.addEventListener('click', (event) => { const target = event.target.closest('[data-command]'); if (target) executeWorkbenchCommand(target.dataset.command); });
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopImmediatePropagation(); open(); }
  }, true);
}
export function bindWorkbench() {
  if (bound) return;
  const params = new URLSearchParams(location.search);
  // Classic is the production default, including existing accounts whose
  // previous preference opted into the redesigned shell.
  const legacy = params.get('workbench') !== 'on';
  if (legacy) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Новый интерфейс';
    button.addEventListener('click', async () => { await flushAutosave(); setScopedItem('kepler-classic-ui', 'false'); const url = new URL(location.href); url.searchParams.set('workbench', 'on'); location.assign(url.href); });
    (el('helpScreen').querySelector('.help-card') || el('helpGrid').parentElement).append(button);
    return;
  }
  bound = true;
  let saved = {};
  try { saved = JSON.parse(getScopedItem(PREF) || '{}'); } catch { /* optional */ }
  wb = state.workbench = initialWorkbenchState(saved);
  document.body.classList.add('workbench-enabled');
  const app = document.querySelector('.app'), workspace = document.querySelector('.workspace');
  const nav = document.createElement('nav'); nav.setAttribute('id', 'workbenchNav'); nav.setAttribute('aria-label', 'Рабочие разделы');
  nav.innerHTML = WORKSPACES.map((space) => `<button type="button" data-workspace="${space.id}" title="${esc(space.description)}">${viewIcon(space.icon === 'home' ? 'plan' : space.icon)}<span>${space.title}</span></button>`).join('') + '<button type="button" id="wbCommandSearch" title="Поиск команд · Ctrl+K" aria-label="Найти команду">⌕ <kbd>Ctrl K</kbd></button>';
  document.querySelector('.view-navigation').before(nav);
  nav.addEventListener('click', (event) => { const button = event.target.closest('[data-workspace]'); if (button) setWorkbenchWorkspace(button.dataset.workspace); });
  const viewbar = document.createElement('div'); viewbar.id = 'workbenchViewBar';
  viewbar.innerHTML = '<button type="button" id="wbToolsToggle" aria-controls="workbenchPanel" aria-expanded="true">☰ Инструменты</button><span class="wb-view-label">Вид</span><button type="button" id="wbPlanView" aria-pressed="true">План</button><button type="button" id="wbModelView" aria-pressed="false">3D</button><label class="sr-only" for="wbLevelSelect">Этаж представления</label><select id="wbLevelSelect"></select><span id="wbViewTitle"></span><button type="button" id="wbInspectorToggle" aria-controls="propsPanel" aria-expanded="true">Свойства</button>';
  document.querySelector('.view-navigation').prepend(viewbar);
  el('issuesBtn').addEventListener('click', () => {
    if (isPhone() || el('issuesPanel').hidden) return;
    wb.inspectorOpen = true;
    if (innerWidth < 1100) wb.leftOpen = false;
    sync();
  });
  el('wbPlanView').addEventListener('click', () => { closeTasks(); closeAnalyticalView({ restoreFocus: false }); openView(wb.workspace === 'site' ? (state.modeName === 'landscape' ? 'landscape' : 'site') : `plan:${state.project.activeLevel}`); });
  el('wbModelView').addEventListener('click', () => { closeTasks(); openView('3d'); });
  el('wbLevelSelect').addEventListener('change', (event) => {
    if (state.analyticalView) openAnalyticalView(floorAnalyticalViewId(state.analyticalView.analysis, event.target.value), { showProperties: true });
    else if (is3dOpen() || wb.workspace === 'site') switchLevel(event.target.value, { planView: false });
    else openView(`plan:${event.target.value}`);
    sync();
  });
  el('wbToolsToggle').addEventListener('click', () => { wb.leftOpen = !wb.leftOpen; if (wb.leftOpen && innerWidth < 1100) { wb.inspectorOpen = false; closeSheets(); } sync(); savePreference(); });
  el('wbInspectorToggle').addEventListener('click', () => {
    if (wb.documentBrowser && wb.workspace === 'deliverables') { wb.documentBrowser = false; showInspector(); savePreference(); return; }
    wb.inspectorOpen = !(wb.inspectorOpen && !(innerWidth < 1100 && wb.leftOpen));
    if (wb.inspectorOpen && innerWidth < 1100) wb.leftOpen = false;
    if (isPhone()) wb.inspectorOpen ? toggleSheet('props') : closeSheets();
    sync(); savePreference();
  });
  panel = el('workbenchPanel'); panel.hidden = false;
  panel.innerHTML = '<header><button type="button" id="wbCatalogBack" hidden>← Инструменты</button><strong id="wbPanelTitle"></strong><button type="button" id="wbPanelClose" aria-label="Свернуть инструменты">×</button></header><div id="wbCommandArea"><label for="wbToolSearch">Найти инструмент</label><input type="search" id="wbToolSearch" placeholder="Название или действие"><p id="wbSearchCount" class="sr-only" role="status"></p><div id="wbCommands"></div></div><footer><button type="button" id="wbClassic">Классический интерфейс</button></footer>';
  workspace.prepend(panel); panel.insertBefore(document.querySelector('.library'), panel.querySelector('footer'));
  panel.insertBefore(el('v3Facade'), panel.querySelector('footer'));
  new MutationObserver(() => { if (wb.command === 'house.facade' && wb.catalog && !el('v3Facade').open) el('v3Facade').open = true; }).observe(el('v3Facade'), { attributes: true, attributeFilter: ['open'] });
  commands = el('wbCommands'); search = el('wbToolSearch');
  search.addEventListener('input', () => { wb.query = search.value; renderCommands(); });
  commands.addEventListener('click', (event) => { const button = event.target.closest('[data-command]'); if (button) executeWorkbenchCommand(button.dataset.command); });
  el('wbCatalogBack').addEventListener('click', () => { wb.catalog = false; sync(); });
  el('wbPanelClose').addEventListener('click', () => { wb.leftOpen = false; sync(); savePreference(); el('wbToolsToggle').focus(); });
  el('wbClassic').addEventListener('click', async () => { await flushAutosave(); setScopedItem('kepler-classic-ui', 'true'); const url = new URL(location.href); url.searchParams.delete('workbench'); location.assign(url.href); });
  // Move existing elements, preserving their listeners, IDs and state.
  const actionbar = el('workbenchActions'); actionbar.hidden = false;
  workspace.append(actionbar); actionbar.append(el('toolOptions'), el('selectionToolbar'));
  workspace.append(el('projectRoutePanel'), el('conceptDialog'));
  el('propsPanel').insertAdjacentHTML('afterbegin', '<div id="wbContext" role="status"></div>');
  const status = document.createElement('div'); status.id = 'workbenchStatus'; status.innerHTML = '<span id="wbTaskStatus"></span><span class="wb-shortcuts">Esc — отменить · Ctrl K — найти команду</span>';
  app.append(status);
  status.append(el('v3MassSnapWrap'));
  el('exportBtn').addEventListener('click', (event) => { event.preventDefault(); event.stopImmediatePropagation(); executeWorkbenchCommand('deliverables.export'); }, true);
  bindExportPanel(workspace); bindPalette(); bindNumericInputs();
  document.addEventListener('kepler:workspace-request', (event) => setWorkbenchWorkspace(event.detail.workspace, { keepTask: event.detail.keepTask }));
  document.addEventListener('kepler:project-replaced', () => { closeTasks(); cancelTool(); selectObject(null); wb.command = null; wb.catalog = false; wb.query = ''; search.value = ''; renderCommands(); schedule(); });
  document.addEventListener('kepler:project-change', () => { renderCommands(); schedule(); });
  document.addEventListener('kepler:catalog-picked', () => { wb.leftOpen = false; sync(); });
  let lastPresentation = activeViewId();
  document.addEventListener('kepler:view', () => {
    const current = state.analyticalView?.id || activeViewId();
    if (lastPresentation !== current) { if (el('conceptDialog').open) el('conceptDialog').close(); el('workbenchExportPanel').hidden = true; }
    lastPresentation = current; schedule();
  });
  document.addEventListener('click', (event) => {
    if (wb.workspace === 'deliverables' && event.target.closest('[data-view], [data-view-key], [data-sheet-open]')) { wb.documentBrowser = false; wb.inspectorOpen = true; if (innerWidth < 1100) wb.leftOpen = false; }
    schedule();
  });
  document.addEventListener('pointerup', schedule);
  document.addEventListener('kepler:annotation-layout', schedule);
  document.addEventListener('keyup', schedule);
  window.addEventListener('resize', schedule);
  // Existing tools also update the workbench after keyboard activation.
  new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  renderCommands(); sync();
  // A restored document should start in an editor, not open a stale dialog.
  if (['project', 'deliverables', 'checks'].includes(wb.workspace)) wb.workspace = 'house';
  renderCommands(); sync(); renderSelectionToolbar();
}
export const workbenchCommands = () => COMMANDS;
