from pathlib import Path
import json,math,sys
import ifcopenshell, ifcopenshell.validate, ifcopenshell.geom, ifcopenshell.util.shape
root=Path(sys.argv[1] if len(sys.argv)>1 else 'dist/export-acceptance');results=[]
for name in ['garden-villa','angled-openings']:
 f=ifcopenshell.open(root/(name+'.ifc'))
 logger=ifcopenshell.validate.json_logger();ifcopenshell.validate.validate(f,logger)
 errors=[{'message':s['message'],'level':s['level']} for s in logger.statements]
 shapes=[];failures=[]
 for product in f.by_type('IfcProduct'):
  if not product.Representation:continue
  try:
   shape=ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(),product)
   assert all(math.isfinite(x) for x in shape.geometry.verts)
   shapes.append({'type':product.is_a(),'id':product.GlobalId,'vertices':len(shape.geometry.verts)//3,'volume':ifcopenshell.util.shape.get_volume(shape.geometry)})
  except Exception as e:failures.append({'type':product.is_a(),'id':product.GlobalId,'error':str(e)})
 if name=='angled-openings':
  wall=[s for s in shapes if s['type']=='IfcWall'][0]
  assert abs(wall['volume']-2.382)<.001,wall
 results.append({'file':name,'schema':f.schema,'validation':errors,'geometryFailures':failures,'shapes':shapes})
(root/'ifcopenshell-import.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
print(json.dumps([{'file':r['file'],'validationErrors':len(r['validation']),'geometryFailures':len(r['geometryFailures']),'shapes':len(r['shapes'])} for r in results]))
assert all(not r['validation'] and not r['geometryFailures'] for r in results)
