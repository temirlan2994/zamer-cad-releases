const names = {
  hatch: "Штриховка",
  line: "Линия",
  polyline: "Полилиния",
  arc: "Дуга",
  circle: "Круг",
  rectangle: "Прямоугольник",
  text: "Текст",
  block: "Блок",
  area: "Площадь",
  elevation: "Отметка",
  wall: "Стена",
};
const operations = {
  move: "Перемещение",
  rotate: "Поворот",
  scale: "Масштабирование",
  mirror: "Отражение",
  copy: "Копирование",
  array: "Тиражирование",
  trim: "Обрезка",
  extend: "Удлинение",
  offset: "Отступ",
  fillet: "Скругление",
  chamfer: "Фаска",
  "underlay-add": "Добавление подложки",
  "underlay-delete": "Удаление подложки",
  "underlay-style": "Настройки подложки",
  "underlay-move": "Перемещение подложки",
  "underlay-calibrate": "Масштаб подложки",
  "block-update": "Изменение блока",
  break: "Разрыв",
  group: "Группировка",
  ungroup: "Разгруппировка",
  "make-block": "Создание блока",
  explode: "Разбор блока",
  "dimension-style": "Стиль размеров",
};
export function historyActionLabel(action) {
  if (action.reason && operations[action.reason])
    return operations[action.reason];
  const entity = action.entity;
  const noun =
    entity?.dimensionKind === "leader"
      ? "Выноска"
      : entity?.dimensionKind || entity?.layer === "dimensions"
        ? "Размер"
        : names[entity?.type] || "Объект";
  switch (action.type) {
    case "add":
      return `Добавление · ${noun.toLowerCase()}`;
    case "delete":
      return `Удаление · ${noun.toLowerCase()}`;
    case "delete-many":
      return `Удаление объектов · ${action.items.length}`;
    case "move":
      return action.before?.rotation !== action.after?.rotation
        ? "Поворот объекта"
        : "Изменение объекта";
    case "move-selection":
      return `Перемещение объектов · ${action.edits.length}`;
    case "line-edit":
      return "Правка геометрии";
    case "entity-batch":
      return `Изменение объектов · ${action.edits.length}`;
    case "annotation-batch":
      return `Изменение аннотаций · ${action.edits.length}`;
    case "layer-style":
      return "Оформление слоя";
    case "layer-assign":
      return "Перенос на слой";
    case "layer-remove":
      return "Удаление слоя";
    case "block-library":
      return "Библиотека блоков";
    case "dimension-style":
      return "Общий стиль размеров";
    default:
      return "Изменение чертежа";
  }
}
export function historyTimeline(undo, redo) {
  return [
    { depth: 0, label: "Начало сеанса" },
    ...[...undo, ...[...redo].reverse()].map((action, index) => ({
      depth: index + 1,
      label: historyActionLabel(action),
    })),
  ];
}
