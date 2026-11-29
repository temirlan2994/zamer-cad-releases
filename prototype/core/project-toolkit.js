const clean = (value, length = 80) => String(value ?? "").trim().slice(0, length);
export function normalizeOrganization(value = {}) {
  return { folder: clean(value?.folder), client: clean(value?.client), floor: clean(value?.floor, 40), favorite: value?.favorite === true };
}
export function normalizePlotSettings(value = {}) {
  return { paper: ["A4", "A3", "A2"].includes(value?.paper) ? value.paper : "A4",
    orientation: ["auto", "portrait", "landscape"].includes(value?.orientation) ? value.orientation : "auto",
    tiled: value?.tiled === true, designer: clean(value?.designer), drawingNumber: clean(value?.drawingNumber, 40) };
}
export const PROJECT_TEMPLATES = [
  { id: "blank", name: "Пустой", detail: "Универсальный чертёж · мм · 1:100", unit: "mm", scale: 100, grid: 100 },
  { id: "furniture", name: "Мебель", detail: "Изделия и детали · мм · 1:10", unit: "mm", scale: 10, grid: 10, layers: ["Корпус", "Фасады", "Фурнитура"] },
  { id: "apartment", name: "Квартира", detail: "План помещений · мм · 1:50", unit: "mm", scale: 50, grid: 100, layers: ["Перегородки", "Проёмы", "Инженерия"] },
  { id: "site", name: "Участок", detail: "Границы и строения · м · 1:500", unit: "m", scale: 500, grid: 1000, layers: ["Границы", "Строения", "Коммуникации"] },
];
export function projectFromTemplate(id) {
  const template = PROJECT_TEMPLATES.find(template => template.id === id) || PROJECT_TEMPLATES[0];
  const customLineLayers = (template.layers || []).map((name, index) => ({ id: `line-layer-${template.id}-${index}`, name, color: ["#a8bac9", "#72bff5", "#e4bd6e"][index] }));
  return { entities: [], templateId: template.id, gridStep: template.grid, annotationLayers: 1,
    annotationScale: ({ 10: .65, 50: .85, 100: 1, 500: 1.55 })[template.scale],
    measurementSettings: { unit: template.unit, precision: template.unit === "m" ? 2 : 0, anglePrecision: 0, areaPrecision: 2, printScale: String(template.scale) },
    customLineLayers, activeLineLayer: customLineLayers[0]?.id || "measure",
    visibleLayers: ["measure", "dimensions", "text", "areas", "elevations", ...customLineLayers.map(layer => layer.id)],
    view: { scale: 0.085 * 100 / template.scale, panX: 92, panY: 84 },
    plotSettings: normalizePlotSettings(), organization: normalizeOrganization() };
}
export function filterOrganizedProjects(projects, { query = "", folder = "", favorites = false } = {}) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return projects.filter(project => {
    const info = normalizeOrganization(project.organization);
    const text = [project.name, project.site, project.visitDate, info.folder, info.client, info.floor].join(" ").toLocaleLowerCase();
    return (!folder || info.folder === folder) && (!favorites || info.favorite) && terms.every(term => text.includes(term));
  });
}
