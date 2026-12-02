import { rotateStoredEntity } from "./entity-transform.js";
import { isLinePoint } from "./line-edits.js";

export const MAX_ARRAY_OBJECTS = 1000;
export function arrayPlacements(options, sourceCount = 1) {
  const result = [];
  if (!Number.isInteger(sourceCount) || sourceCount < 1) throw new Error("Выберите объекты для тиражирования");
  if (options.mode === "grid") {
    const { rows, columns, stepX, stepY } = options;
    if (![rows, columns].every(n => Number.isInteger(n) && n >= 1 && n <= 100) || rows * columns < 2 ||
        ![stepX, stepY].every(Number.isFinite) || (columns > 1 && stepX === 0) || (rows > 1 && stepY === 0))
      throw new Error("Задайте ряды, столбцы и ненулевой шаг");
    if ((rows * columns - 1) * sourceCount > MAX_ARRAY_OBJECTS) throw new Error("Не более 1000 новых объектов за один тираж");
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++)
      if (row || column) result.push({ dx: column * stepX, dy: row * stepY, angle: 0 });
  } else if (options.mode === "radial") {
    const { count, sweep, center } = options;
    if (!Number.isInteger(count) || count < 2 || count > 100 || !Number.isFinite(sweep) || sweep === 0 || Math.abs(sweep) > 360 || !isLinePoint(center))
      throw new Error("Задайте центр, количество и угол от −360° до 360°");
    if ((count - 1) * sourceCount > MAX_ARRAY_OBJECTS) throw new Error("Не более 1000 новых объектов за один тираж");
    const step = sweep / (Math.abs(sweep) === 360 ? count : count - 1);
    for (let index = 1; index < count; index++) result.push({ center, angle: index * step * Math.PI / 180, rotate: options.rotate !== false });
  } else throw new Error("Неизвестный вид тиража");
  return result;
}

export function arrayEntity(entity, placement, translate, centerOf) {
  if (!placement.center) return translate(entity, placement.dx, placement.dy);
  if (placement.rotate) return rotateStoredEntity(entity, placement.center, placement.angle);
  const center = centerOf(entity);
  if (!isLinePoint(center)) return null;
  const dx = center.x - placement.center.x, dy = center.y - placement.center.y;
  const cos = Math.cos(placement.angle), sin = Math.sin(placement.angle);
  return translate(entity, dx * cos - dy * sin - dx, dx * sin + dy * cos - dy);
}

export function remapArrayReferences(entity, ids, groups) {
  const copy = { ...entity, id: ids.get(entity.id) };
  if (copy.groupId) copy.groupId = groups.get(copy.groupId);
  for (const [key, lost] of [["refStart", "lostRefStart"], ["refEnd", "lostRefEnd"]]) {
    if (copy[key] && ids.has(copy[key].entityId)) copy[key] = { ...copy[key], entityId: ids.get(copy[key].entityId) };
    else delete copy[key];
    delete copy[lost];
  }
  if (copy.type === "hatch" && copy.associative) {
    const complete = copy.boundaryIds.length > 0 && copy.boundaryIds.every(id => ids.has(id));
    copy.boundaryIds = complete ? copy.boundaryIds.map(id => ids.get(id)) : [];
    copy.associative = complete;
  }
  return copy;
}
