import bpy,json,math,sys
from pathlib import Path
from mathutils import Vector
root=Path(sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'dist/export-acceptance')
sources=json.loads((root/'fbx-source.json').read_text());records=[]
for source in sources:
 bpy.ops.wm.read_factory_settings(use_empty=True)
 result=bpy.ops.import_scene.fbx(filepath=str(root/(source['name']+'.fbx')),use_custom_normals=True)
 assert 'FINISHED' in result
 meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
 polygons=sum(len(o.data.polygons) for o in meshes)
 assert len(meshes)==source['meshes'],(len(meshes),source['meshes'])
 assert polygons==source['polygons'],(polygons,source['polygons'])
 points=[o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
 assert all(math.isfinite(a) for p in points for a in p)
 bounds={'min':[min(p[i] for p in points) for i in range(3)],'max':[max(p[i] for p in points) for i in range(3)]}
 record={**source,'importedMeshes':len(meshes),'importedPolygons':polygons,'blenderVersion':bpy.app.version_string,'boundsMeters':bounds}
 if source['name']=='angled-openings':
  assert abs(bounds['max'][2]-3.0)<.001,bounds
  def ray(t,z):
   x=(1000+.8*t)/1000;y=-(1000+.6*t)/1000
   return bpy.context.scene.ray_cast(bpy.context.evaluated_depsgraph_get(),Vector((x+.6,y+.8,z)),Vector((-.6,-.8,0)),distance=2.0)
  assert not ray(1500,1)[0],'Door hole is blocked after FBX import'
  assert ray(3500,1.5)[0],'Window glass missing after FBX import'
  assert ray(700,1)[0],'Solid wall missing after FBX import'
  record['doorRayClear']=True;record['glassRayHit']=True;record['solidWallRayHit']=True
 bpy.ops.wm.save_as_mainfile(filepath=str(root/(source['name']+'.blend')))
 records.append(record)
(root/'blender-import.json').write_text(json.dumps(records,indent=2))
print('KEPLER_BLENDER_ACCEPTANCE',json.dumps(records))
