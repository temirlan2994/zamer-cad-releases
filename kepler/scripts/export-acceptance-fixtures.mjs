// Reproducible files for independent import in Blender, IfcOpenShell and Revit.
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {buildFbx} from '../core/fbx.js';
import {buildIfc} from '../core/ifc.js';
import {buildConceptJson} from '../core/concept-handoff.js';
import {buildTemplate} from '../core/templates.js';
import {createProject,createOpening,serializeProject} from '../core/model.js';
import {addManualWall} from '../core/wall-manual.js';

const output=resolve(process.argv[2]||'dist/export-acceptance');await mkdir(output,{recursive:true});
const angled=createProject('Наклонная стена');angled.levels[0].height=3000;
const wall=addManualWall(angled,{x:1000,y:1000},{x:5000,y:4000},{thickness:200});
for(const [kind,t,width,sill,height] of [['door',1500,900,0,2100],['window',3500,1000,900,1200]]){
  const o=createOpening(kind,null,0,0,width);delete o.side;delete o.offset;
  Object.assign(o,{host:{wallId:wall.id,t},sill,height,heightMode:'custom'});angled.openings.push(o);
}
const records=[];
for(const [name,project] of [['garden-villa',buildTemplate('garden-villa')],['angled-openings',angled]]){
  const fbx=buildFbx(project),ifc=buildIfc(project);
  await writeFile(join(output,`${name}.fbx`),fbx.data);
  await writeFile(join(output,`${name}.ifc`),ifc.text);
  await writeFile(join(output,`${name}.export.json`),JSON.stringify(await buildConceptJson(project),null,2));
  await writeFile(join(output,`${name}.kepler.json`),serializeProject(project));
  records.push({name,...fbx.counts,ifc:ifc.counts});
}
await writeFile(join(output,'fbx-source.json'),JSON.stringify(records,null,2));
console.log(JSON.stringify({output,records}));
