// Геометрия второго пояса наружных размеров.
// Ближняя к фасаду цепочка проходит через грани наружных проёмов и оси
// внутренних стен, которые примыкают к этому фасаду.

import { cornerWindowProjections } from './corner-windows.js';
import { isGlazedAssembly } from './glazed-openings.js';
import { levelWindowOpenings } from './spanning-windows.js';
import { openingRect, wallBounds, wallRects } from './walls.js';

const EPS = 2;

function inside(value, from, to) {
  return value >= from - EPS && value <= to + EPS;
}

function addClipped(points, value, from, to) {
  if (inside(value, from, to)) points.push(Math.max(from, Math.min(to, value)));
}

export function planDimensionOpenings(project, walls) {
  const assemblies = (project.openings || []).filter(isGlazedAssembly);
  const openings = levelWindowOpenings(project, walls).filter((opening) => !opening.assemblyPart);
  return placeDimensionOpenings(project, walls, [...openings, ...assemblies]);
}

function placeDimensionOpenings(project, walls, openings) {
  return openings.flatMap((opening) => {
    const placed = openingRect(project, opening, walls);
    if (!placed || placed.wall.hidden) return [];
    const { wall, localRect } = placed;
    const rect = localRect || placed.rect;
    const h = wall.orient !== 'v';
    const from = h ? rect.x : rect.y;
    return [{ opening, wall, rect, from, to: from + (h ? rect.w : rect.h) }];
  });
}

function facadeFaces(walls, edge) {
  const horizontal = edge.orient === 'h';
  const along = horizontal ? 'x' : 'y';
  const across = horizontal ? 'y' : 'x';
  const length = horizontal ? 'w' : 'h';
  const depth = horizontal ? 'h' : 'w';
  const facade = [];
  for (const wall of walls) {
    if (wall.hidden || wall.orient !== edge.orient || !wall.band) continue;
    const inner = wall.band[across] + (edge.inSide > 0 ? wall.band[depth] : 0);
    for (const rect of wallRects(wall)) {
      const outer = rect[across] + (edge.inSide < 0 ? rect[depth] : 0);
      if (Math.abs(outer - edge.at) > EPS) continue;
      const from = Math.max(edge.from, rect[along]);
      const to = Math.min(edge.to, rect[along] + rect[length]);
      if (to > from) facade.push({ wall, from, to, inner });
    }
  }
  return facade;
}

export function facadeOpeningDimensions(walls, edge, openings, facade = openings.length ? facadeFaces(walls, edge) : []) {
  return openings.filter(({ wall, from, to }) =>
    inside(from, edge.from, edge.to) && inside(to, edge.from, edge.to) &&
    facade.some((f) => f.wall === wall && Math.min(to, f.to) > Math.max(from, f.from)));
}

// Крайние точки фасада, косяки окон/дверей и оси примыкающих перегородок.
export function facadeDimensionStations(project, walls, edge, openings = null) {
  const points = [edge.from, edge.to];
  const horizontal = edge.orient === 'h';
  const along = horizontal ? 'x' : 'y';
  const across = horizontal ? 'y' : 'x';
  const depth = horizontal ? 'h' : 'w';
  const facade = facadeFaces(walls, edge);
  const spans = openings ?? placeDimensionOpenings(project, walls, cornerWindowProjections(project, project.openings || [], walls));
  for (const { from, to } of facadeOpeningDimensions(walls, edge, spans, facade)) {
    addClipped(points, from, edge.from, edge.to);
    addClipped(points, to, edge.from, edge.to);
  }

  for (const wall of walls) {
    if (wall.hidden || !wall.center || wall.orient !== (horizontal ? 'v' : 'h')) continue;
    if (!['own', 'shared', 'manual'].includes(wall.kind) || wall.wallType === 'exterior') continue;
    const body = wallBounds(wall);
    if (!body) continue;
    const station = (wall.center[`${along}1`] + wall.center[`${along}2`]) / 2;
    if (facade.some((f) => inside(f.inner, body[across], body[across] + body[depth]) && inside(station, f.from, f.to))) {
      addClipped(points, station, edge.from, edge.to);
    }
  }
  points.sort((a, b) => a - b);
  return points.filter((point, index) => index === 0 || Math.abs(point - points[index - 1]) > EPS);
}

// Один внутренний пояс на проём. При двух подходящих комнатах выбираем
// сторону, где перегородка уже служит верхней или левой линией размера.
export function roomDoorDimensions(roomEdges, openings) {
  const dimensions = new Map();
  for (const { opening, wall, rect, from, to } of openings) {
    if (opening.kind !== 'door' || wall.orient === 'a' || (wall.wallType === 'exterior' && wall.kind !== 'shared')) continue;
    const horizontal = wall.orient === 'h';
    const min = horizontal ? rect.y : rect.x;
    const max = min + (horizontal ? rect.h : rect.w);
    let target;
    for (const edge of roomEdges) {
      const face = edge.inSide > 0 ? max : min;
      if (edge.orient !== wall.orient || Math.abs(edge.at - face) > EPS ||
          !inside(from, edge.from, edge.to) || !inside(to, edge.from, edge.to)) continue;
      if (!target || edge.inSide > target.inSide) target = edge;
    }
    if (!target) continue;
    if (!dimensions.has(target)) dimensions.set(target, [target.from, target.to]);
    for (const point of [from, to]) addClipped(dimensions.get(target), point, target.from, target.to);
  }
  for (const [edge, points] of dimensions) {
    points.sort((a, b) => a - b);
    dimensions.set(edge, points.filter((point, index) => index === 0 || point - points[index - 1] > EPS));
  }
  return dimensions;
}
