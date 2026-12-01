// One section order for object inspectors. Move existing nodes, preserving
// their IDs, listeners and validation; no second set of property handlers.
const ORDER = [['relation', 'Связь с объектом'], ['geometry', 'Геометрия'], ['material', 'Материал и оформление'], ['advanced', 'Дополнительные параметры']];
const material = /material|finish|color|texture|cladding|railingstyle|appearance/i;
const relation = /host|parent|attached|link|targetlevel|ceilLinked|gridpin|porchDoor|roomAbove|roomRoof|stairLevel/i;
const openGroups = new Map();

function category(node, fallback = 'geometry') {
  if (node.dataset?.inspectorSection) return node.dataset.inspectorSection;
  const controls = [...node.querySelectorAll('input,select,textarea,button')];
  if (node.matches('input,select,textarea,button')) controls.unshift(node);
  const names = controls.map((c) => `${c.id} ${c.name} ${c.dataset.porchField || ''} ${c.dataset.pf || ''}`).join(' ');
  const title = (node.matches('h3,h4') ? node.textContent : node.querySelector(':scope > summary,:scope > h3,:scope > h4')?.textContent || '').trim();
  if (material.test(names) && controls.every((c) => c.type === 'color' || material.test(`${c.id} ${c.name}`))) return 'material';
  if (relation.test(names) && controls.length === 1) return 'relation';
  if (/материал|отделк|оформлен|цвет|покрыти/i.test(title)) return 'material';
  if (/привяз|связ|владел|зависим|крыша помещения/i.test(title)) return 'relation';
  if (/расчёт|расчет|анализ|расстановк|состав|провер|эргоном|мебель/i.test(title)) return 'advanced';
  if (/геометр|размер|положени|форма|высот|ширин|глубин/i.test(title)) return 'geometry';
  if (node.matches('details')) return 'advanced';
  if (controls.some((c) => c.type === 'color') && controls.length === 1) return 'material';
  return fallback;
}

function relationship(project, selection) {
  const level = project.levels?.find((l) => l.id === project.activeLevel);
  if (selection.type === 'opening' || selection.type === 'entrance') {
    const opening = project.openings.find((o) => o.id === selection.id);
    const room = project.rooms.find((r) => r.id === opening?.roomId);
    return selection.type === 'entrance' ? 'Связано с входной дверью · изменения двери перемещают крыльцо'
      : room ? `Стена помещения «${room.name}»` : opening?.host ? 'Связано с ручной стеной' : 'Стена не найдена';
  }
  if (selection.type === 'landscape') {
    const object=project.site?.landscape?.objects?.find(o=>o.id===selection.ids?.[0]);
    return object?.parent ? 'Участок · связано с родительским объектом озеленения' : 'Участок · самостоятельный объект';
  }
  if (selection.type === 'site') return selection.kind==='entry' ? 'Привязано к границе участка' : 'Участок · самостоятельный объект';
  if (selection.type === 'mass') {
    const host=project.masses?.find(m=>m.id===selection.id)?.facadeHost;
    const owner=project.rooms.find(r=>r.id===host?.roomId);
    if(host) return owner ? `Связано со стеной помещения «${owner.name}»` : 'Связано со стеной фасада';
  }
  const room = selection.type === 'room' && project.rooms.find((r) => r.id === selection.id);
  const parent = room?.parentId && project.rooms.find((r) => r.id === room.parentId);
  return `${level?.name || 'Текущий этаж'}${parent ? ` · внутри «${parent.name}»` : ''}`;
}

export function organizeObjectInspector(panel, state) {
  if (!state.workbench || state.propsTab !== 'props' || !state.selection || !panel.children.length
    || panel.querySelector(':scope > .object-inspector')) return;
  const type = state.selection.type;
  const root = document.createElement('div'); root.className = 'object-inspector';
  root.dataset.objectType = type;
  const head = document.createElement('header'); head.className = 'object-inspector-head';
  const groups = new Map();
  for (const [id, title] of ORDER) {
    const section = document.createElement(id === 'advanced' ? 'details' : 'section');
    section.className = 'inspector-section'; section.dataset.section = id;
    const heading = document.createElement(id === 'advanced' ? 'summary' : 'h3');
    heading.textContent = title; section.append(heading); groups.set(id, section);
    if (id === 'advanced') {
      section.open = openGroups.get(type) === true;
      section.addEventListener('toggle', () => openGroups.set(type, section.open));
    }
  }
  const summary = document.createElement('p'); summary.className = 'inspector-relation';
  summary.textContent = relationship(state.project, state.selection); groups.get('relation').append(summary);
  const actions = document.createElement('footer'); actions.className = 'inspector-actions';
  let context = 'geometry', last = 'geometry';
  const move = (node) => {
    if (node.nodeType !== 1) return;
    if (node.matches('h2,.subtitle')) { head.append(node); return; }
    if (node.matches('.prop-actions')) { actions.append(node); return; }
    // These wrappers carry layout only. Split mixed fields without cloning
    // interactive parents or changing relationships within a field/grid.
    if (node.matches('.prop-block:not([id]),.prop-grid:not([id])') && !Object.keys(node.dataset).length
      && [...node.classList].every((name)=>['prop-block','prop-grid','porch-fields'].includes(name))) {
      const children = [...node.children];
      const buckets = new Map();
      let childContext=context;
      for (const child of children) {
        if(child.matches('h3,h4')) childContext=category(child,'advanced');
        const key = category(child, child.matches('p,.hint,.empty-hint') ? last : childContext);
        if (!buckets.has(key)) { const block = node.cloneNode(false); buckets.set(key, block); }
        buckets.get(key).append(child); last = key;
      }
      for (const [key, block] of buckets) groups.get(key).append(block);
      node.remove(); return;
    }
    if (node.matches('h3,h4')) context = category(node, 'advanced');
    const key = category(node, node.matches('p,.hint,.empty-hint') ? last : context); groups.get(key).append(node); last = key;
  };
  [...panel.childNodes].forEach(move);
  root.append(head);
  for (const section of groups.values()) {
    if (section.children.length === 1) {
      const empty = document.createElement('p'); empty.className = 'hint inspector-empty';
      empty.textContent = section.dataset.section === 'material' ? 'Для этого объекта материал не задаётся.' : 'Дополнительных параметров нет.';
      section.append(empty);
    }
    root.append(section);
  }
  if (actions.children.length) root.append(actions);
  panel.replaceChildren(root);
}
