// Геометрия второго пояса наружных размеров.
// Ближняя к фасаду цепочка проходит через грани наружных проёмов и оси
// внутренних стен, которые примыкают к этому фасаду.

import { cornerWindowProjections } from './corner-windows.js';
import { hostOpeningRoom, openingRect, wallBounds, wallRects } from './walls.js';

const EPS = 2;

function inside(value, from, to) {
  return value >= from - EPS && value <= to + EPS;
}

function addClipped(points, value, from, to) {
  if (inside(value, from, to)) points.push(Math.max(from, Math.min(to, value)));
}

// edge — ребро наружного контура стен.
// Возвращает координаты вдоль фасада: крайние точки, косяки окон/дверей и
// оси примыкающих внутренних стен. Координаты отсортированы и без дублей.
export function facadeDimensionStations(project, walls, edge) {
  const points = [edge.from, edge.to];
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
  const rooms = new Map(project.rooms.map((room) => [room.id, room]));
  for (const opening of cornerWindowProjections(project, project.openings || [], walls)) {
    const room = opening.host ? hostOpeningRoom(project, opening, walls)?.room : rooms.get(opening.roomId);
    if (!room || room.parentId) continue;
    const placed = openingRect(project, opening, walls);
    if (!placed) continue;
    const start = placed.rect[along];
    const end = start + placed.rect[length];
    if (!facade.some((f) => f.wall === placed.wall && Math.min(end, f.to) > Math.max(start, f.from))) continue;
    addClipped(points, start, edge.from, edge.to);
    addClipped(points, end, edge.from, edge.to);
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
