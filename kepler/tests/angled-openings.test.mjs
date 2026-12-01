import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProject,createOpening,serializeProject,deserializeProject} from '../core/model.js';
import {addManualWall} from '../core/wall-manual.js';
import {deriveWalls,openingRect,doorLeaves} from '../core/walls.js';
import {fitOpeningOffset} from '../core/opening-spacing.js';
import {wallWorldPoint,openingContainsPoint} from '../core/wall-frame.js';
import {buildLevelWalls} from '../core/mesh3d.js';
import {pickBoxes,pickFaces,pickObject,rayFace} from '../core/pick3d.js';
import {buildIfc} from '../core/ifc.js';
import {planEntities,buildStructuredExport} from '../core/export.js';

function fixture() {
  const project=createProject('Наклонная стена');project.levels[0].height=3000;
  const source=addManualWall(project,{x:1000,y:1000},{x:5000,y:4000},{thickness:200});
  const make=(kind,t,width,sill,height)=>{
    const o=createOpening(kind,null,0,0,width);delete o.side;delete o.offset;
    o.host={wallId:source.id,t};o.sill=sill;o.height=height;o.heightMode='fixed';return o;
  };
  project.openings.push(make('door',1500,900,0,2100),make('window',3500,1000,900,1200));
  const wall=deriveWalls(project).find(w=>w.wallId===source.id);
  return {project,wall};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1,`${a} ≈ ${b}`);
const ray=(wall,t,z)=>{const p=wallWorldPoint(wall,t,1000);return {o:{...p,z},d:{x:-wall.normal.x,y:-wall.normal.y,z:0}};};

test('free-angle openings keep true width, exact picking, spacing, door direction and file round trip',()=>{
  const {project,wall}=fixture(),walls=deriveWalls(project),window=project.openings[1];
  const placed=openingRect(project,window,walls);
  assert.equal(wall.z1,3000,'plan inspector, 3D and IFC use the same structural wall height');
  assert.equal(placed.poly.length,4);near(placed.localRect.w,1000);
  near(Math.hypot(placed.poly[1].x-placed.poly[0].x,placed.poly[1].y-placed.poly[0].y),1000);
  assert.ok(openingContainsPoint(placed,wallWorldPoint(wall,3500,0)));
  assert.equal(openingContainsPoint(placed,{x:placed.rect.x,y:placed.rect.y}),false,'AABB corner is not an aperture');
  assert.ok(Math.abs(fitOpeningOffset(project,window,walls,1500)-1500)>=1050,'door and window keep a gap');
  const [leaf]=doorLeaves(project,project.openings[0],walls);
  near(Math.hypot(leaf.open.x-leaf.hinge.x,leaf.open.y-leaf.hinge.y),900);
  near((leaf.open.x-leaf.hinge.x)*(leaf.closed.x-leaf.hinge.x)+(leaf.open.y-leaf.hinge.y)*(leaf.closed.y-leaf.hinge.y),0);
  const restored=deserializeProject(serializeProject(project));
  assert.deepEqual(openingRect(restored,restored.openings[1],deriveWalls(restored)).poly,placed.poly);
});
test('free-angle wall mesh has real door/window holes, jambs and lintels, with correct volume and 3D selection',()=>{
  const {project,wall}=fixture(),faces=buildLevelWalls(project,project.activeLevel);
  const walls=faces.filter(f=>f.kind==='wall'),prepared=pickFaces(walls);
  for(const [t,z] of [[1500,1000],[3500,1500]]) assert.equal(prepared.some(f=>rayFace(ray(wall,t,z),f)!==null),false,'ray passes through actual hole');
  for(const [t,z] of [[700,1000],[1500,2500],[3500,300]]) assert.ok(prepared.some(f=>rayFace(ray(wall,t,z),f)!==null),'solid wall remains');
  let volume=0;
  for(const f of walls.filter(f=>Math.abs(f.normal.z)>.5)) {
    const p=f.pts;
    const area=Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-b.x*a.y;},0))/2;
    volume+=area*p[0].z*f.normal.z;
  }
  near(volume,5000*200*3000-900*200*2100-1000*200*1200);
  const sets={...pickBoxes(project),faces:pickFaces(faces)};
  assert.equal(pickObject(sets,ray(wall,3500,1500)).id,project.openings[1].id);
  const hit=pickObject(sets,ray(wall,700,1000));
  assert.equal(hit.type,'wall');assert.equal(hit.face,'side');assert.ok(hit.point);assert.ok(hit.normal);
});
test('free-angle wall and both openings reach IFC, DXF and structured handoff',()=>{
  const {project,wall}=fixture();
  const ifc=buildIfc(project);assert.equal(ifc.counts.walls,1);assert.equal(ifc.counts.windows,1);assert.equal(ifc.counts.doors,1);
  assert.equal((ifc.text.match(/IFCRELVOIDSELEMENT\(/g)||[]).length,2);
  const entities=planEntities(project);
  assert.ok(entities.some(e=>e.layer==='axes' && e.x1===1000 && e.y1===1000 && e.x2===5000 && e.y2===4000));
  assert.ok(entities.filter(e=>e.type==='line' && e.layer==='walls').length>=4);
  const data=buildStructuredExport(project);
  const out=data.levels[0].openings.find(o=>o.id===project.openings[1].id);
  const expected=wallWorldPoint(wall,3500,0);near(out.center.x,expected.x);near(out.center.y,expected.y);
});

test('Revit wall placement uses the body centre for a justified free-angle wall',()=>{
  const project=createProject();
  const source=addManualWall(project,{x:1000,y:1000},{x:5000,y:4000},{thickness:200,justify:'right'});
  const wall=deriveWalls(project).find(w=>w.wallId===source.id),out=buildStructuredExport(project).levels[0].walls[0];
  near(out.from.x,1000+wall.normal.x*100);near(out.from.y,1000+wall.normal.y*100);
  near(out.to.x,5000+wall.normal.x*100);near(out.to.y,4000+wall.normal.y*100);
  assert.deepEqual(out.axis,source.axis.kind==='line'?{a:source.axis.a,b:source.axis.b}:null);
});
