// One command catalogue for workspace navigation, search and touch layouts.
// Actions are adapters to the existing editor; document data is not UI state.
export const WORKSPACES = Object.freeze([
  { id: 'project', title: 'Проект', icon: 'home', description: 'Задание, варианты и решения' },
  { id: 'house', title: 'Дом', icon: 'plan', description: 'Геометрия, фасад и обстановка' },
  { id: 'site', title: 'Участок', icon: 'site', description: 'Границы, подъезд и ландшафт' },
  { id: 'checks', title: 'Проверки', icon: 'check', description: 'Замечания и аналитика' },
  { id: 'deliverables', title: 'Выдача', icon: 'sheet', description: 'Виды, листы и файлы' },
]);
const records = [];
const add = (id, title, workspace, group, action, target, extra = {}) => records.push(Object.freeze({
  id, title, workspace, group, action, target, aliases: '', views: [], parameters: [], ...extra,
}));
const concept = (id, title, group, target) => add(id, title, 'project', group, 'concept', target);
concept('project.overview', 'Готовность проекта', 'Обзор', 'overview');
add('project.family', 'Семья и сценарии жизни', 'project', 'Задание', 'mission', 'program', { mission: 'residents' });
add('project.program', 'Программа помещений', 'project', 'Задание', 'mission', 'program', { mission: 'rooms' });
concept('project.variants', 'Варианты и сравнение', 'Решения', 'variants');
concept('project.budget', 'Бюджет и расценки', 'Решения', 'budget');
concept('project.construction', 'Конструктивная система и слои стен', 'Решения', 'construction');
concept('project.review', 'Согласование снимка', 'Согласование', 'review');
add('project.history', 'История версий', 'project', 'Хранение', 'button', 'projectsBtn');
add('project.file', 'Скачать файл проекта', 'project', 'Хранение', 'export', 'project', { aliases: 'сохранить резервная копия json' });
add('project.open', 'Открыть файл проекта', 'project', 'Хранение', 'open-file', '');
const tool = (id, title, group, target, extra = {}) => add(id, title, 'house', group, 'button', target, { mode: 'plan', ...extra });
tool('house.wall', 'Наружная стена', 'Стены и помещения', 'wallToolBtn', { wallType: 'exterior', aliases: 'контур дома' });
tool('house.partition', 'Перегородка', 'Стены и помещения', 'wallToolBtn', { wallType: 'partition' });
tool('house.room', 'Помещение по стенам', 'Стены и помещения', 'boundRoomBtn', { aliases: 'комната площадь контур' });
tool('house.door', 'Дверь', 'Проёмы', 'doorToolBtn', { aliases: 'вход петли открывание' });
tool('house.window', 'Окно', 'Проёмы', 'windowToolBtn', { aliases: 'витраж панорамное балконный блок остекление' });
tool('house.slab-opening', 'Проём в перекрытии', 'Проёмы', 'slabOpeningToolBtn', { aliases: 'отверстие второй свет' });
tool('house.stairs', 'Внутренняя лестница', 'Лестницы и уровни', 'stairsToolBtn');
add('house.levels', 'Этажи и отметки', 'house', 'Лестницы и уровни', 'inspect', 'levelSection');
add('house.add-level', 'Добавить этаж', 'house', 'Лестницы и уровни', 'level', 'add');
add('house.envelope', 'Основание, перекрытия и крыша', 'house', 'Оболочка', 'mission', 'envelope', { mission: 'levels' });
tool('house.roof', 'Создать крышу', 'Оболочка', 'roofToolBtn');
add('house.roof-plan', 'План крыши', 'house', 'Оболочка', 'view', 'roofplan');
tool('house.furniture', 'Мебель и оборудование', 'Обстановка', 'furnitureToolBtn', { aliases: 'кухня санузел диван стол декор шкаф' });
add('house.facade', 'Элементы фасада', 'house', 'Фасад', 'facade', 'catalog', { aliases: 'навес рейки отделка карниз балкон' });
tool('house.mass', 'Добавить массу', 'Фасад', 'massToolBtn', { mode: null });
tool('house.mass-void', 'Вычесть объём', 'Фасад', 'massVoidToolBtn', { mode: null, aliases: 'пустота вырез отверстие' });
const site = (id, title, group, target, extra = {}) => add(id, title, 'site', group, 'site', target, extra);
site('site.underlay', 'Подложка и топосъёмка', 'Исходные данные', 'underlay', { aliases: 'импорт pdf jpg png dxf съёмка' });
site('site.calibrate', 'Калибровка масштаба', 'Исходные данные', 'calibrate', { requires: 'underlay' });
site('site.north', 'Направление севера', 'Исходные данные', 'north');
site('site.boundary', 'Граница участка', 'Границы и размещение', 'boundary');
site('site.redline', 'Красная линия', 'Границы и размещение', 'redline');
add('site.building', 'Положение дома', 'site', 'Границы и размещение', 'inspect', '', { mode: 'site', aliases: 'поворот смещение координаты' });
site('site.neighbor', 'Соседний дом', 'Границы и размещение', 'neighbor');
site('site.terrain', 'Высотные отметки и рельеф', 'Рельеф', 'terrain');
site('site.road', 'Дорога', 'Подъезд', 'road');
site('site.entry', 'Ворота и калитки', 'Подъезд', 'entry', { aliases: 'въезд распашные раздвижные открывание' });
add('site.walls', 'Ограждения и изгороди', 'site', 'Ограждения', 'landscape', 'site', { aliases: 'забор ограда' });
add('site.stairs', 'Наружная лестница', 'site', 'Лестницы и покрытия', 'quick', 'stairs', { aliases: 'ступень площадка марш' });
add('site.edit-step', 'Размер и толщина ступени', 'site', 'Лестницы и покрытия', 'stair-part', '', { requires: 'stair', aliases: 'верхняя нижняя грань ступени лестницы' });
add('site.porch', 'Крыльцо у входной двери', 'site', 'Лестницы и покрытия', 'porch', '', { aliases: 'связанная лестница вход' });
add('site.path', 'Дорожка', 'site', 'Лестницы и покрытия', 'quick', 'terrain');
add('site.floating', 'Плиты над водой', 'site', 'Лестницы и покрытия', 'quick', 'floating');
add('site.route', 'Маршрут по участку', 'site', 'Лестницы и покрытия', 'quick', 'route');
add('site.covers', 'Площадки и настилы', 'site', 'Лестницы и покрытия', 'landscape', 'site', { aliases: 'терраса плитка газон парковка' });
add('site.plants', 'Деревья и растения', 'site', 'Озеленение', 'landscape', 'green', { aliases: 'кусты цветы газон клумба' });
add('site.water', 'Водоёмы и бассейны', 'site', 'Вода', 'landscape', 'site', { search: 'пруд' });
add('site.section', 'Разрез участка', 'site', 'Аннотации', 'landscape-tool', 'section');
add('site.callout', 'Выноска объекта', 'site', 'Аннотации', 'landscape-tool', 'callout', { requires: 'landscape', aliases: 'подпись' });
add('site.array', 'Массив по линии, кругу или сетке', 'site', 'Редактирование', 'landscape-tool', 'array', { requires: 'landscape', aliases: 'повторение копии' });
add('checks.issues', 'Журнал замечаний', 'checks', 'Общий результат', 'issues', '', { aliases: 'ошибки проблемы проверить геометрию' });
add('checks.review', 'Полнота проверки проекта', 'checks', 'Общий результат', 'mission', 'review', { mission: 'problems' });
add('checks.program', 'Задание и фактическая планировка', 'checks', 'Планировка', 'analysis', 'layout');
add('checks.ergonomics', 'Эргономика и зоны', 'checks', 'Планировка', 'analysis', 'ergonomics');
add('checks.flows', 'Сценарии и связи помещений', 'checks', 'Планировка', 'mission', 'flows', { mission: 'zones' });
add('checks.circulation', 'Движение и проходы', 'checks', 'Планировка', 'analysis', 'circulation');
add('checks.light', 'Дневной свет и солнце', 'checks', 'Свет', 'analysis', 'light', { aliases: 'инсоляция освещённость' });
add('checks.climate', 'Солнце комнаты и исходные данные', 'checks', 'Свет', 'mission', 'climate', { mission: 'room' });
add('checks.engineering', 'Инженерные подключения и зоны', 'checks', 'Инженерия', 'analysis', 'engineering', { aliases: 'вода вентиляция канализация' });
add('checks.structure', 'Геометрия и конструктивные ограничения', 'checks', 'Конструкции', 'mission', 'envelope', { mission: 'warnings' });
add('checks.rules', 'Профиль правил и пороги', 'checks', 'Профиль', 'concept', 'rules');
add('deliverables.views', 'Сохранённые виды', 'deliverables', 'Документы', 'props', 'views');
add('deliverables.sheets', 'Листы и альбом', 'deliverables', 'Документы', 'props', 'sheets');
add('deliverables.schedule', 'Площади и ведомость помещений', 'deliverables', 'Ведомости', 'props', 'tep');
add('deliverables.landscape', 'Ведомость ландшафта', 'deliverables', 'Ведомости', 'export', 'landscape-csv');
add('deliverables.export', 'Экспорт и состав комплекта', 'deliverables', 'Файлы', 'export-panel', '', { aliases: 'fbx ifc dxf pdf png csv revit zip' });
add('deliverables.handoff', 'Передача и проверка комплекта', 'deliverables', 'Файлы', 'concept', 'handoff');
for (const [id, title] of [['sheet-pdf', 'Альбом PDF'], ['sheet-png', 'Текущий лист PNG'], ['dxf', 'Планы DXF'], ['dxf-site', 'Генплан DXF'], ['ifc', 'Модель IFC4'], ['fbx', '3D-модель FBX'], ['json', 'Модель для Revit JSON'], ['dxf-revit', 'Слои для Revit DXF'], ['schedule-csv', 'Помещения CSV'], ['zip', 'Комплект ZIP']]) {
  add(`export.${id}`, title, 'deliverables', 'Файлы', 'export', id);
}
add('annotations.grid', 'Координационная ось', 'house', 'Аннотации', 'button', 'gridToolBtn', { mode: 'plan' });
add('annotations.section', 'Линия разреза дома', 'house', 'Аннотации', 'button', 'sectionToolBtn', { mode: 'plan' });
add('annotations.dimensions', 'Наружные размеры', 'house', 'Аннотации', 'button', 'dimModeBtn', { mode: 'plan' });
add('common.select', 'Выбрать объект', 'common', 'Редактирование', 'button', 'selectToolBtn', { aliases: 'отмена инструмента' });
add('common.properties', 'Свойства выбранного объекта', 'common', 'Редактирование', 'props', 'props');
for (const [id, title, target, types] of [
  ['duplicate', 'Копировать рядом', 'duplicate', []],
  ['rotate', 'Повернуть выбранный объект', 'rotate', []],
  ['mirror', 'Отразить выбранный объект', 'mirror', []],
  ['delete', 'Удалить выбранный объект', 'delete', []],
  ['atrium', 'Второй свет в помещении', 'atrium', ['room']],
  ['split-room', 'Разделить помещение стеной', 'split-room', ['wall']],
  ['split-wall', 'Разделить стену', 'split-wall', ['wall']],
  ['hide-wall', 'Скрыть / показать стену', 'hide-wall', ['wall']],
  ['grid-pin', 'Привязать стену к оси', 'grid-pin', ['wall']],
  ['grid-unpin', 'Отвязать стену от оси', 'grid-unpin', ['wall']],
]) add(`selection.${id}`, title, 'common', 'Выбранный объект', 'selection', target, { requires: 'selection', types });
add('common.fit', 'Вписать модель', 'common', 'Вид', 'fit', '', { aliases: 'найти дом вернуть сцену' });
add('common.walk', 'Прогулка от первого лица', 'common', 'Вид', 'walk', '', { aliases: 'человек wasd чувствительность мыши' });
add('common.theme', 'Светлая / тёмная тема', 'common', 'Настройки', 'button', 'themeBtn');
for (const [id, title] of [['editing', 'Редактирование'], ['presentation', 'Презентация'], ['drawing', 'Чертёж']]) add(`view-preset.${id}`, `Вид: ${title}`, 'common', 'Представление', 'display-preset', id);
add('common.help', 'Управление и горячие клавиши', 'common', 'Настройки', 'button', 'helpBtn');
export const COMMANDS = Object.freeze(records);
export const commandById = (id) => COMMANDS.find((command) => command.id === id);
const searchText = (value) => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').split(/\s+/).map((word) => word.length < 5 ? word : word.replace(/(иями|ями|ами|ого|ему|ыми|ими|ая|яя|ое|ее|ые|ие|ой|ый|ий|ую|юю|ом|ем|ам|ям|ах|ях|ов|ев|и|ы|а|я|у|ю|е|о)$/u, '')).join(' ');
export function searchCommands(query = '', workspace = null) {
  const terms = searchText(query.trim()).split(/\s+/).filter(Boolean);
  return COMMANDS.filter((command) => (!workspace || command.workspace === workspace || command.workspace === 'common')
    && terms.every((term) => searchText(`${command.title} ${command.aliases} ${command.group} ${WORKSPACES.find((w) => w.id === command.workspace)?.title || ''}`).includes(term)));
}
export function commandUnavailable(command, { project, selection, editLocked } = {}) {
  if (!project) return 'Сначала откройте проект';
  if (command.requires === 'selection' && !selection) return 'Сначала выберите объект';
  if (command.types?.length && !command.types.includes(selection?.type)) return `Выберите объект: ${command.types.map((type) => ({ room: 'помещение', wall: 'стена' })[type] || type).join(', ')}`;
  if (command.requires === 'underlay' && !project.site?.underlay) return 'Сначала импортируйте подложку';
  if (command.requires === 'stair' && !(selection?.type === 'entrance' || (selection?.type === 'landscape' && selection.ids?.length === 1 && project.site?.landscape?.objects?.some((o) => o.id === selection.ids[0] && o.kind === 'stairs-out')))) return 'Выберите наружную лестницу или крыльцо';
  if (command.requires === 'landscape' && !(selection?.type === 'landscape' && selection.ids?.length)) return 'Выберите объект ландшафта';
  if (editLocked && (['site', 'quick', 'landscape-tool', 'level', 'porch', 'stair-part', 'selection'].includes(command.action) || (command.workspace === 'house' && command.action === 'button'))) return 'Проект открыт только для чтения';
  return null;
}
export function initialWorkbenchState(saved = {}) {
  return { workspace: WORKSPACES.some((w) => w.id === saved.workspace) ? saved.workspace : 'house',
    leftOpen: saved.leftOpen !== false, inspectorOpen: saved.inspectorOpen !== false, command: null, query: '',
    catalog: false, ...Object.fromEntries(Object.entries(saved).filter(([key]) => ['leftOpen', 'inspectorOpen'].includes(key))) };
}
