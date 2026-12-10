// Стопка объектов под точкой плана — без DOM. Порядок соответствует
// отрисовке: мебель, проёмы, стены, затем помещения сверху вниз.

import { levelWindowOpenings } from './spanning-windows.js';
import { isOpenRoom, isShaft } from './catalog.js';
import { isFixedSizeComp, pointInComposite } from './composite.js';
import { itemRect } from './furnish.js';
import { roomContainsPoint } from './room-shape.js';
import { openingRect, wallContains } from './walls.js';
import { openingContainsPoint } from './wall-frame.js';
import { railingHit } from './railings.js';
import { openRoomOutlineHit } from './open-room-outline.js';

// Мебель реагирует на мышь только при крупном плане (знаменатель масштаба ≤ 80,
// как в строке состояния «≈ 1:80»): издали мышь работает с помещением, и мебель
// не сдвигается случайно. scale — пикселей на мм.
export const ITEM_EDIT_DENOMINATOR = 80;
export function itemsEditable(scale) {
  return !(scale > 0) || Math.round(96 / 25.4 / scale) <= ITEM_EDIT_DENOMINATOR;
}

function itemContains(item, point) {
  if (isFixedSizeComp(item)) return pointInComposite(item, point.x, point.y);
  const rect = itemRect(item);
  return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}

function openingContains(project, walls, opening, point, scale) {
  const placed = openingRect(project, opening, walls);
  if (!placed) return false;
  const pad = 8 / scale + 40;
  return openingContainsPoint(placed,point,pad);
}

export function planHitStack(project, walls, scale, point, items = project.items) {
  const hits = [];
  for (let i = items.length - 1; i >= 0 && itemsEditable(scale); i -= 1) {
    const item = items[i];
    if (itemContains(item, point)) hits.push({ type: 'item', id: item.id, entity: item });
  }
  const openings = levelWindowOpenings(project, walls);
  for (let i = openings.length - 1; i >= 0; i -= 1) {
    const opening = openings[i];
    if (openingContains(project, walls, opening, point, scale) && (!opening.corner || !hits.some((hit) => hit.id === opening.id))) {
      hits.push({ type: 'opening', id: opening.id, entity: opening });
    }
  }
  for (let i = walls.length - 1; i >= 0; i -= 1) {
    const wall = walls[i];
    if (wall.kind === 'joint' || wall.kind === 'chamfer') continue;
    if (wallContains(wall, point)) {
      hits.push({ type: 'wall', key: wall.key, from: wall.from, entity: wall });
    }
  }
  // Перила открытых помещений — над полом террасы, под стенами дома.
  const rail = railingHit(project, point, scale > 0 ? 6 / scale + 15 : 60);
  const underHouse = rail && project.rooms.some((r) => !isOpenRoom(r) && !isShaft(r) && roomContainsPoint(r, point.x, point.y));
  if (rail && !underHouse && !walls.some((wall) => wall.kind !== 'joint' && wall.kind !== 'chamfer' && wallContains(wall, point))) {
    hits.push({ type: 'railing', roomId: rail.room.id, id: rail.seg.id, at: rail.at, entity: rail.seg });
  }
  for(const edge of openRoomOutlineHit(project,point,scale>0?6/scale:60)) {
    if(project.rooms.some(room=>!isOpenRoom(room) && !isShaft(room) && roomContainsPoint(room,point.x,point.y)))continue;
    hits.push({type:'wall',key:edge.key,from:edge.from,entity:edge});
  }
  const roomLayer = (room) => (isShaft(room) ? 3 : room.parentId ? 2 : isOpenRoom(room) ? 0 : 1);
  const roomOrder = project.rooms.map((room, index) => ({ room, index }))
    .sort((a, b) => roomLayer(a.room) - roomLayer(b.room) || a.index - b.index)
    .reverse();
  for (const { room } of roomOrder) {
    if (roomContainsPoint(room, point.x, point.y)) hits.push({ type: 'room', id: room.id, entity: room });
  }
  return hits;
}

export function pickStackHit(stack, clickNumber = 1) {
  if (!stack.length) return null;
  const index = (Math.max(1, clickNumber) - 1) % stack.length;
  return stack[index];
}
