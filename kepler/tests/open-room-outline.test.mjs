import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,createRoom,deserializeProject,serializeProject} from '../core/model.js';
import {openRoomOutlineWalls} from '../core/open-room-outline.js';
import {splitWallRooms} from '../core/wall-split.js';
import {applyRoomShapeHandle,roomBoundaryEdges,roomContainsPoint,roomShapeArea,roomShapeHandles} from '../core/room-shape.js';
import {finalizeRoomOutlineKeepOpenings} from '../core/opening-anchor.js';
import {materializeRailings,remapRoomRailings,roomRailings,setRailingProps,setRailingRange} from '../core/railings.js';
import {deriveWalls} from '../core/walls.js';
import {buildHouseMesh} from '../core/mesh3d.js';
import {rotateRoomGroup} from '../core/room-group.js';
import {findFollowers} from '../core/wall-follow.js';

function splitAndMove(project,room){
  const edge=openRoomOutlineWalls(project).find(edge=>edge.rooms[0]===room.id && edge.orient==='v' && edge.edge===room.x+room.w);
  assert.ok(splitWallRooms(project,edge,room.y+room.h/2).ok);
  const handle=roomShapeHandles(room).find(handle=>handle.kind==='edge' && handle.x===room.x+room.w && handle.y<room.y+room.h/2);
  const before=structuredClone(room);
  applyRoomShapeHandle(room,handle,{x:handle.x-1000,y:handle.y});
  remapRoomRailings(room,before,{sameVertices:true});
  finalizeRoomOutlineKeepOpenings(project,room);
}

function assertOnBoundary(project,room){
  const edges=roomBoundaryEdges(room);
  const rails=roomRailings(room,project.rooms,project.settings);
  assert.ok(rails.length>=6);
  for(const seg of rails)assert.ok(edges.some(edge=>edge.orient===seg.orient && Math.abs(edge.edge-seg.edge)<.5 && seg.a>=edge.from-.5 && seg.b<=edge.to+.5),JSON.stringify(seg));
  return rails;
}

test('outdoor contours and house walls never become followers of each other',()=>{
  const outdoor=createRoom('terrace',0,0,4000,3000),house=createRoom('living',4250,0,4000,3000);
  const rooms=[outdoor,house];
  assert.deepEqual(findFollowers(rooms,outdoor.id,roomBoundaryEdges(outdoor)),[]);
  assert.deepEqual(findFollowers(rooms,house.id,roomBoundaryEdges(house)),[]);
});

for(const type of ['balcony','porch','terrace','carport'])test(`${type}: split boundary, shaped floor and railings, save/reopen`,()=>{
  const project=createProject('Контур');
  const house=createRoom('living',10000,0,4000,3000);
  project.rooms.push(house);
  const walls=JSON.stringify(deriveWalls(project));
  const room=createRoom(type,0,0,4000,3000);project.rooms.push(room);
  splitAndMove(project,room);
  assert.equal(room.type,type);
  assert.equal(roomShapeArea(room),10500000);
  assert.equal(roomContainsPoint(room,3500,500),false,'notch is outside the floor');
  assert.equal(JSON.stringify(deriveWalls(project)),walls,'outdoor edges never become house walls');
  assertOnBoundary(project,room);
  const mesh=buildHouseMesh(project,{furniture:true,roof:false});
  assert.ok(mesh.some(face=>face.kind==='railing' && face.railing?.roomId===room.id));
  assert.ok(mesh.every(face=>face.pts.every(point=>Number.isFinite(point.x+point.y+point.z))));
  const copy=deserializeProject(serializeProject(project));
  const restored=copy.rooms.find(candidate=>candidate.id===room.id);
  assert.equal(roomShapeArea(restored),roomShapeArea(room));assertOnBoundary(copy,restored);
});

test('edited glass railings and a gap survive outline editing, rotation and persistence',()=>{
  const project=createProject('Перила');
  const room=createRoom('terrace',0,0,4000,3000);project.rooms.push(room);
  materializeRailings(room,project.rooms,project.settings);
  for(const seg of room.railings)setRailingProps(room,seg.id,{type:'glass',height:1200});
  const top=room.railings.find(seg=>seg.side===0);setRailingRange(room,top.id,400,3600);
  splitAndMove(project,room);
  const rails=assertOnBoundary(project,room);
  assert.ok(rails.every(seg=>seg.type==='glass' && seg.height===1200));
  assert.ok(rails.some(seg=>seg.orient==='h' && seg.edge===0 && seg.a===400),'gap at the top stays open');
  const length=rails.reduce((sum,seg)=>sum+seg.to-seg.from,0);
  rotateRoomGroup(project,[room.id],[]);
  const rotated=assertOnBoundary(project,room);
  assert.equal(rotated.reduce((sum,seg)=>sum+seg.to-seg.from,0),length);
  const copy=deserializeProject(serializeProject(project));
  assert.deepEqual(roomRailings(copy.rooms[0],copy.rooms,copy.settings),rotated);
});
