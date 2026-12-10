import { changeLevelGeometry } from '../core/level-changes.js';
import { activeLevel, roomCeiling, setLevelTallWindowOffsets } from '../core/model.js';
import { openingHeight, openingSill } from '../core/opening-preset.js';
import { setWallDefaults } from '../core/wall-thickness.js';
import { WALL_T_MAX, WALL_T_MIN, wallClassThickness } from '../core/walls.js';
import { el, escapeHtml, toast } from './dom.js';
import { PROJECT_REPLACED_EVENT } from './files.js';
import { deleteLevel } from './levels.js';
import { isPhone } from './mobile.js';
import { bindBuildingRotation, buildingRotationField } from './props-site.js';
import { state } from './state.js';
import { mutate, PROJECT_CHANGE_EVENT } from './store.js';

const rotationId = 'projectBuildingRot';
let renderedLevel;

function windowCountLabel(count) {
  const last = count % 10;
  const lastTwo = count % 100;
  const word = last === 1 && lastTwo !== 11 ? 'окно'
    : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'окна' : 'окон';
  return `${count} ${word}`;
}

function tallWindowDimensions(level) {
  const probe = { kind: 'window', heightMode: 'level' };
  const bottom = openingSill(probe, level);
  const height = openingHeight(probe, level);
  return { bottom, height, top: Math.max(0, level.height - bottom - height) };
}

export function levelSettingsHtml(level) {
  const project = state.project;
  const { bottom, height, top } = tallWindowDimensions(level);
  const linked = (level.openings || []).filter((opening) => opening.kind === 'window' && opening.heightMode === 'level').length;
  return `<div class="prop-block">
    <label class="prop-field"><span>Название</span><input id="levelName" value="${escapeHtml(level.name)}"></label>
    <div class="prop-grid">
      <label class="prop-field"><span>Отметка от ±0.000, м</span>
        <input id="levelElev" type="number" step="0.05" value="${(level.elevation / 1000).toFixed(2)}"></label>
      <label class="prop-field"><span>Высота этажа, м</span>
        <input id="levelHeight" type="number" step="0.05" min="2" value="${(level.height / 1000).toFixed(2)}"></label>
    </div>
    <label class="check-row"><input id="levelElevationsLinked" type="checkbox" ${project.settings.linkLevelElevations !== false ? 'checked' : ''}><span>Сдвигать верхние этажи при изменении отметки или высоты</span></label>
    <div class="prop-grid">
      <label class="prop-field"><span>Чистая высота, м</span>
        <input id="levelCeiling" value="${(roomCeiling({}, level) / 1000).toFixed(2)}" disabled></label>
      <label class="prop-field"><span>Перекрытие, м</span>
        <input id="slabThickness" type="number" step="0.05" min="0.12" max="0.6" value="${((level.slabThickness || 300) / 1000).toFixed(2)}"></label>
    </div>
    <div class="prop-row"><strong>Окна в пол</strong></div>
    <label class="check-row"><input id="allLevelWindowGaps" type="checkbox" ${project.settings.linkTallWindowsAcrossLevels === true ? 'checked' : ''}>
      <span>Общие отступы для всех этажей</span></label>
    <div class="prop-grid">
      <label class="prop-field"><span>Снизу, мм</span>
        <input id="tallWindowBottomGap" type="number" inputmode="numeric" step="10" min="0" value="${Math.round(bottom)}"></label>
      <label class="prop-field"><span>Сверху, мм</span>
        <input id="tallWindowTopGap" type="number" inputmode="numeric" step="10" min="0" value="${Math.round(top)}"></label>
    </div>
    <div class="prop-row" id="tallWindowComputedHeight"><span>Общая высота</span><strong>${Math.round(height)} мм${linked ? ` · ${windowCountLabel(linked)}` : ''}</strong></div>
    ${project.levels.length > 1 ? '<button type="button" id="deleteLevel" class="danger">Удалить этаж</button>' : ''}
  </div>`;
}

export function bindLevelSettings(panel, level, refresh) {
  const field = (id) => panel.querySelector(`#${id}`);
  field('levelName').addEventListener('change', (event) => {
    const name = event.target.value.trim();
    if (name) mutate(() => { level.name = name; });
    else event.target.value = level.name;
  });
  const changeGeometry = (values) => {
    try {
      let result;
      mutate(() => { result = changeLevelGeometry(state.project, level.id, values); });
      if (result?.detached.length) toast(`Фасадные элементы, потерявшие опору: ${result.detached.length}. Они удалены; Ctrl+Z вернёт прежнее состояние.`, true);
    } catch (error) {
      toast(error.message, true);
      refresh();
    }
  };
  field('levelElev').addEventListener('change', (event) => {
    changeGeometry({ elevation: Math.round(Number(event.target.value) * 1000) });
  });
  field('levelHeight').addEventListener('change', (event) => {
    changeGeometry({ height: Math.max(2000, Math.round((Number(event.target.value) || 3) * 1000)) });
  });
  field('levelElevationsLinked').addEventListener('change', (event) => {
    mutate(() => { state.project.settings.linkLevelElevations = event.target.checked; });
  });
  field('slabThickness').addEventListener('change', (event) => {
    const next = Math.round((Number(event.target.value) || 0.3) * 1000);
    mutate(() => { level.slabThickness = Math.min(600, Math.max(120, next)); });
  });
  const updateGaps = (values) => {
    const gaps = setLevelTallWindowOffsets(level, values);
    if (state.project.settings.linkTallWindowsAcrossLevels === true) {
      for (const floor of state.project.levels) setLevelTallWindowOffsets(floor, gaps);
    }
  };
  field('allLevelWindowGaps').addEventListener('change', (event) => {
    mutate(() => {
      state.project.settings.linkTallWindowsAcrossLevels = event.target.checked;
      if (event.target.checked) {
        const { top, bottom } = tallWindowDimensions(level);
        updateGaps({ top, bottom });
      }
    });
  });
  for (const [id, key] of [['tallWindowBottomGap', 'bottom'], ['tallWindowTopGap', 'top']]) {
    field(id).addEventListener('change', (event) => {
      mutate(() => updateGaps({ [key]: Math.max(0, Math.round(Number(event.target.value) || 0)) }));
    });
  }
  field('deleteLevel')?.addEventListener('click', () => deleteLevel(level.id));
}

function renderProjectSettings() {
  const body = el('projectSettingsBody');
  const { project } = state;
  const level = activeLevel(project);
  const hasSite = Boolean(project.site?.boundary?.length || project.site?.underlay);
  const showLevel = !isPhone();
  const layout = `${hasSite}:${showLevel}:${project.levels.length > 1}`;
  const template = document.createElement('template');
  template.innerHTML = `
    <div class="prop-block">
      ${hasSite ? buildingRotationField(rotationId) : ''}
      <label class="prop-field"><span>Размеры на плане</span>
        <select id="unitsSel">
          <option value="mm" ${project.settings.units !== 'm' ? 'selected' : ''}>в миллиметрах — 5000</option>
          <option value="m" ${project.settings.units === 'm' ? 'selected' : ''}>в метрах — 5,00</option>
        </select></label>
    </div>
    <h3>Стены по умолчанию, мм</h3>
    <div class="prop-block">
      <div class="prop-grid">
        ${[['exterior', 'defExterior', 'Наружные'], ['bearing', 'defBearing', 'Несущие'], ['partition', 'defPartition', 'Перегородки']].map(([key, id, label]) => `
          <label class="prop-field"><span>${label}</span>
            <input id="${id}" data-wall-default="${key}" type="number" step="10" min="${WALL_T_MIN}" max="${WALL_T_MAX}" value="${wallClassThickness(project.settings, key)}"></label>`).join('')}
      </div>
      <p class="empty-hint">Толщина наружных стен обновится сразу. Для перегородок новое значение действует при следующей стыковке.</p>
    </div>
    ${showLevel ? `<h3>Этаж</h3>${levelSettingsHtml(level)}` : ''}`;

  if (body.dataset.layout === layout && renderedLevel === level) {
    // Меняем значения без замены полей: правка по blur не отменяет следующий клик.
    const current = [...body.querySelectorAll('input, select')];
    template.content.querySelectorAll('input, select').forEach((field, i) => {
      if (field.type === 'checkbox') current[i].checked = field.checked;
      else if (current[i].value !== field.value) current[i].value = field.value;
    });
    if (showLevel) {
      body.querySelector('#tallWindowComputedHeight strong').textContent =
        template.content.querySelector('#tallWindowComputedHeight strong').textContent;
    }
    return;
  }
  const focusId = body.contains(document.activeElement) ? document.activeElement.id : '';
  const scrollTop = body.scrollTop;
  body.replaceChildren(template.content);
  body.dataset.layout = layout;
  renderedLevel = level;
  body.scrollTop = scrollTop;
  if (focusId) el(focusId)?.focus({ preventScroll: true });
  bindBuildingRotation(body, rotationId);
  body.querySelector('#unitsSel').addEventListener('change', (event) => {
    mutate(() => { state.project.settings.units = event.target.value === 'm' ? 'm' : 'mm'; });
  });
  for (const input of body.querySelectorAll('[data-wall-default]')) {
    input.addEventListener('change', () => {
      mutate(() => { setWallDefaults(state.project, { [input.dataset.wallDefault]: input.value }); });
    });
  }
  if (showLevel) bindLevelSettings(body, level, renderProjectSettings);
}

export function openProjectSettings() {
  const panel = el('projectSettingsPanel');
  if (!panel.matches(':popover-open')) panel.showPopover({ source: el('projectSettingsBtn') });
}

export function bindProjectSettings(renderProps) {
  const trigger = el('projectSettingsBtn');
  const panel = el('projectSettingsPanel');
  const isOpen = () => panel.matches(':popover-open');
  const position = () => {
    const rect = trigger.getBoundingClientRect();
    panel.style.setProperty('--settings-top', `${rect.bottom + 6}px`);
    panel.style.setProperty('--settings-right', `${Math.max(8, innerWidth - rect.right)}px`);
  };
  panel.addEventListener('beforetoggle', (event) => {
    const open = event.newState === 'open';
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      position();
      renderProjectSettings();
    }
  });
  panel.addEventListener('toggle', () => {
    if (isOpen()) return;
    const body = el('projectSettingsBody');
    body.replaceChildren();
    delete body.dataset.layout;
    renderedLevel = null;
  });
  const close = () => {
    panel.hidePopover();
    trigger.focus({ preventScroll: true });
  };
  el('projectSettingsClose').addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen() || document.querySelector('dialog:modal')) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }, true);
  document.addEventListener(PROJECT_CHANGE_EVENT, () => { if (isOpen()) renderProjectSettings(); });
  document.addEventListener(PROJECT_REPLACED_EVENT, () => { if (isOpen()) panel.hidePopover(); });
  window.addEventListener('resize', () => { if (isOpen()) position(); });
  window.matchMedia('(max-width: 640px)').addEventListener('change', () => {
    if (isOpen()) panel.hidePopover();
    if (state.project) renderProps();
  });
}
