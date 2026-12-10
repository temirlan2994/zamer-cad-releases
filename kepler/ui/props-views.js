// Виды проекта, как диспетчер проекта Revit.
// Вкладка «Виды» правой панели — дерево видов: «Планы этажей» (по виду на
// этаж), «Участок», «Ландшафт», «3D», «Разрезы» (разрезы по линии на плане
// этажа — ui/plan-section.js, окно ui/elevation-view.js; под подзаголовком
// «Разрезы участка» — разрезы из «Ландшафта»), «Фасады» (Север, Юг, Запад,
// Восток — ui/elevation-view.js).
// Клик (и двойной клик) открывает вид; активный подсвечен.
// Настройки активного вида — во вкладке «Свойства», когда ничего не выбрано
// (ui/props.js): поворот вида, подложка-съёмка, наружные размеры,
// ландшафт под домом (ui/plan-landscape.js), 3D. Только вид: данные проекта
// меняет лишь «Оси дома по виду» и настройки отображения.

import { sortedLevels } from '../core/model.js';
import { floorAnalyticalViewById, floorAnalyticalViews } from '../core/analytical-views.js';
import {
  ROOF_PLAN_VIEW, VIEW_SCALES, facadeViews, sectionViews, userSheets, viewById, viewPlacement, viewScale,
} from '../core/views.js';
import { planLinkedRoofs, setRoofPlanOpener } from './plan-roofs.js';
import { setRoofPlan } from './roof-plan.js';
import { customViewAngle, isPlanEmpty, viewAngle } from '../core/view-angles.js';
import { escapeHtml } from './dom.js';
import {
  closeElevation, elevationView, isElevationOpen, openElevation, openElevationId, setElevationMarks, setElevationScale,
} from './elevation-view.js';
import { flipSectionView } from './plan-section.js';
import { landscapeSections, openSection, closeSection, openSectionId } from './landscape-section.js';
import { switchLevel } from './levels.js';
import { closeSheets, isPhone } from './mobile.js';
import { setEditorMode } from './modes.js';
import {
  PLAN_LS_GROUPS, planLandscapePref, planOnlyPref, setPlanLandscapePref,
} from './plan-landscape.js';
import { planMassPref, setPlanMassPref } from './plan-masses.js';
import { setViewDisplay, viewDisplay, viewIdOf } from '../core/view-display.js';
import { tweak } from './store.js';
import { selectObject } from './tools.js';
import { planRoofPref, setPlanRoofPref } from './render-roofs.js';
import { bindGridViewBlock, gridViewBlock } from './grids.js';
import {
  VIEW_MIME, addUserSheet, closeSheet, isSheetOpen, notifyViewChange, openSheet, placeViewOnSheet, setViewOpener,
} from './sheet-view.js';
import { state } from './state.js';
import { requestDraw } from './view.js';
import { close3d, is3dOpen, open3d, view3dScopeLabel } from './view3d.js';
import { applyViewAngle, axesToViewCmd, resetViewAngleCmd, startAlignView } from './view-align.js';

const fmtAngle = (deg) => String(Math.round(deg * 10) / 10);
const SHADOW_LENGTHS = [['short', 'Короткие'], ['medium', 'Средние'], ['long', 'Длинные']];
const openGroups = {
  plans: true, analytics: true, roof: true, site: true, landscape: true, '3d': true, sections: true, facades: true,
};

const sectionName = (sec) => `Разрез ${sec.name}–${sec.name}`;
// Вид в окне фасада: фасад ('elev-N'…) или разрез по линии на плане.
const isWindowView = (id) => id.startsWith('elev-') || sectionViews(state.project).some((v) => v.id === id);

// Идентификатор активного вида: 'plan:<этаж>' | 'site' | 'landscape' |
// 'section:<id>' | '3d' | 'elev-N'…; открытый лист — null (активен лист, не вид).
export function activeViewId() {
  if (isSheetOpen()) return null;
  if (isElevationOpen()) return openElevationId();
  if (is3dOpen()) return '3d';
  const mode = state.modeName || 'plan';
  if (mode === 'plan') return state.roofPlan ? ROOF_PLAN_VIEW : `plan:${state.project.activeLevel}`;
  if (mode === 'landscape' && openSectionId()) return `section:${openSectionId()}`;
  return mode;
}

// Название активного вида — для заголовка «Вид: …» в «Свойствах».
export function activeViewTitle() {
  const analytical = floorAnalyticalViewById(state.project, state.analyticalView?.id);
  if (analytical) return analytical.title;
  const id = activeViewId() || `plan:${state.project.activeLevel}`;
  if (id === '3d') return '3D';
  if (id === ROOF_PLAN_VIEW) return 'План крыши';
  if (isWindowView(id)) return elevationView(id)?.name || 'Фасад';
  if (id === 'site') return 'Участок';
  if (id === 'landscape') return 'Ландшафт';
  if (id.startsWith('section:')) {
    const sec = landscapeSections().find((s) => s.id === id.slice(8));
    return sec ? sectionName(sec) : 'Разрез';
  }
  const level = state.project.levels.find((l) => l.id === id.slice(5));
  return level?.name || 'План этажа';
}

// Открыть вид из дерева: этаж и режим «План», «Участок», «Ландшафт», разрез, 3D.
export function openView(id) {
  if (isPhone()) closeSheets(); // телефон: нижний лист уезжает, вид — во весь холст
  closeSheet();
  state.sheetSel = null;
  state.sheetReturn = null; // двойной клик на листе (ui/sheet-view.js) вернёт его сам
  if (openSectionId() && id !== `section:${openSectionId()}`) closeSection();
  if (isWindowView(id)) {
    if (is3dOpen()) close3d();
    openElevation(id);
    return;
  }
  closeElevation();
  if (id === '3d') {
    if (!is3dOpen()) open3d();
    notifyViewChange();
    return;
  }
  if (is3dOpen()) close3d();
  if (id === ROOF_PLAN_VIEW) {
    setEditorMode('plan');
    setRoofPlan(true);
  } else if (id.startsWith('plan:')) {
    setEditorMode('plan');
    setRoofPlan(false);
    switchLevel(id.slice(5));
  } else if (id === 'site') {
    setEditorMode('site');
  } else if (id === 'landscape') {
    setEditorMode('landscape');
    if (openSectionId()) closeSection();
  } else if (id.startsWith('section:')) {
    setEditorMode('landscape');
    openSection(id.slice(8), { full: true });
  }
  notifyViewChange();
}

setViewOpener(openView, activeViewId); // двойной клик по виду на листе
setRoofPlanOpener(() => { if (activeViewId() !== ROOF_PLAN_VIEW) openView(ROOF_PLAN_VIEW); });

// ------------------------------------------------------------ дерево видов

// Вид можно перетащить на открытый лист (ui/sheet-view.js); вид, уже
// размещённый на листе, помечен «Л<лист>-<номер вида>».
function treeItem(id, name, active, extra = '', drag = true) {
  const placed = viewPlacement(state.project, id);
  const mark = placed ? `<small class="vt-sheet" title="${escapeHtml(placed.text)}">${escapeHtml(placed.mark)}</small>` : '';
  return `<li role="none"><button type="button" role="treeitem" class="vt-item${active === id ? ' active' : ''}" data-view="${escapeHtml(id)}" draggable="${drag}"
    aria-selected="${active === id}"${active === id ? ' aria-current="page"' : ''}>${extra}<span class="vt-name">${escapeHtml(name)}</span>${mark}</button></li>`;
}

function treeGroup(key, title, items, empty, count = false) {
  return `<details class="vt-group" data-vt-group="${key}"${openGroups[key] ? ' open' : ''}>
    <summary class="vt-head">${escapeHtml(title)}${count && items.length ? ` <small>${items.length}</small>` : ''}</summary>
    ${items.length ? `<ul class="vt-list" role="group">${items.join('')}</ul>` : `<p class="vt-empty hint">${escapeHtml(empty)}</p>`}
  </details>`;
}

export function renderViewsPanel(panel) {
  const project = state.project;
  const active = state.analyticalView?.id || activeViewId();
  const levels = sortedLevels(project);
  const analytical = floorAnalyticalViews(project, levels);
  const sections = landscapeSections();
  const planSecs = sectionViews(project);
  const secItems = [
    ...planSecs.map((v) => treeItem(v.id, v.name, active)),
    ...(sections.length ? [`<li role="none" class="vt-sub">Разрезы участка</li>`] : []),
    ...sections.map((s) => treeItem(`section:${s.id}`, sectionName(s), active)),
  ];
  panel.innerHTML = `
    <h2>Виды</h2>
    <div class="view-tree" id="viewTree" role="tree" aria-label="Виды проекта">
      ${treeGroup('plans', 'Планы этажей', levels.map((l) => treeItem(`plan:${l.id}`, l.name, active)), 'Этажей нет', true)}
      ${treeGroup('analytics', 'Аналитические виды', analytical.map((view) => treeItem(view.id, view.title, active, '', false)), 'Нет этажей', true)}
      ${treeGroup('roof', 'Кровля', [treeItem(ROOF_PLAN_VIEW, 'План крыши', active, '', false)])}
      ${treeGroup('site', 'Участок', [treeItem('site', 'Участок', active)])}
      ${treeGroup('landscape', 'Ландшафт', [treeItem('landscape', 'Ландшафт', active)])}
      ${treeGroup('3d', '3D', [treeItem('3d', '3D-вид', active)])}
      ${treeGroup('sections', 'Разрезы', secItems,
    'Проведите линию разреза на плане (S).')}
      ${treeGroup('facades', 'Фасады', facadeViews(project).map((v) => treeItem(v.id, v.name, active)), 'Фасадов нет')}
    </div>`;
  panel.querySelectorAll('[data-vt-group]').forEach((d) => d.addEventListener('toggle', () => { openGroups[d.dataset.vtGroup] = d.open; }));
  panel.querySelectorAll('[data-view]').forEach((b) => {
    const open = () => {
      const id = b.dataset.view;
      if (id.startsWith('analysis:')) {
        if (id !== state.analyticalView?.id) {
          document.dispatchEvent(new CustomEvent('kepler:open-analytical-view', { detail: { id } }));
        }
        return;
      }
      if (state.analyticalView) document.dispatchEvent(new CustomEvent('kepler:close-analytical-view'));
      if (id !== activeViewId()) openView(id);
    };
    b.addEventListener('click', open);
    b.addEventListener('dblclick', open);
    b.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData(VIEW_MIME, b.dataset.view);
      e.dataTransfer.setData('text/plain', b.dataset.view);
      e.dataTransfer.effectAllowed = 'copy';
      b.classList.add('dragging');
    });
    b.addEventListener('dragend', () => b.classList.remove('dragging'));
  });
}

// ------------------------------------------------------------ вид на лист

// «На лист…» (касание и мышь): лист, на котором вид уже стоит, или выбор
// листа пользователя / новый лист.
function placeBlockHtml(viewId) {
  if (!viewId || viewId === ROOF_PLAN_VIEW || !viewById(state.project, viewId)) return '';
  const where = viewPlacement(state.project, viewId);
  if (where) {
    const placed = where.sheet;
    return `
    <h3>Лист</h3>
    <div class="prop-block" id="viewPlace">
      <div class="prop-row" id="viewPlacedNo"><span>Размещён</span><strong>${escapeHtml(where.text)}</strong></div>
      <p class="hint" id="viewPlacedOn">Вид ${escapeHtml(where.no)} на листе ${escapeHtml(placed.no)} — ${escapeHtml(placed.name)}.</p>
      <button type="button" id="viewPlaceOpen" data-place-open="${escapeHtml(placed.id)}">${state.sheetReturn === `user:${placed.id}` ? '↩ Назад к листу' : 'Открыть лист'} ${escapeHtml(placed.no)}</button>
    </div>`;
  }
  const sheets = userSheets(state.project);
  return `
    <h3>Лист</h3>
    <div class="prop-block" id="viewPlace">
      <button type="button" id="viewPlaceBtn" aria-expanded="false">На лист…</button>
      <div class="view-place-menu" id="viewPlaceMenu" hidden>
        ${sheets.map((s) => `<button type="button" data-place-sheet="${escapeHtml(s.id)}">Лист ${escapeHtml(s.no)} — ${escapeHtml(s.name)}</button>`).join('')}
        <button type="button" data-place-sheet="" id="viewPlaceNew">+ Новый лист</button>
      </div>
    </div>`;
}

function bindPlaceBlock(panel, viewId) {
  const btn = panel.querySelector('#viewPlaceBtn');
  const menu = panel.querySelector('#viewPlaceMenu');
  btn?.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    btn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  panel.querySelectorAll('[data-place-sheet]').forEach((b) => b.addEventListener('click', () => {
    const sheetId = b.dataset.placeSheet || addUserSheet().id;
    if (placeViewOnSheet(sheetId, viewId)) openSheet(`user:${sheetId}`);
  }));
  panel.querySelector('[data-place-open]')?.addEventListener('click', (e) => openSheet(`user:${e.currentTarget.dataset.placeOpen}`));
}

// ------------------------------------------------------------ настройки вида

function landscapeBlock() {
  const pref = planLandscapePref();
  const count = state.project.site?.landscape?.objects?.length || 0;
  return `
    <div class="prop-block views-ls" id="viewsLandscape">
      <label class="check-row"><input type="checkbox" id="viewsLsOn" ${pref.on ? 'checked' : ''}><span>Ландшафт</span><em>${count}</em></label>
      <div class="views-ls-groups${pref.on ? '' : ' off'}">
        ${PLAN_LS_GROUPS.map((g) => `<label class="check-row"><input type="checkbox" data-plan-ls="${g.id}" ${pref[g.id] ? 'checked' : ''} ${pref.on ? '' : 'disabled'}><span>${escapeHtml(g.title)}</span></label>`).join('')}
      </div>
      <button type="button" id="viewsLsPlanOnly">Отключить все слои ландшафта</button>
    </div>`;
}

// Эскиз масс (ui/plan-masses.js) — только когда в проекте есть массы.
function massBlock() {
  const count = (state.project.masses?.length || 0) + (state.project.massVoids?.length || 0);
  if (!count) return '';
  const pref = planMassPref();
  return `
    <div class="prop-block" id="viewsMasses">
      <label class="check-row"><input type="checkbox" id="viewsMassOn" ${pref.on ? 'checked' : ''}><span>Массы</span><em>${count}</em></label>
      <label class="check-row"><input type="checkbox" id="viewsMassOutline" ${pref.outlineOnly ? 'checked' : ''} ${pref.on ? '' : 'disabled'}><span>Только контур</span></label>
      <p class="hint">Сечение на высоте 1,65 м.</p>
    </div>`;
}

function roofBlock() {
  const pref = planRoofPref();
  return `
    <div class="prop-block" id="viewsRoofs" hidden>
      <label class="check-row"><input type="checkbox" id="viewsRoofOn" ${pref.on ? 'checked' : ''}><span>Контур кровли</span><em></em></label>
      <label class="check-row"><input type="checkbox" id="viewsRoofPrint" ${pref.print ? 'checked' : ''}><span>Печатать контур на листах</span></label>
      ${state.roofPlan ? '' : '<button type="button" id="viewsRoofPlanBtn">Открыть план крыши</button>'}
    </div>`;
}

// Настройки активного вида (разметка). У 3D — свои настройки над видом.
export function viewSettingsHtml() {
  const project = state.project;
  if (isElevationOpen()) {
    const view = elevationView();
    const scale = viewScale(view);
    const sec = view?.kind === 'section';
    return `
    <div class="prop-block" id="viewsSettings">
      ${sec ? '<button type="button" id="elevFlipBtn" title="Смотреть в другую сторону от линии; Ctrl+Z — вернуть">⇄ Развернуть</button>' : ''}
      <div class="prop-row"><span>Масштаб на листе</span></div>
      <div class="elev-scale" id="elevScale" role="radiogroup" aria-label="Масштаб на листе">
        ${VIEW_SCALES.map((s) => `<button type="button" role="radio" data-elev-scale="${s}" aria-checked="${s === scale}"${s === scale ? ' class="active"' : ''}>1:${s}</button>`).join('')}
      </div>
      <label class="check-row"><input type="checkbox" id="elevMarks" ${view?.marks !== false ? 'checked' : ''}><span>Отметки уровней</span></label>
    </div>${placeBlockHtml(openElevationId())}`;
  }
  if (is3dOpen()) {
    return `
    <div class="prop-block" id="viewsSettings">
      <div class="prop-row"><span>Состав вида</span><strong id="v3Scope">${escapeHtml(view3dScopeLabel())}</strong></div>
    </div>${placeBlockHtml('3d')}`;
  }
  const mode = state.modeName || 'plan';
  const custom = customViewAngle(project, mode);
  const plan = mode === 'plan';
  return `
    <div id="viewsSettings">
    ${state.workbench ? section('display', displayBlock(mode)) : ''}
    ${state.workbench ? section('light', shadowSettingsBlock(mode)) : ''}
    ${section('rotation', `
    <h3>Поворот вида</h3>
    <div class="prop-block" id="viewsRotation">
      <button type="button" id="viewsAlignBtn"${state.tool?.kind === 'align-view' ? ' class="armed"' : ''}>⟲ Выровнять по двум точкам</button>
      <label class="prop-field"><span>Поворот вида, ° (по часовой)</span>
        <input id="viewsAngleInput" type="number" step="0.5" inputmode="decimal" value="${fmtAngle(viewAngle(project, mode))}"></label>
      <div class="prop-grid">
        <button type="button" id="viewsAngleReset" ${custom == null ? 'disabled' : ''}>Сбросить</button>
        <button type="button" id="viewsAxesBtn" ${isPlanEmpty(project) ? 'disabled' : ''} title="Повернуть оси дома (данные) по экрану этого вида; Ctrl+Z — вернуть">Оси дома по виду</button>
      </div>
    </div>`)}
    ${plan ? section('layers', `<h3>Слои плана</h3>${state.workbench ? furnitureLayer() : ''}${landscapeBlock()}${massBlock()}${roofBlock()}`) : ''}
    ${plan ? section('grid', gridViewBlock()) : ''}
    ${section('sheet', placeBlockHtml(activeViewId() || (plan ? `plan:${project.activeLevel}` : mode)))}
    </div>`;
}

// --- Разделы настроек вида: сворачиваются, раскрытость помнится (браузер) ---
// При первом открытии видны основные параметры отображения.
const SECTIONS_KEY = 'kepler-view-sections';
const SECTIONS_OPEN = { display: true };
function sectionsState() {
  if (!state.viewSections) {
    try { state.viewSections = JSON.parse(localStorage.getItem(SECTIONS_KEY) || '{}') || {}; } catch { state.viewSections = {}; }
    if (!Object.hasOwn(state.viewSections, 'layers')) {
      state.viewSections.layers = ['landscape', 'masses', 'roofs'].some((key) => state.viewSections[key] === true);
    }
  }
  return state.viewSections;
}
const sectionOpen = (id) => (id in sectionsState() ? sectionsState()[id] : Boolean(SECTIONS_OPEN[id]));
function setSectionOpen(id, open) {
  sectionsState()[id] = open;
  try { localStorage.setItem(SECTIONS_KEY, JSON.stringify(state.viewSections)); } catch { /* только на сессию */ }
}
// Блок «<h3>Заголовок</h3> …» → раздел <details> с этим заголовком.
function section(id, html) {
  if (!html || !html.trim()) return '';
  const m = html.match(/^\s*<h3[^>]*>([\s\S]*?)<\/h3>/);
  const title = m ? m[1] : id;
  const body = m ? html.slice(m[0].length) : html;
  return `<details class="vs-sec" data-sec="${id}"${sectionOpen(id) ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
}

// Сегментный выбор (радиокнопки, .seg — как «Тени» ландшафта).
const seg = (name, options, current, disabled = false) => `<div class="seg views-seg" role="radiogroup">${options.map(([value, title]) => `
  <label class="seg-opt${current === value ? ' active' : ''}"><input type="radio" name="${name}" value="${value}" ${current === value ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span>${title}</span></label>`).join('')}</div>`;

const currentViewId = () => state.analyticalView?.id
  || viewIdOf(state.project, state.modeName || 'plan');

const DIMENSION_MODES = [
  ['all', 'Все', 'M5 3v16M2 6l3-3 3 3M2 16l3 3 3-3 M10 19h15m-12-3-3 3 3 3m9-6 3 3-3 3'],
  ['auto', 'Минимум', 'M4 12h20M8 8l-4 4 4 4m12-8 4 4-4 4'],
  ['none', 'Скрыть', 'M4 12h6m8 0h6M8 8l-4 4 4 4m12-8 4 4-4 4M8 20 20 4'],
].map(([value, title, path]) => [value, title, `<path d="${path}"/>`]);

const viewIcon = (content) => `<svg class="views-setting-icon" viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`;

const iconPicker = (name, label, options, current) => `<div class="views-icon-options" role="radiogroup" aria-label="${label}">${options.map(([value, title, icon]) => `
  <label class="views-icon-option">
    <input type="radio" name="${name}" value="${value}"${current === value ? ' checked' : ''}>
    <span class="views-icon-title">${title}</span>
    <span class="views-option-icon">${viewIcon(icon)}</span>
  </label>`).join('')}</div>`;

function visibilityPicker(name, label, icon, visible) {
  const slash = '<path d="M4 21 24 3" stroke="var(--views-option-bg)" stroke-width="4"/><path d="M4 21 24 3"/>';
  return iconPicker(name, label, [['show', 'Показать', icon], ['hide', 'Скрыть', icon + slash]], visible ? 'show' : 'hide');
}

const roomPlanIcon = (left, right) => `
  <path d="M2 4h14v17H2z" fill="${left}" stroke="none"/>
  <path d="M16 4h10v17H16z" fill="${right}" stroke="none"/>
  <path d="M20 21H2V4h24v17h-1M16 4v11M10 21a6 6 0 0 1 6-6v6m4 0a5 5 0 0 1 5-5v5" stroke="var(--text)"/>`;

const ROOM_DISPLAY_MODES = [
  ['color', 'Цветные', roomPlanIcon('#bed8c6', '#efdfba')],
  ['gray', 'Серые', roomPlanIcon('#d1d4d8', '#eaebed')],
];

const sofaIcon = '<path d="M6 11V8a2.5 2.5 0 0 1 2.5-2.5h11A2.5 2.5 0 0 1 22 8v3M7 18v2m14-2v2M6 11a2 2 0 0 1 2 2v2h12v-2a2 2 0 0 1 4 0v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z"/>';

function furnitureLayer(furniture = viewDisplay(state.project, currentViewId()).furniture) {
  return `<div class="prop-block views-compact-options views-furniture-layer">
    <span class="prop-field">Мебель</span>
    ${visibilityPicker('viewsFurniture', 'Мебель', sofaIcon, furniture)}
  </div>`;
}

const shadowsIcon = '<rect x="11" y="8" width="13" height="13" rx="3" fill="currentColor" fill-opacity=".3" stroke="none"/><rect x="4" y="3" width="14" height="14" rx="3" fill="var(--views-option-bg)"/>';
const shadowLengthIcon = viewIcon('<path d="M9 19h5l12-7h-8z" fill="currentColor" fill-opacity=".4" stroke="none"/><path d="M2 19v-8l4-3h5v8l-4 3zm5 0v-8l4-3M2 11h5"/>');

const dimensionsPicker = (current) => iconPicker('viewsAnnotations', 'Размеры', DIMENSION_MODES, current);
const roomColorsPicker = (current) => iconPicker('viewsRooms', 'Помещения', ROOM_DISPLAY_MODES, current);

const underlayField = (project) => project.site?.underlay
  ? `<label class="check-row"><input type="checkbox" id="viewsUnderlay" ${state.underlayHidden ? '' : 'checked'}><span>Подложка (съёмка)</span></label>`
  : '';

function displayBlock(mode) {
  const project = state.project;
  const vd = viewDisplay(project, currentViewId());
  return `
    <h3>Отображение</h3>
    <div class="prop-block" id="viewsDisplay">
      <span class="prop-field">Размеры</span>
      ${dimensionsPicker(vd.annotations)}
      ${mode !== 'landscape' ? `<span class="prop-field">Помещения</span>${roomColorsPicker(vd.rooms)}` : ''}
      ${underlayField(project)}
    </div>`;
}

export function viewAppearanceSettingsHtml() {
  const project = state.project;
  if (!project || state.workbench || is3dOpen() || isElevationOpen() || isSheetOpen()) return '';
  const mode = state.modeName || 'plan';
  const vd = viewDisplay(project, currentViewId());
  return `
    ${mode !== 'landscape' ? `<h3>Помещения</h3><div class="prop-block">${roomColorsPicker(vd.rooms)}</div>${shadowSettingsBlock(mode)}` : ''}
    <h3>Размеры</h3>
    <div class="prop-block">
      ${dimensionsPicker(vd.annotations)}
      ${underlayField(project)}
    </div>
    ${mode === 'plan' && !state.roofPlan ? `<h3>Слои</h3>${furnitureLayer(vd.furniture)}` : ''}`;
}

// На плане можно менять длину тени. На участке переключатель управляет
// тенью дома, когда включено солнце. У ландшафта своя плашка «Тени».
function shadowSettingsBlock(mode) {
  const project = state.project;
  const plan = mode === 'plan';
  if (!plan && (mode !== 'site' || !project.site?.sun?.enabled)) return '';
  const vd = viewDisplay(project, currentViewId());
  const on = vd.shadows && (plan || vd.sunShadow);
  return `
    <h3>Тени вида</h3>
    <div class="prop-block views-compact-options" id="viewsShadowSettings">
      ${visibilityPicker('viewsShadows', 'Тень', shadowsIcon, on)}
      ${plan && on ? state.workbench ? `<div class="views-row"><span>Длина</span>${seg('viewsLength', SHADOW_LENGTHS, vd.length)}</div>` : `
      <div class="views-row views-shadow-length">
        <label for="viewsShadowLength">${shadowLengthIcon}Длина</label>
        <input id="viewsShadowLength" type="range" min="0" max="2" step="1" value="${SHADOW_LENGTHS.findIndex(([value])=>value===vd.length)}" aria-valuetext="${SHADOW_LENGTHS.find(([value])=>value===vd.length)[1]}">
        <output id="viewsShadowLengthValue" for="viewsShadowLength">${SHADOW_LENGTHS.find(([value])=>value===vd.length)[1]}</output>
      </div>` : ''}
    </div>`;
}

// Обновить поля после выравнивания по двум точкам.
export function refreshViewsPanel() {
  if (!state.project) return;
  const mode = state.modeName || 'plan';
  // Узлы — из «Свойств» (их нет в index.html, панель рисуется кодом).
  const $ = (sel) => document.querySelector(`#propsBody ${sel}`);
  const input = $('#viewsAngleInput');
  if (input && document.activeElement !== input) input.value = fmtAngle(viewAngle(state.project, mode));
  const reset = $('#viewsAngleReset');
  if (reset) reset.disabled = customViewAngle(state.project, mode) == null;
  $('#viewsAlignBtn')?.classList.toggle('armed', state.tool?.kind === 'align-view');
}

// rerender — перерисовать панель целиком (после смены угла, флажков ландшафта).
export function bindViewSettings(panel, rerender) {
  bindPlaceBlock(panel, activeViewId());
  bindGridViewBlock(panel, rerender);
  panel.querySelectorAll('[data-elev-scale]').forEach((b) => b.addEventListener('click', () => {
    setElevationScale(Number(b.dataset.elevScale));
    rerender();
  }));
  panel.querySelector('#elevMarks')?.addEventListener('change', (e) => { setElevationMarks(e.target.checked); rerender(); });
  panel.querySelector('#elevFlipBtn')?.addEventListener('click', () => { flipSectionView(openElevationId()); rerender(); });
  panel.querySelector('#viewsAlignBtn')?.addEventListener('click', () => {
    startAlignView();
    closeSheets(); // телефон: точки ставят на плане — нижний лист уезжает
    refreshViewsPanel();
  });
  panel.querySelector('#viewsAngleInput')?.addEventListener('change', (e) => {
    const v = Number(String(e.target.value).replace(',', '.'));
    if (Number.isFinite(v)) applyViewAngle(v);
    rerender();
  });
  panel.querySelector('#viewsAngleReset')?.addEventListener('click', () => { resetViewAngleCmd(); rerender(); });
  panel.querySelector('#viewsAxesBtn')?.addEventListener('click', () => { axesToViewCmd(); rerender(); });
  panel.querySelector('#viewsUnderlay')?.addEventListener('change', (e) => {
    state.underlayHidden = !e.target.checked;
    requestDraw();
  });
  // Контуры могут строиться впервые. В закрытой панели расчёт не нужен.
  const layers = panel.querySelector('[data-sec="layers"]');
  const showRoofCount = () => {
    if (!layers?.open) return;
    const roofs = [...(state.project.roofs || []), ...planLinkedRoofs()];
    const block = layers.querySelector('#viewsRoofs');
    block.hidden = !roofs.length;
    block.querySelector('em').textContent = state.roofPlan
      ? roofs.length : roofs.filter((roof) => roof.levelId === state.project.activeLevel).length;
  };
  showRoofCount();
  layers?.addEventListener('toggle', showRoofCount);
  panel.querySelectorAll('details.vs-sec').forEach((d) => d.addEventListener('toggle', () => setSectionOpen(d.dataset.sec, d.open)));
  // Настройки отображения (core/view-display.js) — у каждого вида свои.
  const display = (patch) => {
    const changed = tweak(() => setViewDisplay(state.project, currentViewId(), patch));
    if (changed && patch.furniture === false && ['item', 'multi'].includes(state.selection?.type)) selectObject(state.selection);
    rerender();
  };
  panel.querySelectorAll('input[name="viewsFurniture"]').forEach((input) => input.addEventListener('change', () => {
    if (input.checked) display({ furniture: input.value === 'show' });
  }));
  panel.querySelectorAll('input[name="viewsShadows"]').forEach((input) => input.addEventListener('change', () => {
    if (!input.checked) return;
    const shadows = input.value === 'show';
    display(shadows && state.modeName === 'site' ? { shadows, sunShadow: true } : { shadows });
  }));
  panel.querySelector('#viewsShadowLength')?.addEventListener('input', (event) => {
    const [length, label] = SHADOW_LENGTHS[Number(event.currentTarget.value)];
    event.currentTarget.setAttribute('aria-valuetext', label);
    panel.querySelector('#viewsShadowLengthValue').textContent = label;
    tweak(() => setViewDisplay(state.project, currentViewId(), { length }));
  });
  for (const [name, key] of [['viewsAnnotations', 'annotations'], ['viewsRooms', 'rooms'], ['viewsLength', 'length']]) {
    panel.querySelectorAll(`input[name="${name}"]`).forEach((r) => r.addEventListener('change', () => { if (r.checked) display({ [key]: r.value }); }));
  }
  panel.querySelector('#viewsLsOn')?.addEventListener('change', (e) => {
    const pref = planLandscapePref();
    // Включили после «Только планировки» — вернуть группы по умолчанию.
    const empty = PLAN_LS_GROUPS.every((g) => !pref[g.id]);
    setPlanLandscapePref(e.target.checked && empty
      ? { on: true, plants: true, covers: true, objects: true }
      : { on: e.target.checked });
    requestDraw();
    rerender();
  });
  panel.querySelector('#viewsMassOn')?.addEventListener('change', (e) => { setPlanMassPref({ on: e.target.checked }); requestDraw(); rerender(); });
  panel.querySelector('#viewsRoofPlanBtn')?.addEventListener('click', () => openView(ROOF_PLAN_VIEW));
  panel.querySelector('#viewsRoofOn')?.addEventListener('change', (e) => { setPlanRoofPref({ on: e.target.checked }); requestDraw(); });
  panel.querySelector('#viewsRoofPrint')?.addEventListener('change', (e) => { setPlanRoofPref({ print: e.target.checked }); requestDraw(); });
  panel.querySelector('#viewsMassOutline')?.addEventListener('change', (e) => { setPlanMassPref({ outlineOnly: e.target.checked }); requestDraw(); });
  panel.querySelectorAll('[data-plan-ls]').forEach((box) => box.addEventListener('change', () => {
    setPlanLandscapePref({ [box.dataset.planLs]: box.checked });
    requestDraw();
  }));
  panel.querySelector('#viewsLsPlanOnly')?.addEventListener('click', () => {
    planOnlyPref();
    requestDraw();
    rerender();
  });
}

