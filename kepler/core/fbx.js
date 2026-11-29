// FBX 7.4 binary, without SDK or DOM. Uses the same full geometry as 3D,
// independently of the current camera, hidden layers and floor clipping.
// FBX coordinates: right-handed, Z up, centimetres, in the building frame.
import { buildHouseMesh } from './mesh3d.js';
import { sortedLevels } from './model.js';

const encoder = new TextEncoder();
const VERSION = 7400;
const property = (type, value) => ({ type, value });
const I = (v) => property('I', v);
const L = (v) => property('L', v);
const D = (v) => property('D', v);
const S = (v) => property('S', String(v));
const array = (type, value) => property(type, value);
const node = (name, properties = [], children = []) => ({ name, properties, children });
const valueNode = (name, value) => node(name, [I(value)]);
const p = (name, type, values, flags = '', label = '') => node('P', [S(name), S(type), S(label), S(flags), ...values]);
const cleanName = (value) => [...String(value ?? '')].map((c) => c.codePointAt(0) < 32 || c.codePointAt(0) === 127 ? ' ' : c).join('').trim().slice(0, 200) || 'Kepler';
const objectName = (name, type) => S(`${cleanName(name)}\x00\x01${type}`);

function encodeProperty({ type, value }) {
  const encoded = type === 'S' ? encoder.encode(value) : null;
  const bytes = type === 'd' ? 8 : 4;
  const length = encoded ? 5 + encoded.length : ['d', 'i'].includes(type) ? 13 + value.length * bytes : type === 'C' ? 2 : type === 'I' ? 5 : 9;
  const result = new Uint8Array(length);
  const view = new DataView(result.buffer);
  result[0] = type.charCodeAt(0);
  if (type === 'S') { view.setUint32(1, encoded.length, true); result.set(encoded, 5); }
  else if (type === 'I') view.setInt32(1, value, true);
  else if (type === 'L') view.setBigInt64(1, BigInt(value), true);
  else if (type === 'D') view.setFloat64(1, value, true);
  else if (type === 'C') view.setUint8(1, value);
  else {
    view.setUint32(1, value.length, true);
    view.setUint32(5, 0, true); // uncompressed array
    view.setUint32(9, value.length * bytes, true);
    for (let i = 0; i < value.length; i += 1) {
      if (type === 'd') view.setFloat64(13 + i * bytes, value[i], true);
      else view.setInt32(13 + i * bytes, value[i], true);
    }
  }
  return result;
}

function binaryFbx(nodes) {
  function prepare(n) {
    n.nameBytes = encoder.encode(n.name);
    n.propertyBytes = n.properties.map(encodeProperty);
    n.propertyLength = n.propertyBytes.reduce((sum, b) => sum + b.length, 0);
    n.size = 13 + n.nameBytes.length + n.propertyLength + n.children.reduce((sum, child) => sum + prepare(child), 0) + (n.children.length ? 13 : 0);
    return n.size;
  }
  const end = 27 + nodes.reduce((sum, n) => sum + prepare(n), 0) + 13;
  // Standard FBX footer: magic, padding to 16 bytes, version, reserved, magic.
  const footerEnd = Math.ceil((end + 16) / 16) * 16;
  if (footerEnd + 144 >= 0xffffffff) throw new Error('Модель слишком велика для FBX 7.4');
  const bytes = new Uint8Array(footerEnd + 144);
  const view = new DataView(bytes.buffer);
  bytes.set(encoder.encode('Kaydara FBX Binary  \x00\x1a\x00'));
  view.setUint32(23, VERSION, true);
  function write(n, offset) {
    const endOffset = offset + n.size;
    view.setUint32(offset, endOffset, true);
    view.setUint32(offset + 4, n.properties.length, true);
    view.setUint32(offset + 8, n.propertyLength, true);
    bytes[offset + 12] = n.nameBytes.length;
    offset += 13; bytes.set(n.nameBytes, offset); offset += n.nameBytes.length;
    for (const b of n.propertyBytes) { bytes.set(b, offset); offset += b.length; }
    for (const child of n.children) offset = write(child, offset);
    return endOffset; // Uint8Array already contains the null records.
  }
  let offset = 27;
  for (const n of nodes) offset = write(n, offset);
  bytes.set([0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66, 0xb1, 0x76, 0xfb, 0x83, 0x1c, 0xf7, 0x26, 0x7e], end);
  view.setUint32(footerEnd + 4, VERSION, true);
  bytes.set([0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3, 0x75, 0x8f, 0x29, 0x0b], footerEnd + 128);
  return bytes;
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
function polygonNormal(points) {
  const n = [0, 0, 0];
  for (let i = 0; i < points.length; i += 1) {
    const c = cross(points[i], points[(i + 1) % points.length]);
    for (let k = 0; k < 3; k += 1) n[k] += c[k];
  }
  const length = Math.hypot(...n);
  return length > 1e-10 ? n.map((v) => v / length) : null;
}

function materialOf(face) {
  const hex = /^#[0-9a-f]{3}$/i.test(face.color) ? face.color.slice(1).split('').map((c) => c + c).join('')
    : /^#[0-9a-f]{6}$/i.test(face.color) ? face.color.slice(1) : 'cccccc';
  const alpha = Number.isFinite(face.alpha) ? Math.min(1, Math.max(0, face.alpha)) : 1;
  return { key: `${hex.toLowerCase()}/${alpha}`, rgb: [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), alpha };
}

function meshGroups(faces, levelIds) {
  const groups = new Map(), materials = new Map();
  let polygons = 0;
  for (const face of faces) {
    // These are visual overlays, not another copy of the underground solid.
    if (['massUnder', 'massLine', 'massVoid'].includes(face.kind) || !face.pts || face.pts.length < 3) continue;
    const material = materialOf(face);
    if (!material.alpha) continue;
    if (face.pts.some((p) => ![p.x, p.y, p.z].every(Number.isFinite))) throw new Error('Модель содержит некорректные координаты');
    const points = face.pts.map((p) => [p.x / 10, -p.y / 10, p.z / 10]);
    let normal = polygonNormal(points);
    if (!normal) continue;
    // Mesh faces have semantic outward normals; reflection of Y reverses winding.
    const target = face.normal ? [face.normal.x, -face.normal.y, face.normal.z] : normal;
    if (dot(normal, target) < 0) { points.reverse(); normal = normal.map((v) => -v); }
    const level = face.level || face.ref?.level;
    const parent = levelIds.has(level) ? level : 'scene';
    const source = face.itemId || face.massId || face.landscapeId || face.roofId || face.entranceId || face.openingId || face.ref?.wallId || face.ref?.key || face.roomId || face.ref?.id || '';
    const key = JSON.stringify([parent, face.kind, source]);
    if (!groups.has(key)) groups.set(key, { name: `${face.kind || 'mesh'}${source ? ` · ${source}` : ''}`, parent, vertices: [], vertexMap: new Map(), polygonKeys: new Set(), indices: [], normals: [], materials: [], materialMap: new Map(), materialKeys: [] });
    const group = groups.get(key);
    const indices = points.map((p) => {
      const vertexKey = p.join(',');
      if (!group.vertexMap.has(vertexKey)) { group.vertexMap.set(vertexKey, group.vertices.length / 3); group.vertices.push(...p); }
      return group.vertexMap.get(vertexKey);
    });
    // Rendering can contain coincident faces (overlapping furniture parts,
    // railings and landscape volumes). Importers otherwise discard these.
    const polygonKey = [...indices].sort((a, b) => a - b).join(',');
    if (group.polygonKeys.has(polygonKey)) continue;
    group.polygonKeys.add(polygonKey);
    if (!materials.has(material.key)) materials.set(material.key, material);
    if (!group.materialMap.has(material.key)) {
      group.materialMap.set(material.key, group.materialKeys.length);
      group.materialKeys.push(material.key);
    }
    for (let i = 0; i < indices.length; i += 1) {
      group.indices.push(i === indices.length - 1 ? -indices[i] - 1 : indices[i]);
      group.normals.push(...normal);
    }
    group.materials.push(group.materialMap.get(material.key));
    polygons += 1;
    // CullingOff keeps thin surfaces two-sided without coplanar duplicate glass.
  }
  return { groups: [...groups.values()], materials: [...materials.values()], polygons };
}

function model(id, name, type = 'Null') {
  return node('Model', [L(id), objectName(name, 'Model'), S(type)], [
    valueNode('Version', 232), node('Properties70', [], [
      p('Lcl Translation', 'Lcl Translation', [D(0), D(0), D(0)], 'A'),
      p('Lcl Rotation', 'Lcl Rotation', [D(0), D(0), D(0)], 'A'),
      p('Lcl Scaling', 'Lcl Scaling', [D(1), D(1), D(1)], 'A'),
      p('Visibility', 'Visibility', [D(1)], 'A'),
    ]), node('Shading', [property('C', 1)]), node('Culling', [S('CullingOff')]),
  ]);
}

function geometry(id, name, group) {
  return node('Geometry', [L(id), objectName(name, 'Geometry'), S('Mesh')], [
    valueNode('GeometryVersion', 124),
    node('Vertices', [array('d', group.vertices)]), node('PolygonVertexIndex', [array('i', group.indices)]),
    node('LayerElementNormal', [I(0)], [valueNode('Version', 101), node('Name', [S('')]),
      node('MappingInformationType', [S('ByPolygonVertex')]), node('ReferenceInformationType', [S('Direct')]),
      node('Normals', [array('d', group.normals)])]),
    node('LayerElementMaterial', [I(0)], [valueNode('Version', 101), node('Name', [S('')]),
      node('MappingInformationType', [S('ByPolygon')]), node('ReferenceInformationType', [S('IndexToDirect')]),
      node('Materials', [array('i', group.materials)])]),
    node('Layer', [I(0)], [valueNode('Version', 100), ...['LayerElementNormal', 'LayerElementMaterial'].map((type) => node('LayerElement', [], [node('Type', [S(type)]), valueNode('TypedIndex', 0)]))]),
  ]);
}

export function buildFbx(project) {
  const levels = sortedLevels(project);
  const site = project.site;
  const hasSite = Boolean(site?.boundary || site?.neighbors?.length || site?.landscape?.objects?.length || site?.terrain?.points?.length);
  const faces = buildHouseMesh(project, { roof: true, roofs: true, site: hasSite, landscape: true, furniture: true, masses: true, facades: true, levels: 'all' });
  const { groups, materials, polygons } = meshGroups(faces, new Set(levels.map((l) => l.id)));
  if (!groups.length) throw new Error('Нет 3D-геометрии для экспорта: добавьте дом или объекты участка');
  let nextId = 1000;
  const rootId = nextId++, objects = [model(rootId, project.name || 'Kepler')], connections = [];
  const connect = (child, parent) => connections.push(node('C', [S('OO'), L(child), L(parent)]));
  connect(rootId, 0);
  const parents = new Map();
  for (const key of new Set(groups.map((g) => g.parent))) {
    const id = nextId++; parents.set(key, id);
    objects.push(model(id, levels.find((l) => l.id === key)?.name || 'Участок и объекты модели'));
    connect(id, rootId);
  }
  const materialIds = new Map();
  for (const m of materials) {
    const id = nextId++; materialIds.set(m.key, id);
    objects.push(node('Material', [L(id), objectName(m.key, 'Material'), S('')], [
      valueNode('Version', 102), node('ShadingModel', [S('phong')]), valueNode('MultiLayer', 0),
      node('Properties70', [], [
        p('DiffuseColor', 'Color', m.rgb.map(D), 'A'), p('DiffuseFactor', 'Number', [D(1)], 'A'),
        p('SpecularColor', 'Color', [D(0.15), D(0.15), D(0.15)], 'A'),
        p('TransparencyFactor', 'Number', [D(1 - m.alpha)], 'A'),
        p('TransparentColor', 'Color', [D(1), D(1), D(1)], 'A'), p('Opacity', 'Number', [D(m.alpha)], 'A'),
      ]),
    ]));
  }
  for (const group of groups) {
    const modelId = nextId++, geometryId = nextId++;
    objects.push(model(modelId, group.name, 'Mesh'), geometry(geometryId, group.name, group));
    connect(modelId, parents.get(group.parent)); connect(geometryId, modelId);
    for (const key of group.materialKeys) connect(materialIds.get(key), modelId);
  }
  const date = new Date();
  const nodes = [
    node('FBXHeaderExtension', [], [valueNode('FBXHeaderVersion', 1003), valueNode('FBXVersion', VERSION), valueNode('EncryptionType', 0),
      node('CreationTimeStamp', [], [valueNode('Version', 1000), ...Object.entries({ Year: date.getUTCFullYear(), Month: date.getUTCMonth() + 1, Day: date.getUTCDate(), Hour: date.getUTCHours(), Minute: date.getUTCMinutes(), Second: date.getUTCSeconds(), Millisecond: date.getUTCMilliseconds() }).map(([k, v]) => valueNode(k, v))]),
      node('Creator', [S('Kepler 3D')])]),
    node('GlobalSettings', [], [valueNode('Version', 1000), node('Properties70', [], [
      ...Object.entries({ UpAxis: 2, UpAxisSign: 1, FrontAxis: 1, FrontAxisSign: -1, CoordAxis: 0, CoordAxisSign: 1, OriginalUpAxis: 2, OriginalUpAxisSign: 1 }).map(([k, v]) => p(k, 'int', [I(v)], '', 'Integer')),
      p('UnitScaleFactor', 'double', [D(1)], '', 'Number'), p('OriginalUnitScaleFactor', 'double', [D(1)], '', 'Number'),
    ])]),
    node('Documents', [], [valueNode('Count', 1), node('Document', [L(nextId), S(cleanName(project.name)), S('Scene')], [node('Properties70'), node('RootNode', [L(0)])])]),
    node('References'),
    node('Definitions', [], [valueNode('Version', 100), valueNode('Count', objects.length), ...['Model', 'Geometry', 'Material'].map((type) => node('ObjectType', [S(type)], [valueNode('Count', objects.filter((o) => o.name === type).length)]))]),
    node('Objects', [], objects), node('Connections', [], connections), node('Takes', [], [node('Current', [S('')])]),
  ];
  return { data: binaryFbx(nodes), counts: { meshes: groups.length, materials: materials.length, polygons } };
}
