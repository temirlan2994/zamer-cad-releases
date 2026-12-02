import { toolDialog, toolButton, toolField, toolError } from "./tool-dialog.js";
import { bindUnderlayUi } from "./underlay-ui.js";
import { bindBlockEditor } from "./block-editor-ui.js";
import { areaSchedule, areaScheduleCsv, areaSchedulePdf } from "./area-schedule.js";
import { arrayEntity, arrayPlacements, remapArrayReferences } from "./copy-array.js";
import { validStoredEntity } from "./project-format.js";
import { parseLineDecimal } from "./line-input.js";

export function bindDraftingTools(api) {
  const { state, shell } = api;
  const underlays = bindUnderlayUi(api), blockEditor = bindBlockEditor(api);
  const report = toolDialog(shell, "areaScheduleDialog", "Ведомость площадей");
  const visibleOnly = toolField(report.body, "visibleOnly", "Только видимые слои", "", "checkbox");
  const totals = document.createElement("p"); totals.className = "tool-totals"; report.body.append(totals);
  const table = document.createElement("div"); table.className = "area-schedule-table"; report.body.append(table);
  const reportActions = document.createElement("div"); reportActions.className = "tool-button-row"; report.body.append(reportActions);
  const reportError = toolError(report.body);
  let schedule = null, signature = "";
  const fixed = value => new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  function renderReport() {
    schedule = areaSchedule(state.entities.filter(entity => !visibleOnly.checked || api.visible(entity.layer)));
    signature = JSON.stringify(schedule);
    const n = schedule.rows.length, ending = n % 100 >= 11 && n % 100 <= 14 ? "помещений" : n % 10 === 1 ? "помещение" : n % 10 >= 2 && n % 10 <= 4 ? "помещения" : "помещений";
    totals.textContent = `${n} ${ending} · ${fixed(schedule.area)} м² · периметр ${fixed(schedule.perimeter)} м`;
    const header = document.createElement("div"); header.className = "area-schedule-row area-schedule-heading";
    for (const label of ["Помещение", "м²", "м"]) { const cell = document.createElement("span"); cell.textContent = label; header.append(cell); }
    table.replaceChildren(header, ...schedule.rows.map(row => {
      const button = document.createElement("button"); button.type = "button"; button.className = "area-schedule-row"; button.dataset.areaId = row.id;
      for (const value of [`${row.number}. ${row.label}`, fixed(row.area), fixed(row.perimeter)]) { const cell = document.createElement("span"); cell.textContent = value; button.append(cell); }
      button.title = "Показать на плане";
      button.onclick = () => { report.element.close(); api.select(); api.find(row.id); }; return button;
    }));
    if (!schedule.rows.length) { const hint = document.createElement("p"); hint.textContent = "Добавьте площади через «Аннотация → Площадь». Ведомость обновляется после изменения контуров."; table.append(hint); }
  }
  visibleOnly.onchange = renderReport;
  for (const format of ["PDF", "CSV"]) {
    const button = toolButton(format, async () => {
      renderReport(); const value = schedule, project = api.projectId(), name = api.projectName();
      button.disabled = true; reportError("");
      try {
        const data = format === "PDF" ? await areaSchedulePdf(value, name) : areaScheduleCsv(value);
        if (project !== api.projectId()) return;
        await api.download(`Ведомость-площадей.${format.toLowerCase()}`, data, format === "PDF" ? "application/pdf" : "text/csv");
      } catch (e) { reportError(e.message); } finally { button.disabled = false; }
    });
    button.dataset.scheduleExport = format.toLowerCase(); reportActions.append(button);
  }
  const array = toolDialog(shell, "arrayDialog", "Тиражирование"), arrayForm = document.createElement("form"); arrayForm.className = "tool-form"; array.body.append(arrayForm);
  const arrayPreview = document.createElement("canvas"); arrayPreview.width = 520; arrayPreview.height = 180; arrayPreview.className = "tool-preview"; arrayForm.append(arrayPreview);
  const modes = document.createElement("div"); modes.className = "tool-button-row"; arrayForm.append(modes);
  let mode = "grid", sourceIds = [], project = null, copies = [], queued = false, arrayUnit = null;
  for (const [value, label] of [["grid", "Ряды и столбцы"], ["radial", "По окружности"]]) {
    const button = toolButton(label, () => { mode = value; refreshArray(); }); button.dataset.arrayMode = value; modes.append(button);
  }
  const grid = document.createElement("div"), radial = document.createElement("div"); grid.className = radial.className = "tool-field-grid"; arrayForm.append(grid, radial);
  const rows = toolField(grid, "rows", "Рядов, включая исходный", 2, "number"); rows.min = 1; rows.max = 100;
  const columns = toolField(grid, "columns", "Столбцов, включая исходный", 3, "number"); columns.min = 1; columns.max = 100;
  const stepX = toolField(grid, "stepX", "Шаг X, мм", 1000), stepY = toolField(grid, "stepY", "Шаг Y, мм", 1000);
  const count = toolField(radial, "count", "Всего экземпляров", 6, "number"); count.min = 2; count.max = 100;
  const sweep = toolField(radial, "sweep", "Угол заполнения, °", 360);
  const centerX = toolField(radial, "centerX", "Центр X, мм", 0), centerY = toolField(radial, "centerY", "Центр Y, мм", 0);
  const rotate = toolField(radial, "rotate", "Поворачивать объекты", "", "checkbox"); rotate.checked = true;
  for (const input of [stepX, stepY, sweep, centerX, centerY]) input.inputMode = "decimal";
  const pickCenter = toolButton("Указать центр на плане", () => {
    array.element.close(); api.select(); const currentProject = project;
    api.pick("Центр кругового тиража", point => {
      if (currentProject !== api.projectId()) return;
      if (!point) { array.show(); return; }
      centerX.value = api.toLength(point.x); centerY.value = api.toLength(-point.y); refreshArray(); array.show();
    });
  }); pickCenter.id = "arrayPickCenter"; arrayForm.append(pickCenter);
  const arrayInfo = document.createElement("p"); arrayForm.append(arrayInfo);
  const arrayError = toolError(arrayForm), apply = document.createElement("button"); apply.type = "submit"; apply.className = "survey-primary"; apply.textContent = "Создать тираж"; arrayForm.append(apply);
  function buildCopies() {
    const sources = sourceIds.map(id => state.entities.find(entity => entity.id === id));
    if (sources.some(entity => !entity || api.locked(entity))) throw new Error("Выбранные объекты недоступны или заблокированы");
    const bounds = api.bounds(sources), reference = bounds ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 } : null;
    const options = { mode, rows: Number(rows.value), columns: Number(columns.value), stepX: api.fromLength(parseLineDecimal(stepX.value)), stepY: api.fromLength(parseLineDecimal(stepY.value)),
      count: Number(count.value), sweep: parseLineDecimal(sweep.value), center: { x: api.fromLength(parseLineDecimal(centerX.value)), y: -api.fromLength(parseLineDecimal(centerY.value)) }, rotate: rotate.checked };
    const placements = arrayPlacements(options, sources.length), result = [];
    for (const placement of placements) {
      const ids = new Map(sources.map(entity => [entity.id, api.id(entity.type)])), groups = new Map();
      for (const entity of sources) if (entity.groupId && !groups.has(entity.groupId)) groups.set(entity.groupId, api.id("group"));
      for (const entity of sources) {
        const transformed = arrayEntity(entity, placement, (item, dx, dy) => api.translate(item, dx, dy, sources), () => reference);
        if (!transformed) throw new Error("Не удалось построить тираж выбранных объектов");
        const copy = remapArrayReferences(transformed, ids, groups);
        if (!validStoredEntity(copy)) throw new Error("Координаты тиража вне допустимого диапазона");
        result.push(copy);
      }
    }
    if (!api.validEntities([...state.entities, ...result])) throw new Error("Не более 8 подложек и 16 МБ изображений на плане");
    return { sources, copies: result };
  }
  function refreshArray() {
    grid.hidden = mode !== "grid"; radial.hidden = mode !== "radial"; pickCenter.hidden = mode !== "radial";
    for (const button of modes.children) button.setAttribute("aria-pressed", String(button.dataset.arrayMode === mode));
    arrayError(""); copies = []; apply.disabled = true;
    try {
      const result = buildCopies(); copies = result.copies;
      api.preview(arrayPreview, [...result.sources, ...copies]);
      arrayInfo.textContent = `Новых объектов: ${copies.length}. Исходные остаются на месте.`; apply.disabled = false;
    } catch (e) { arrayError(e.message); api.preview(arrayPreview, []); arrayInfo.textContent = ""; }
  }
  arrayForm.oninput = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; refreshArray(); }); } };
  arrayForm.onsubmit = event => {
    event.preventDefault(); if (project !== api.projectId()) return;
    try {
      const result = buildCopies();
      if (api.change({ entities: [...state.entities, ...result.copies] }, "array") === false) return; array.element.close(); api.selectIds(result.copies.map(entity => entity.id));
      api.status(`Тираж создан: ${result.copies.length} новых объектов`);
    } catch (e) { arrayError(e.message); }
  };
  function openArray(value, ids) {
    mode = value; sourceIds = [...ids]; project = api.projectId(); const center = api.center(); centerX.value = api.toLength(center.x).toFixed(2); centerY.value = api.toLength(-center.y).toFixed(2);
    if (arrayUnit !== api.unit()) { stepX.value = stepY.value = api.toLength(1000); arrayUnit = api.unit(); }
    for (const [input, caption] of [[stepX, "Шаг столбцов"], [stepY, "Шаг рядов"], [centerX, "Центр X"], [centerY, "Центр Y"]]) input.closest("label").querySelector("span").textContent = `${caption}, ${arrayUnit}`;
    refreshArray(); array.show();
  }
  function addAnnotation(label, icon, callback, id) {
    const button = document.createElement("button"); button.type = "button"; button.id = id;
    button.innerHTML = `<span aria-hidden="true">${api.icon(icon)}</span><small></small>`; button.querySelector("small").textContent = label;
    button.onclick = () => { if (blockEditor.active) { api.status("Сначала завершите редактирование блока"); return; } api.closeMenus(); callback(); }; document.getElementById("annotationToolMenu").append(button);
  }
  addAnnotation("Подложка", "underlay", () => underlays.open(), "underlayToolButton");
  addAnnotation("Ведомость", "area", () => { renderReport(); reportError(""); report.show(); }, "areaScheduleButton");
  return { underlays, blockEditor, openArray,
    sync() {
      if (report.element.open && JSON.stringify(areaSchedule(state.entities.filter(entity => !visibleOnly.checked || api.visible(entity.layer)))) !== signature) renderReport();
    },
    reset() { blockEditor.reset(); underlays.reset(); for (const item of [report, array]) if (item.element.open) item.element.close(); },
  };
}
