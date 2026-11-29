import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFbx } from '../core/fbx.js';
import { createLevel, createOpening, createProject, createRoom } from '../core/model.js';
import { buildTemplate } from '../core/templates.js';
import { createMass } from '../core/masses.js';
import { child, properties, readFbx } from './helpers/fbx.mjs';

function fixture() {
  const project = createProject('Дом «FBX» с участком');
  const room = createRoom('living', 1000, 2000, 5000, 4000);
  project.rooms.push(room);
  project.openings.push(createOpening('window', room.id, 0, 2000, 1200));
  project.levels.push(createLevel('2 этаж', 3200, 2800, 'L2'));
  project.activeLevel = 'L2'; project.rooms.push(createRoom('bedroom', 1000, 2000, 3000, 4000));
  project.items.push({ id: 'chair-export', kind: 'chair', x: 2500, y: 3000, w: 500, h: 500, rotation: 30 });
  project.masses = [createMass({ x: 10000, y: 10000, w: 1000, d: 2000, h: 1200 })];
  project.site.boundary = [{ x: -5000, y: -5000 }, { x: 20000, y: -5000 }, { x: 20000, y: 20000 }, { x: -5000, y: 20000 }];
  return project;
}

test('FBX binary: independent records, units, Z up and complete object connections', () => {
  const { data, counts } = buildFbx(fixture());
  assert.ok(data instanceof Uint8Array);
  const nodes = readFbx(data), globals = properties(nodes.find((n) => n.name === 'GlobalSettings'));
  assert.deepEqual(globals.get('UpAxis'), [2]);
  assert.deepEqual(globals.get('UnitScaleFactor'), [1]);
  const objects = nodes.find((n) => n.name === 'Objects').children;
  const ids = objects.map((o) => o.props[0]); assert.equal(new Set(ids).size, ids.length);
  const definitions = nodes.find((n) => n.name === 'Definitions');
  assert.equal(child(definitions, 'Count').props[0], objects.length);
  const meshes = objects.filter((o) => o.name === 'Geometry'); assert.equal(meshes.length, counts.meshes);
  for (const c of nodes.find((n) => n.name === 'Connections').children) {
    assert.equal(c.props[0], 'OO');
    assert.ok(ids.includes(c.props[1])); assert.ok(c.props[2] === 0 || ids.includes(c.props[2]));
  }
  let polygons = 0;
  for (const g of meshes) {
    const verts = child(g, 'Vertices').props[0], indices = child(g, 'PolygonVertexIndex').props[0];
    const normals = child(child(g, 'LayerElementNormal'), 'Normals').props[0];
    assert.ok(verts.every(Number.isFinite)); assert.equal(normals.length, indices.length * 3);
    assert.ok(indices.every((i) => (i < 0 ? -i - 1 : i) < verts.length / 3));
    assert.ok(indices.at(-1) < 0);
    const uniqueFaces = new Set(); let polygon = [];
    for (const index of indices) {
      polygon.push(index < 0 ? -index - 1 : index);
      if (index < 0) {
        const key = polygon.sort((a, b) => a - b).join(',');
        assert.ok(!uniqueFaces.has(key), 'no coincident duplicate polygons');
        uniqueFaces.add(key); polygon = [];
      }
    }
    const faceCount = indices.filter((i) => i < 0).length; polygons += faceCount;
    assert.equal(child(child(g, 'LayerElementMaterial'), 'Materials').props[0].length, faceCount);
    for (let i = 0; i < normals.length; i += 3) assert.ok(Math.abs(Math.hypot(...normals.slice(i, i + 3)) - 1) < 1e-8);
  }
  assert.equal(polygons, counts.polygons);
});

test('FBX keeps millimetre dimensions, floor elevations and outward winding after Y reflection', () => {
  const nodes = readFbx(buildFbx(fixture()).data), objects = nodes.find((n) => n.name === 'Objects').children;
  const floors = objects.filter((o) => o.name === 'Geometry' && o.props[1].startsWith('floor ·'));
  assert.equal(floors.length, 2, 'exports all floors, even though upper floor is active');
  const vertices = child(floors[0], 'Vertices').props[0];
  const axis = (k) => vertices.filter((_, i) => i % 3 === k);
  assert.deepEqual([Math.min(...axis(0)), Math.max(...axis(0))], [100, 600], '5 m room becomes 500 cm');
  assert.deepEqual([Math.min(...axis(1)), Math.max(...axis(1))], [-600, -200], 'Y is reflected');
  assert.deepEqual([...new Set(child(floors[1], 'Vertices').props[0].filter((_, i) => i % 3 === 2))], [320.1]);
  const indices = child(floors[0], 'PolygonVertexIndex').props[0].map((i) => i < 0 ? -i - 1 : i);
  const [a, b, c] = indices.slice(0, 3).map((i) => vertices.slice(i * 3, i * 3 + 3));
  assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0, 'floor faces upward');
});

test('FBX preserves glass alpha, colours, furniture, masses, site and Cyrillic hierarchy', () => {
  const project = fixture(), before = JSON.stringify(project);
  const { data } = buildFbx(project), nodes = readFbx(data), objects = nodes.find((n) => n.name === 'Objects').children;
  assert.equal(JSON.stringify(project), before, 'export never changes the project');
  const names = objects.map((o) => o.props[1]);
  for (const text of ['Дом «FBX» с участком', '2 этаж', 'glass ·', 'window-frame ·', 'furniture · chair-export', 'ground', 'mass ·', 'roof ·']) {
    assert.ok(names.some((name) => name.includes(text)), text);
  }
  const glass = objects.find((o) => o.name === 'Material' && o.props[1].startsWith('8fb8dc/0.38'));
  assert.deepEqual(properties(glass).get('Opacity'), [0.38]);
  assert.deepEqual(properties(glass).get('TransparencyFactor'), [0.62]);
  assert.deepEqual(properties(glass).get('DiffuseColor'), [143 / 255, 184 / 255, 220 / 255]);
  assert.ok(!names.some((name) => name.startsWith('massUnder')));
});

test('FBX exports a complex villa including landscape without changing its model', () => {
  const project = buildTemplate('garden-villa'), before = JSON.stringify(project);
  const { data, counts } = buildFbx(project), nodes = readFbx(data);
  assert.equal(JSON.stringify(project), before);
  assert.ok(counts.polygons > 1000);
  const names = nodes.find((n) => n.name === 'Objects').children.filter((n) => n.name === 'Geometry').map((n) => n.props[1]);
  assert.ok(names.some((n) => n.startsWith('entrance')));
  assert.ok(names.some((n) => n.startsWith('stairs')));
  assert.ok(names.some((n) => /landscape|water|plant|tree/.test(n)));
});

test('FBX reports an empty project instead of producing a misleading file', () => {
  assert.throws(() => buildFbx(createProject()), /Нет 3D-геометрии/);
});
