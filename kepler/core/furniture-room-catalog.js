// Room-based browsing is a view of the existing catalogue. Stored furniture
// kinds, dimensions and placement rules stay unchanged.
import { allFurniture, FURNITURE_CATEGORIES, ROOM_TYPES, normalizeCatalogText } from './catalog.js';

const families = [
  ['fireplace','fireplace-built-in','fireplace-corner','fireplace-island'],
  ['sofa','sofa-2','sofa-corner','sofa-u','loveseat','daybed','sofa-bed'],
  ['armchair','armchair-lounge','recliner','pouf','bean-bag'],
  ['bed-double','bed-king','bed-queen','bed-single','bed-bunk'],
  ['wardrobe','wardrobe-sliding','wardrobe-corner','dresser','chest'],
  ['desk','desk-corner','desk-l'],
  ['dining-table','dining-table-6','table-round'],
  ['chair','chair-soft','stool','folding-chair'],
  ['coffee-table','coffee-table-2','side-table'],
  ['fridge','fridge-side'],
  ['bath','bath-corner','jacuzzi'],
  ['toilet','toilet-wall','toilet-smart','bidet','urinal'],
  ['washbasin','washbasin-double','vanity-unit'],
  ['car','car-suv','motorcycle','bicycle'],
  ['garden-set','garden-lounger','bbq','gazebo'],
  ['treadmill','exercise-bike','weight-bench','yoga-mat','ping-pong'],
];
const extra = {
  cabinet: ['office-desk','office-chair','gaming-chair','conference-table','filing-cabinet','safe','printer'],
  'kids-room': ['bed-single','bed-bunk','bean-bag'],
  entrance: ['wardrobe','umbrella-stand'], hall: ['console-table','mirror','umbrella-stand'],
  vestibule: ['coat-rack','shoe-bench','mirror','umbrella-stand'],
  corridor: ['console-table','bench','mirror'],
  sauna: ['bench','shower','towel-rail'], hammam: ['bench','shower','towel-rail'],
  tech: ['boiler','ac-unit','shelf-open','box'],
  balcony: ['garden-set','garden-lounger','plant'], porch: ['bench','plant'],
  'wardrobe-room': ['wardrobe','dresser','mirror','pouf'],
  dining: ['sideboard','display-cabinet'],
  living: ['tv','fireplace','piano','aquarium'],
};
const decorRooms = new Set(['living','bedroom','master-bedroom','guest-bedroom','kids-room','cabinet','library','dining','kitchen-living']);
const kitchenRooms = new Set(['kitchen','kitchen-living']);
export const FURNITURE_ROOMS = ROOM_TYPES.map(({type:id,title,cat}) => ({id,title,category:cat}));

export function furnitureForRoom(id = 'all') {
  const all = allFurniture();
  if (id === 'all') return all;
  const room = ROOM_TYPES.find(r => r.type === id);
  if (!room) return [];
  const kinds = new Set([...(room.furniture || []).map(f => f.kind), ...(extra[id] || [])]);
  for (const family of families) if (family.some(kind => kinds.has(kind))) for (const kind of family) kinds.add(kind);
  if (kitchenRooms.has(id)) for (const f of all) {
    if (f.cat === 'kitchen' || ['fridge','fridge-side','dishwasher','hood','bar-stool','bar-table','chair','chair-soft'].includes(f.kind)) kinds.add(f.kind);
  }
  if (decorRooms.has(id)) for (const kind of ['plant','floor-lamp','chandelier','curtain','rug','rug-round']) kinds.add(kind);
  return all.filter(f => kinds.has(f.kind));
}

const specialGroups = [
  {id:'nightstands',title:'Тумбы',kinds:['nightstand']},
  {id:'wardrobes',title:'Шкафы',kinds:['wardrobe','wardrobe-sliding','wardrobe-corner','wardrobe-rack']},
  {id:'dressers',title:'Комоды',kinds:['dresser','chest']},
  {id:'bathing',title:'Ванны и душ',kinds:['bath','bath-corner','shower','jacuzzi']},
  {id:'basins',title:'Раковины',kinds:['washbasin','washbasin-double','vanity-unit']},
  {id:'toilets',title:'Унитазы и биде',kinds:['toilet','toilet-wall','toilet-smart','bidet','urinal']},
  {id:'bathExtras',title:'Аксессуары',kinds:['towel-rail']},
];
export function furnitureRoomGroups(roomId) {
  const list = furnitureForRoom(roomId);
  const groups = roomId === 'all' ? FURNITURE_CATEGORIES : [
    ...FURNITURE_CATEGORIES.map(g => ({...g,title:g.id==='storage'?'Стеллажи и хранение':g.title})),
    ...specialGroups,
  ];
  const assigned = f => roomId === 'all' ? f.cat : f.kind==='dressing-table' ? 'tables' : specialGroups.find(g => g.kinds.includes(f.kind))?.id || f.cat;
  const result = groups.map(({id,title}) => ({id,title,items:list.filter(f => assigned(f)===id)})).filter(g => g.items.length);
  const priority = roomId?.includes('bedroom') ? ['beds','nightstands','wardrobes','dressers']
    : kitchenRooms.has(roomId) ? ['kitchen','appliance','tables','chairs']
    : roomId==='kids-room' ? ['kids','beds','wardrobes']
    : ['bathroom','guest-wc','shower-room','tub-room'].includes(roomId) ? ['bathing','basins','toilets','bathExtras'] : null;
  if (priority) {
    const first=priority;
    result.sort((a,b)=>(first.includes(a.id)?first.indexOf(a.id):first.length)-(first.includes(b.id)?first.indexOf(b.id):first.length));
  }
  return result;
}

export function searchRoomFurniture(query) {
  const terms = normalizeCatalogText(query).split(/\s+/).filter(Boolean);
  return allFurniture().filter(f => terms.every(term => normalizeCatalogText(`${f.title} ${f.kind} ${f.w}×${f.h} мм`).includes(term)));
}

// Group filters keep the familiar category rail and never duplicate items
// shared by several room types.
export function furnitureForRoomCategory(category = 'all') {
  if (category === 'all') return allFurniture();
  const kinds = new Set(FURNITURE_ROOMS.filter(room => room.category === category)
    .flatMap(room => furnitureForRoom(room.id).map(item => item.kind)));
  return allFurniture().filter(item => kinds.has(item.kind));
}

export function furnitureCategoryGroups(category = 'all') {
  const items = furnitureForRoomCategory(category);
  return FURNITURE_CATEGORIES.map(group => ({...group, items: items.filter(item => item.cat === group.id)}))
    .filter(group => group.items.length);
}
