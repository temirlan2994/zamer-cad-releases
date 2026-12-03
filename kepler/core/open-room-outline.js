// Editable boundaries of outdoor rooms. These are UI edges, never building walls.
import {isOpenRoom} from './catalog.js';
import {roomBoundaryEdges} from './room-shape.js';

export function openRoomOutlineWalls(project) {
  return (project.rooms || []).filter(isOpenRoom).flatMap(room=>roomBoundaryEdges(room).map(edge=>({
    ...edge, kind:'outline', key:`outline|${room.id}|${edge.index}`, rooms:[room.id], thickness:0,
    center:edge.orient==='h'
      ? {x1:edge.from,y1:edge.edge,x2:edge.to,y2:edge.edge}
      : {x1:edge.edge,y1:edge.from,x2:edge.edge,y2:edge.to},
  })));
}

export function openRoomOutlineHit(project,point,tolerance) {
  return openRoomOutlineWalls(project).filter(edge=>{
    const along=edge.orient==='h'?point.x:point.y;
    const across=edge.orient==='h'?point.y:point.x;
    return Math.abs(across-edge.edge)<=tolerance && along>=edge.from && along<=edge.to;
  });
}
