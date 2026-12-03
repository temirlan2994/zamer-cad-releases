import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allFurniture,ROOM_TYPES,ROOM_CATEGORIES} from '../core/catalog.js';
import {FURNITURE_ROOMS,furnitureForRoom,furnitureRoomGroups,searchRoomFurniture,furnitureForRoomCategory,furnitureCategoryGroups} from '../core/furniture-room-catalog.js';

test('room group filters deduplicate shared items and retain original furniture categories',()=>{
  assert.deepEqual(furnitureForRoomCategory('all'),allFurniture());
  for(const group of ROOM_CATEGORIES){
    const items=furnitureForRoomCategory(group.id);
    const kinds=items.map(item=>item.kind);
    assert.ok(items.length>0,group.id);
    assert.equal(new Set(kinds).size,kinds.length,group.id);
    assert.deepEqual(furnitureCategoryGroups(group.id).flatMap(category=>category.items.map(item=>item.kind)).sort(),kinds.sort());
  }
  const wet=furnitureForRoomCategory('wet').map(item=>item.kind);
  assert.ok(wet.includes('toilet') && wet.includes('washbasin'));
  assert.ok(!wet.includes('sofa'));
  const living=furnitureForRoomCategory('living').map(item=>item.kind);
  assert.ok(living.includes('bed-double') && living.includes('nightstand') && living.includes('sofa'));
  assert.ok(!living.includes('toilet'));
});

test('room browsing preserves every room and every existing furniture kind in the full catalogue',()=>{
  assert.deepEqual(FURNITURE_ROOMS.map(r=>r.id),ROOM_TYPES.map(r=>r.type));
  const all=allFurniture().map(f=>f.kind).sort();
  const grouped=furnitureRoomGroups('all').flatMap(g=>g.items.map(f=>f.kind)).sort();
  assert.deepEqual(grouped,all);
  for(const room of FURNITURE_ROOMS){
    const items=furnitureForRoom(room.id).map(f=>f.kind).sort();
    assert.deepEqual(furnitureRoomGroups(room.id).flatMap(g=>g.items.map(f=>f.kind)).sort(),items,room.id);
    for(const seed of ROOM_TYPES.find(r=>r.type===room.id).furniture || [])assert.ok(items.includes(seed.kind),`${room.id}: ${seed.kind}`);
  }
});
test('bedrooms offer beds, bedside cabinets and wardrobes without kitchen or sanitary fixtures',()=>{
  const groups=furnitureRoomGroups('bedroom');
  assert.deepEqual(groups.slice(0,3).map(g=>g.id),['beds','nightstands','wardrobes']);
  const kinds=furnitureForRoom('bedroom').map(f=>f.kind);
  for(const id of ['bed-double','bed-king','nightstand','wardrobe','wardrobe-sliding'])assert.ok(kinds.includes(id));
  for(const id of ['fridge','toilet','stove','car'])assert.ok(!kinds.includes(id));
});
test('each room has relevant fixtures and variants, with specialised groups in bathrooms',()=>{
  for(const [room,kinds] of Object.entries({kitchen:['kitchen-row','kitchen-corner','kitchen-island','fridge','dishwasher','chair'],bathroom:['toilet','washbasin','bath','shower'],cabinet:['desk','office-chair','bookcase'], 'kids-room':['kids-bed','kids-desk','toy-box'],laundry:['washer','dryer','sink']})){
    const actual=furnitureForRoom(room).map(f=>f.kind);for(const id of kinds)assert.ok(actual.includes(id),`${room}: ${id}`);
  }
  assert.ok(furnitureRoomGroups('bathroom').some(g=>g.id==='basins'));
  assert.deepEqual(furnitureForRoom('unknown'),[]);
});
test('global search still finds furniture by name and millimetre dimensions',()=>{
  assert.ok(searchRoomFurniture('диван 3400 х 2400').some(f=>f.kind==='sofa-corner'));
  assert.ok(searchRoomFurniture('холодильник').some(f=>f.kind==='fridge'));
  assert.deepEqual(searchRoomFurniture('нет-такого-предмета'),[]);
});

test('four fireplaces belong to living decor and are searchable without entering bathroom filters',()=>{
  const kinds=['fireplace','fireplace-built-in','fireplace-corner','fireplace-island'];
  const fireplaces=items=>items.filter(item=>item.subcat==='fireplaces').map(item=>item.kind);
  assert.deepEqual(fireplaces(furnitureForRoomCategory('living')),kinds);
  assert.deepEqual(fireplaces(furnitureCategoryGroups('living').find(group=>group.id==='decor').items),kinds);
  assert.deepEqual(fireplaces(searchRoomFurniture('камин')),kinds);
  assert.deepEqual(fireplaces(furnitureForRoomCategory('wet')),[]);
});
