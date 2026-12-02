export const PDF_PAPERS = {
  A5: [148, 210],
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189],
};
export const PDF_STAMP_FIELDS = [
  ["stampProject", "Объект", 120],
  ["stampTitle", "Наименование чертежа", 120],
  ["stampCompany", "Организация", 100],
  ["stampClient", "Заказчик", 100],
  ["stampFloor", "Этаж / участок", 60],
  ["drawingNumber", "Номер чертежа", 40],
  ["designer", "Выполнил", 80],
  ["stampChecker", "Проверил", 80],
  ["stampDate", "Дата", 40],
];
const clean = (value, length) =>
  String(value ?? "")
    .replace(/[\p{Cc}]/gu, " ")
    .trim()
    .slice(0, length);
export function normalizePlotWindow(value) {
  if (
    !value ||
    ![value.minX, value.minY, value.maxX, value.maxY].every(Number.isFinite) ||
    Object.values(value).some(
      (n) => typeof n === "number" && Math.abs(n) > 1e12,
    )
  )
    return null;
  const result = {
    minX: Math.min(value.minX, value.maxX),
    minY: Math.min(value.minY, value.maxY),
    maxX: Math.max(value.minX, value.maxX),
    maxY: Math.max(value.minY, value.maxY),
  };
  return result.maxX - result.minX > 1e-6 && result.maxY - result.minY > 1e-6
    ? result
    : null;
}
export function normalizePdfSettings(value = {}) {
  const scale = String(value?.scale ?? "fit");
  return {
    paper: Object.hasOwn(PDF_PAPERS, value?.paper) ? value.paper : "A4",
    orientation: ["auto", "portrait", "landscape"].includes(value?.orientation)
      ? value.orientation
      : "auto",
    scale:
      scale === "fit" || (Number(scale) > 0 && Number(scale) <= 100000)
        ? scale
        : "fit",
    tiled: value?.tiled === true,
    frame: value?.frame === true || value?.stamp === true,
    stamp: value?.stamp === true,
    table: value?.table === true,
    area: value?.area === "window" ? "window" : "all",
    window: normalizePlotWindow(value?.window),
    ...Object.fromEntries(
      PDF_STAMP_FIELDS.map(([key, , length]) => [
        key,
        clean(value?.[key], length),
      ]),
    ),
  };
}
export function normalizePdfTemplates(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value.slice(0, 40).flatMap((item) => {
    const id = typeof item?.id === "string" ? item.id.slice(0, 80) : "",
      name = clean(item?.name, 60);
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    const { area, window, ...settings } = normalizePdfSettings(item.settings);
    return [{ id, name, settings }];
  });
}
export function pdfTemplateSettings(settings) {
  const { area, window, ...template } = normalizePdfSettings(settings);
  return template;
}
