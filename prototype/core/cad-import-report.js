const entries = (value) =>
  Array.isArray(value)
    ? value
        .filter(
          (item) =>
            /^[A-Z0-9_ -]{1,64}$/.test(item?.type) &&
            Number.isInteger(item.count) &&
            item.count > 0,
        )
        .slice(0, 100)
        .map(({ type, count }) => ({ type, count: Math.min(count, 10000000) }))
    : [];
export function normalizeCadImportReport(value) {
  if (!value || value.version !== 1 || !["dwg", "dxf"].includes(value.format))
    return null;
  return {
    version: 1,
    format: value.format,
    name: String(value.name || "").slice(0, 180),
    editable: entries(value.editable),
    unavailable: entries(value.unavailable),
    layouts: entries(value.layouts),
    partial: entries(value.partial),
    notices: Array.isArray(value.notices)
      ? value.notices.slice(0, 12).map((note) => String(note).slice(0, 300))
      : [],
    limited: value.limited === true,
  };
}
export function createCadImportReport(imported, format, name, source = {}) {
  const stats = imported.report || {};
  const accepted = new Map(Object.entries(stats.accepted || {}));
  for (const [type, count] of Object.entries(stats.attached || {}))
    accepted.set(type, (accepted.get(type) || 0) + count);
  const raw = { ...(stats.model || {}) };
  for (const { type, count } of source.model || [])
    raw[type] = Math.max(raw[type] || 0, count);
  const missing = new Map(Object.entries(stats.skipped || {}));
  for (const [type, count] of Object.entries(raw)) {
    const absent = count - (accepted.get(type) || 0);
    if (absent > 0) missing.set(type, Math.max(missing.get(type) || 0, absent));
  }
  const layout = { ...(stats.layouts || {}) };
  for (const { type, count } of source.layouts || [])
    layout[type] = Math.max(layout[type] || 0, count);
  const list = (value) =>
    Object.entries(value instanceof Map ? Object.fromEntries(value) : value)
      .filter(([, count]) => count > 0)
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return normalizeCadImportReport({
    version: 1,
    format,
    name,
    editable: list(stats.accepted || {}),
    unavailable: list(missing),
    layouts: list(layout),
    partial: list(stats.partial || {}),
    notices: source.notices || [],
    limited: stats.limited,
  });
}
export const cadTypeLabel = (type) =>
  ({
    LINE: "Линии",
    POLYLINE: "Полилинии",
    LWPOLYLINE: "Полилинии",
    CIRCLE: "Круги",
    ARC: "Дуги",
    TEXT: "Текст",
    MTEXT: "Многострочный текст",
    DIMENSION: "Размеры",
    LEADER: "Выноски",
    MULTILEADER: "Мультивыноски",
    INSERT: "Вставки блоков",
    HATCH: "Штриховки",
    SPLINE: "Сплайны",
    ELLIPSE: "Эллипсы",
    POINT: "Точки",
    BLOCK_LIMIT: "Предел деталей блока",
  })[type] || type;
