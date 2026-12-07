// Производный главный вход: наружная дверь, площадка и подъём от земли к
// отметке пола. Геометрия не сохраняется в проекте и всегда пересчитывается.
import test from 'node:test';
import assert from 'node:assert/strict';

import { deriveEntrances, entranceParts } from '../core/entrance.js';
import { entranceDrawingFaces, entranceFaces } from '../core/mesh3d.js';
import { createLevel, createOpening, createProject, createRoom, levelProject, serializeProject, deserializeProject } from '../core/model.js';
import { deriveWalls } from '../core/walls.js';

function house({ zero = 1000, side = 0, role = 'main' } = {}) {
  const project = createProject();
  project.settings.exterior = 250;
  project.envelope.zeroAboveGround = zero;
  const room = createRoom('entrance', 0, 0, 5000, 4000);
  room.id = 'entry-room';
  const door = createOpening('door', room.id, side, side % 2 ? 2000 : 2500, 1000);
  door.id = 'front-door';
  if (role != null) door.entryRole = role;
  project.rooms.push(room);
  project.openings.push(door);
  return { project, room, door };
}

test('свои размеры и материал крыльца сохраняются отдельно от двери', () => {
  const { project, door } = house();
  door.entrance = { width: 3200, landingDepth: 2200, tread: 400, stepCount: 4, material: 'graphite' };
  const [entry] = deriveEntrances(project);
  assert.equal(entry.landing.width, 3200);
  assert.equal(entry.landing.depth, 2200);
  assert.equal(entry.steps.width, 3200);
  assert.equal(entry.steps.count, 4);
  assert.equal(entry.steps.riser, 250);
  assert.equal(entry.steps.run, 1600);
  assert.equal(entry.color, '#4d5254');
  assert.equal(door.width, 1000);
  assert.deepEqual(deriveEntrances(deserializeProject(serializeProject(project))), [entry]);
  door.entrance.enabled = false;
  assert.deepEqual(deriveEntrances(project), []);
  assert.equal(project.openings.length, 1, 'отключение крыльца сохраняет дверь');
});

test('главная наружная дверь даёт стабильную площадку и ступени до ±0.000', () => {
  const { project } = house();
  const before = JSON.stringify(project);
  const [entrance] = deriveEntrances(project);

  assert.equal(entrance.id, 'auto-entry:front-door');
  assert.equal(entrance.openingId, 'front-door');
  assert.equal(entrance.levelId, project.activeLevel);
  assert.equal(entrance.mainSource, 'explicit');
  assert.equal(entrance.status, 'ready');
  assert.deepEqual(entrance.outward, { x: 0, y: -1 });
  assert.deepEqual(entrance.threshold, { x: 2500, y: -250, z: 0 });
  assert.equal(entrance.groundZ, -1000);
  assert.equal(entrance.rise, 1000);

  assert.deepEqual([entrance.landing.id, entrance.landing.kind], ['auto-entry:front-door:landing', 'landing']);
  assert.equal(entrance.landing.z, 0);
  assert.equal(entrance.landing.width, 1600);
  assert.equal(entrance.landing.depth, 1500);
  assert.equal(entrance.landing.polygon.length, 4);

  assert.equal(entrance.steps.enabled, true);
  assert.equal(entrance.steps.count, 7);
  assert.ok(entrance.steps.riser <= 150);
  assert.equal(entrance.steps.tread, 300);
  assert.equal(entrance.steps.run, 2100);
  assert.deepEqual(entrance.steps.bottomCenter, { x: 2500, y: -3850 });
  assert.equal(entrance.ramp.enabled, false);
  assert.deepEqual(entrance.components.map((component) => component.kind), ['landing', 'steps']);

  assert.equal(JSON.stringify(project), before, 'deriveEntrances не пишет производные объекты в project');
  assert.deepEqual(deriveEntrances(project), [entrance], 'повторный расчёт детерминирован');
});

test('швы на боках крыльца идут по уровням ступеней, через стык с площадкой', () => {
  const { project, door } = house({ side: 1 });
  const [landing, upper, lower] = entranceParts(deriveEntrances(project)[0]);
  const edges = (key) => entranceFaces(project).filter((f) => f.stairPart === key).flatMap((f) => f.edges);
  const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.01;
  const hasSeam = (part, z, a, b) => edges(part.key).some(([p, q]) =>
    p.z === z && q.z === z && ((same(p, a) && same(q, b)) || (same(p, b) && same(q, a))));
  for (const [back, front] of [[0, 3], [1, 2]]) {
    assert.ok(hasSeam(landing, lower.z, landing.polygon[back], landing.polygon[front]));
    assert.ok(hasSeam(upper, lower.z, upper.polygon[back], upper.polygon[front]));
    const join = upper.polygon[front];
    const vertical = [...edges(upper.key), ...edges(lower.key)]
      .filter(([a, b]) => same(a, join) && same(b, join) && a.z !== b.z);
    assert.equal(vertical.length, 1);
    assert.deepEqual(vertical[0].map((p) => p.z).sort((a, b) => a - b), [lower.z, upper.z]);
  }
  door.entrance = { shapeEdits: { 'step-2': { left: -300 } } };
  assert.ok(!hasSeam(upper, lower.z, upper.polygon[0], upper.polygon[3]), 'шов обрывается у смещённого края');
  assert.ok(hasSeam(upper, lower.z, upper.polygon[1], upper.polygon[2]), 'выровненный край сохраняет шов');
});

test('совпадающие боковины крыльца рисуются сплошной поверхностью', () => {
  const { project, door } = house({ side: 1 });
  const [landing, upper, lower] = entranceParts(deriveEntrances(project)[0]);
  const original = entranceFaces(project);
  const drawing = entranceDrawingFaces(original);
  const sides = drawing.filter((f) => f.triangles);
  assert.equal(sides.length, 2);
  const depth = (p) => p.x * landing.yAxis.x + p.y * landing.yAxis.y;
  const triangleArea = ([a, b, c]) => Math.abs((depth(b) - depth(a)) * (c.z - a.z) - (depth(c) - depth(a)) * (b.z - a.z)) / 2;
  const sideArea = entranceParts(deriveEntrances(project)[0]).reduce((area, part) =>
    area + (part.rect.front - part.rect.back) * (part.z - part.z0), 0);
  for (const side of sides) {
    assert.ok(Math.abs(side.triangles.reduce((area, triangle) => area + triangleArea(triangle), 0) - sideArea) < 0.01);
    assert.ok(side.edges.some(([a, b]) => a.z === lower.z && b.z === lower.z &&
      Math.abs(depth(a) - depth(landing.polygon[0])) < 0.01 && Math.abs(depth(b) - depth(lower.polygon[3])) < 0.01));
  }
  const risers = drawing.filter((f) => f.stairPart === upper.key &&
    f.normal.x * upper.yAxis.x + f.normal.y * upper.yAxis.y > 0.99);
  assert.equal(risers.length, 1);
  assert.equal(Math.min(...risers[0].pts.map((p) => p.z)), lower.z);
  assert.deepEqual(entranceDrawingFaces(original, door.id), original, 'при редактировании ступени доступны её грани');
});

test('готовые стены этажа переиспользуются без изменения результата входа', () => {
  const { project } = house();
  const walls = deriveWalls(levelProject(project, project.activeLevel));
  const regular = deriveEntrances(project);
  const prepared = deriveEntrances(project, { wallsByLevel: new Map([[project.activeLevel, walls]]) });
  assert.deepEqual(prepared, regular);
});

test('проект без подходящих наружных дверей не требует входной геометрии', () => {
  const project = createProject();
  for (let i = 0; i < 80; i += 1) {
    const room = createRoom('bedroom', (i % 10) * 4200, Math.floor(i / 10) * 4200, 4000, 4000);
    project.rooms.push(room);
  }
  const service = createOpening('door', project.rooms[0].id, 0, 2000, 1000);
  service.entryRole = 'service';
  project.openings.push(service);
  assert.deepEqual(deriveEntrances(project), []);
});

test('без заданного ±0.000 вход найден, но остаётся pending без геометрии', () => {
  const { project } = house({ zero: null });
  const [entrance] = deriveEntrances(project);
  assert.equal(entrance.id, 'auto-entry:front-door');
  assert.equal(entrance.status, 'pending');
  assert.equal(entrance.reason, 'building-datum-required');
  assert.equal(entrance.groundZ, null);
  assert.equal(entrance.rise, null);
  assert.equal(entrance.landing, null);
  assert.equal(entrance.steps, null);
  assert.equal(entrance.ramp, null);
  assert.deepEqual(entrance.components, []);
});

test('режим both раскладывает ступени и прямой пандус рядом на общей площадке', () => {
  const { project } = house();
  project.envelope.entrance = { mode: 'both' };
  const [entrance] = deriveEntrances(project);

  assert.equal(entrance.mode, 'both');
  assert.equal(entrance.landing.width, 3000);
  assert.equal(entrance.steps.enabled, true);
  assert.equal(entrance.ramp.enabled, true);
  assert.equal(entrance.ramp.rise, 1000);
  assert.equal(entrance.ramp.run, 12500);
  assert.ok(Math.abs(entrance.ramp.slope - 0.08) < 1e-12);
  assert.notEqual(entrance.steps.lateralOffset, entrance.ramp.lateralOffset);
  assert.deepEqual(entrance.components.map((component) => component.kind), ['landing', 'steps', 'ramp']);
});

test('main выбирается только среди наружных дверей нижнего занятого этажа', () => {
  const project = createProject();
  project.envelope.zeroAboveGround = 500;
  project.settings.exterior = 250;
  const left = createRoom('living', 0, 0, 4000, 4000);
  const right = createRoom('hall', 4100, 0, 4000, 4000);
  left.id = 'left';
  right.id = 'right';
  const innerMain = createOpening('door', left.id, 1, 2000, 900);
  innerMain.id = 'inner-main';
  innerMain.entryRole = 'main';
  const lowerOuter = createOpening('door', right.id, 2, 2000, 900);
  lowerOuter.id = 'lower-outer';
  project.rooms.push(left, right);
  project.openings.push(innerMain, lowerOuter);

  const upper = createLevel('2 этаж', 3000, 3000, 'L2');
  const upperRoom = createRoom('entrance', 0, 0, 4000, 4000);
  upperRoom.id = 'upper-room';
  const upperMain = createOpening('door', upperRoom.id, 0, 2000, 1000);
  upperMain.id = 'upper-main';
  upperMain.entryRole = 'main';
  upper.rooms.push(upperRoom);
  upper.openings.push(upperMain);
  project.levels.push(upper);

  const [entrance] = deriveEntrances(project);
  assert.equal(entrance.openingId, 'lower-outer', 'внутренняя main-дверь и дверь верхнего этажа не кандидаты');
  assert.equal(entrance.levelId, 'L1');
  assert.equal(entrance.mainSource, 'room');
});

test('явно служебная наружная дверь не становится главным входом', () => {
  const { project } = house({ role: 'service' });
  assert.deepEqual(deriveEntrances(project), []);
});

test('автоматический вход можно отключить, а mode none оставляет только площадку', () => {
  const { project } = house();
  project.envelope.entrance.mode = 'none';
  const [landingOnly] = deriveEntrances(project);
  assert.equal(landingOnly.steps.enabled, false);
  assert.equal(landingOnly.ramp.enabled, false);
  assert.deepEqual(landingOnly.components.map((component) => component.kind), ['landing']);

  project.envelope.entrance.enabled = false;
  assert.deepEqual(deriveEntrances(project), []);
});
