// Отображение и освещение вида (core/view-display.js): умолчания, проверка
// значений, у каждого вида своё, в проекте — только отличия от умолчаний.
import test from 'node:test';
import assert from 'node:assert/strict';
import { activePlanItems, VIEW_DISPLAY_DEFAULT, normalizeViewDisplay, setViewDisplay, viewDisplay, viewIdOf } from '../core/view-display.js';
import { createItem, createProject, deserializeProject, serializeProject } from '../core/model.js';

test('без записи — умолчания; чужие значения отбрасываются', () => {
  assert.deepEqual(viewDisplay({}, 'plan:L1'), VIEW_DISPLAY_DEFAULT);
  assert.deepEqual(normalizeViewDisplay({ rooms: 'pink', shadows: 'yes', length: 'long', light: 'fixed', extra: 1 }),
    { ...VIEW_DISPLAY_DEFAULT, length: 'long', light: 'fixed' });
});

test('у каждого вида своё; в проекте — только отличия, пусто — записи нет', () => {
  const p = { activeLevel: 'L1' };
  setViewDisplay(p, 'plan:L1', { rooms: 'gray', shadows: false });
  setViewDisplay(p, 'site', { sunShadow: false });
  assert.deepEqual(p.viewDisplay, { 'plan:L1': { rooms: 'gray', shadows: false }, site: { sunShadow: false } });
  assert.equal(viewDisplay(p, 'plan:L2').rooms, 'color', 'другой этаж — свои настройки');
  assert.equal(viewDisplay(p, 'plan:L1').light, 'sun');
  setViewDisplay(p, 'plan:L1', { rooms: 'color', shadows: true });
  setViewDisplay(p, 'site', { sunShadow: true });
  assert.equal('viewDisplay' in p, false, 'всё по умолчанию — поля нет');
});

test('вид режима: план — активного этажа, участок и ландшафт — свои', () => {
  const p = { activeLevel: 'L2' };
  assert.equal(viewIdOf(p, 'plan'), 'plan:L2');
  assert.equal(viewIdOf(p, 'site'), 'site');
  assert.equal(viewIdOf(p, 'landscape'), 'landscape');
});

test('скрытие мебели сохраняется в проекте как свойство вида, конструкции остаются видимыми', () => {
  const project = createProject('Слои плана');
  for (const kind of ['table', 'stairs', 'column']) project.items.push(createItem(kind, 1000, 1000, 600, 600));
  setViewDisplay(project, viewIdOf(project), { furniture: false });
  const restored = deserializeProject(serializeProject(project));
  assert.deepEqual(activePlanItems({ project: restored, modeName: 'plan' }).map(({ kind }) => kind), ['stairs', 'column']);
  assert.equal(viewDisplay(restored, 'plan:another-floor').furniture, true);
  assert.equal(restored.items.length, 3);
});

test('presets: hide optional annotations without changing geometry and keep each view independent', async () => {
  const { applyViewPreset } = await import('../core/view-display.js');
  const project={activeLevel:'L1',rooms:[{id:'r',x:0,y:0,w:5000,h:4000}]};
  const rooms=JSON.stringify(project.rooms);
  assert.equal(applyViewPreset(project,'plan:L1','presentation'),true);
  assert.equal(viewDisplay(project,'plan:L1').annotations,'none');
  assert.equal(viewDisplay(project,'plan:L2').annotations,'auto');
  assert.equal(applyViewPreset(project,'plan:L1','drawing'),true);
  assert.equal(viewDisplay(project,'plan:L1').annotations,'all');
  assert.equal(viewDisplay(project,'plan:L1').rooms,'gray');
  assert.equal(JSON.stringify(project.rooms),rooms);
  assert.equal(applyViewPreset(project,'plan:L1','unknown'),false);
});
