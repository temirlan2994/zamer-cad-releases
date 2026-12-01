// Проект как файл: новый, пример, открыть, сохранить, экспорт.

import { buildProjectDxf, buildSitePlanDxf } from '../core/export.js';
import { buildIfc } from '../core/ifc.js';
import { ensureConcept } from '../core/concept-data.js';
import { buildLandscapeCsv } from '../core/landscape-report.js';
import { autoNumberGrids } from '../core/grid-axes.js';
import { createProject, levelProject, serializeProject } from '../core/model.js';
import { reconcileEats } from '../core/v7/eat-bridge.js';
import { buildRoomScheduleCsv } from '../core/schedule.js';
import { buildTemplate } from '../core/templates.js';
import { getBackend, saveFile, saveZip } from './cloud.js';
import { refs, toast } from './dom.js';
import { applyLibraryTab } from './library.js';
import { applyModeRotation } from './modes.js';
import { planGridPref } from './plan-grids.js';
import { fileWithProjectHistory, importProjectHistory } from './project-history.js';
import { safeProjectFileName, syncProjectNameUi } from './project-name.js';
import { exportSolarReport, openSolarReport } from './solar-report-ui.js';
import { buildSample } from './sample.js';
import { buildCurrentSheetPng, buildSheetsPdf } from './sheet.js';
import { state } from './state.js';
import { GUEST_STORAGE_SCOPE, getStorageScope } from './storage-scope.js';
import {
  afterChange, flushAutosave, mutate, pushHistory, refreshDerived, restoreFrom, snapshotIfContent,
} from './store.js';
import { fitView } from './view.js';

const download = (filename, data, mime) => saveFile(filename, data, mime);
export const PROJECT_REPLACED_EVENT = 'kepler:project-replaced';
let fileRequest = 0;

function announceProjectReplaced(previousPid, previousText = null) {
  document.dispatchEvent(new CustomEvent(PROJECT_REPLACED_EVENT, {
    detail: { previousPid: previousPid || null, previousText, pid: state.pid || null },
  }));
}

export function safeFileName() {
  return safeProjectFileName();
}

async function portableProject(project, pid) {
  const context = { pid, fileId: project.fileHistoryId, scope: getStorageScope() };
  const text = serializeProject(project, { pretty: false });
  const target = pid ? await getBackend() : null;
  const targetScope = target?.mode === 'cloud' ? target.uid : GUEST_STORAGE_SCOPE;
  const result = await fileWithProjectHistory(text, context, targetScope === context.scope ? target : null);
  if (pid && targetScope !== context.scope) result.partial = true;
  return result;
}

function historyDownloadWarning({ partial }) {
  if (partial) toast('Файл сохранён. Часть истории недоступна или превышает лимит файла (50 МиБ).', true);
}

export async function handleExport(kind) {
  refs.exportDropdown.hidden = true;
  document.getElementById('exportBtn').setAttribute('aria-expanded', 'false');
  const done = async (filename, data, mime, message) => {
    const saved = await download(filename, data, mime);
    const result = { status: saved ? 'saved' : 'not-saved', filename, message: saved ? message || `Файл готов: ${filename}` : 'Файл не сохранён. Повторите скачивание или сохраните файл проекта.' };
    toast(result.message, !saved);
    return result;
  };
  try {
    if (['project', 'json'].includes(kind) && !state.project.concept?.projectId) mutate(() => ensureConcept(state.project));
    const project = state.project, name = safeFileName();
    if (kind === 'project') {
      const result = await portableProject(project, state.pid);
      const saved = await done(`${name}.kepler.json`, result.text, 'application/json', result.count ? `Файл проекта сохранён с историей · версий: ${result.count}` : 'Файл проекта сохранён (.kepler.json)');
      if (saved.status === 'saved' && result.partial) historyDownloadWarning(result);
      return saved;
    }
    if (kind === 'json') {
      const { buildConceptJson } = await import('../core/concept-handoff.js');
      return done(`${name}.export.json`, JSON.stringify(await buildConceptJson(project), null, 2), 'application/json', 'JSON для Revit: модель, дополнительная геометрия и контрольная сумма');
    }
    if (kind === 'dxf' || kind === 'dxf-revit') return done(`${name}${kind === 'dxf-revit' ? '-revit' : ''}.dxf`, buildProjectDxf(project, kind === 'dxf-revit' ? { profile: 'revit' } : {}), 'application/dxf', 'Планы DXF готовы');
    if (kind === 'fbx') {
      toast('Подготовка 3D-модели FBX…');
      const { buildFbx } = await import('../core/fbx.js');
      const { data, counts } = buildFbx(project);
      return done(`${name}.fbx`, data, 'application/octet-stream', `FBX готов: объектов ${counts.meshes} · все этажи, мебель и участок`);
    }
    if (kind === 'sheet-pdf') {
      const pdf = await buildSheetsPdf(project);
      if (!pdf) throw new Error('Нечего печатать: добавьте комнаты или границу участка');
      return done(`${name}-листы.pdf`, pdf, 'application/pdf', 'PDF всего альбома готов');
    }
    if (kind === 'sheet-png') {
      const png = buildCurrentSheetPng(project, state.modeName === 'landscape' ? 'site' : state.modeName, {
        sheetId: state.sheetOpen, sectionId: state.modeName === 'landscape' ? state.lsSectionId : null,
      });
      if (!png) throw new Error(state.modeName !== 'plan' ? 'Для генплана нужна граница участка' : 'На этом этаже нет комнат');
      return done(`${name}-лист.png`, await png, 'image/png', 'Лист PNG готов');
    }
    if (kind === 'schedule-csv') return done(`${name}-экспликация.csv`, buildRoomScheduleCsv(project), 'text/csv;charset=utf-8', 'Экспликация помещений CSV готова');
    if (kind === 'landscape-csv') {
      if (!project.site?.landscape?.objects?.length) throw new Error('Ландшафт пуст — добавьте объекты на участке');
      return done(`${name}-ландшафт.csv`, buildLandscapeCsv(project), 'text/csv;charset=utf-8', 'Ведомость ландшафта CSV готова');
    }
    if (kind === 'ifc') {
      const { text, counts } = buildIfc(project);
      return done(`${name}.ifc`, text, 'application/x-step', `IFC4: стен ${counts.walls}, дверей ${counts.doors}, окон ${counts.windows}, помещений ${counts.spaces}, мебели ${counts.furniture}`);
    }
    if (kind === 'dxf-site') {
      if (!project.site?.boundary) throw new Error('Для генплана нужна граница участка');
      return done(`${name}-genplan.dxf`, buildSitePlanDxf(project), 'application/dxf', 'Генплан DXF готов: дом в координатах съёмки');
    }
    if (kind === 'zip') {
      const result = await portableProject(project, state.pid);
      const saved = await saveZip(`${name}.zip`, [
        { name: `${name}.kepler.json`, data: result.text },
        { name: `${name}.dxf`, data: buildProjectDxf(project) },
        { name: `${name}-revit.dxf`, data: buildProjectDxf(project, { profile: 'revit' }) },
        { name: `${name}.ifc`, data: buildIfc(project).text },
        { name: `${name}-экспликация.csv`, data: buildRoomScheduleCsv(project) },
        ...(project.site?.landscape?.objects?.length ? [{ name: `${name}-ландшафт.csv`, data: buildLandscapeCsv(project) }] : []),
      ]);
      const message = saved ? 'Архив: проект, DXF, DXF для Revit, IFC, экспликация' : 'Архив не сохранён';
      if (saved && result.partial) historyDownloadWarning(result); else toast(message, !saved);
      return { status: saved ? 'saved' : 'not-saved', filename: `${name}.zip`, message };
    }
    if (kind === 'solar-report') { openSolarReport(); return { status: 'opened', message: 'Открыт световой отчёт. Выберите состав и формат в его окне.' }; }
    if (kind === 'solar-report-csv' || kind === 'solar-report-json') { await exportSolarReport(kind.endsWith('csv') ? 'csv' : 'json'); return { status: 'requested', message: 'Выгрузка светового отчёта запрошена' }; }
    if (kind === 'copy') {
      if (!navigator.clipboard?.writeText) throw new Error('Буфер обмена недоступен — сохраните файл проекта');
      await navigator.clipboard.writeText(serializeProject(project));
      toast('Проект скопирован в буфер обмена');
      return { status: 'copied', message: 'Проект скопирован' };
    }
    throw new Error('Неизвестный формат экспорта');
  } catch (error) {
    const message = `Не удалось подготовить файл: ${error.message}`;
    toast(message, true);
    return { status: 'error', message };
  }
}

export function openProjectFile(file) {
  const request = ++fileRequest;
  const previous = state.project;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      if (request !== fileRequest || state.project !== previous) return;
      const raw = JSON.parse(String(reader.result));
      let projectData = raw;
      let historyError = null;
      if (raw?.projectHistory || raw?.fileHistoryId) {
        try {
          projectData = await importProjectHistory(raw, getStorageScope());
        } catch (error) {
          const { projectHistory: _history, fileHistoryId: _id, ...project } = raw;
          projectData = project;
          historyError = error;
        }
      }
      if (request !== fileRequest || state.project !== previous) return;
      const before = snapshotIfContent();
      const beforePid = state.pid;
      const previousText = before ? serializeProject(state.project, { pretty: false }) : null;
      flushAutosave({ cloudImmediate: true });
      restoreFrom(projectData);
      // Оси из файла — по порядку (автонумерация; ручные марки сохраняются).
      if (planGridPref().auto && state.project.grids?.length) state.project.grids = autoNumberGrids(state.project.grids);
      state.pid = null;
      announceProjectReplaced(beforePid, previousText);
      if (before) pushHistory(before, beforePid);
      fitView();
      syncProjectNameUi();
      if (historyError) toast(`Проект открыт. История осталась в файле: ${historyError.message}`, true);
      else toast(`Открыт проект «${state.project.name}»`);
    } catch (error) {
      if (request === fileRequest) toast(`Не удалось открыть: ${error.message}`, true);
    }
  };
  reader.onerror = () => { if (request === fileRequest) toast('Не удалось прочитать файл проекта', true); };
  reader.readAsText(file);
}

// Шаблон дома (core/templates.js) — как пример: текущий проект уходит в
// историю (Ctrl+Z вернёт).
export function loadTemplate(id) {
  const before = snapshotIfContent();
  const beforePid = state.pid;
  const previousText = before ? serializeProject(state.project, { pretty: false }) : null;
  flushAutosave({ cloudImmediate: true });
  state.project = buildTemplate(id);
  // Шаблон — как любая правка: съедание по номиналам (core/v7/eat-bridge.js).
  for (const l of state.project.levels || []) reconcileEats(levelProject(state.project, l.id));
  state.pid = null;
  announceProjectReplaced(beforePid, previousText);
  state.rejected = new Map();
  state.selection = null;
  refreshDerived();
  applyModeRotation();
  if (before) pushHistory(before, beforePid);
  afterChange();
  fitView();
}

export function loadSample() {
  const before = snapshotIfContent();
  const beforePid = state.pid;
  const previousText = before ? serializeProject(state.project, { pretty: false }) : null;
  flushAutosave({ cloudImmediate: true });
  const { project, rejected } = buildSample();
  state.project = project;
  state.pid = null;
  announceProjectReplaced(beforePid, previousText);
  state.rejected = rejected;
  state.selection = null;
  refreshDerived();
  applyModeRotation();
  if (before) pushHistory(before, beforePid);
  afterChange();
  fitView();
}

export function newProject() {
  const before = snapshotIfContent();
  const beforePid = state.pid;
  const previousText = before ? serializeProject(state.project, { pretty: false }) : null;
  flushAutosave({ cloudImmediate: true });
  state.pid = null;
  state.project = createProject(); // чистый участок: без топосъёмки, границы, соседей
  state.selection = null;
  state.tool = null;
  state.rejected.clear();
  state.underlayImg = null; // убрать картинку топосъёмки из прошлого проекта
  state.modeName = 'plan';
  state.views = {
    plan: { scale: 0.08, panX: 120, panY: 120 },
    site: { scale: 0.03, panX: 120, panY: 120 },
    landscape: { scale: 0.03, panX: 120, panY: 120 },
  };
  document.body.classList.remove('mode-landscape');
  refs.modePlan.classList.add('active');
  refs.modeSite.classList.remove('active');
  refs.roomCards.hidden = false;
  refs.siteTools.hidden = true;
  refs.libraryTitle.hidden = true;
  refs.libraryTitle.textContent = 'Помещения';
  state.libraryTab = 'rooms';
  state.libraryPinned = false;
  applyLibraryTab();
  refreshDerived();
  applyModeRotation();
  if (before) pushHistory(before, beforePid);
  afterChange();
  announceProjectReplaced(beforePid, previousText);
  fitView();
}
