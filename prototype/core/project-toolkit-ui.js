import { checkDrawing, normalizeCheckTolerance } from "./drawing-check.js";
import { PROJECT_TEMPLATES, projectFromTemplate, normalizeOrganization, normalizePlotSettings } from "./project-toolkit.js";

function sheet(root, title, body) {
  const dialog = document.createElement("dialog");
  dialog.className = "survey-sheet project-settings toolkit-sheet";
  const heading = `toolkit-heading-${root.querySelectorAll('.toolkit-sheet').length}`;
  dialog.setAttribute("aria-labelledby", heading);
  dialog.innerHTML = `<header class="sheet-head"><h2 id="${heading}"></h2><button type="button" class="icon-button" aria-label="Закрыть">×</button></header><div class="survey-content">${body}</div>`;
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("header button").onclick = () => dialog.close();
  root.append(dialog);
  return dialog;
}
function choiceButtons(root, name, choices, changed) {
  const group = document.createElement("div");
  group.className = "toolkit-choices";
  group.setAttribute("role", "group"); group.setAttribute("aria-label", name);
  for (const [value, label] of choices) {
    const button = document.createElement("button"); button.type = "button"; button.dataset.value = value; button.textContent = label;
    button.onclick = () => { group.querySelectorAll("button").forEach(item => item.setAttribute("aria-pressed", String(item === button))); changed(value); };
    group.append(button);
  }
  root.append(group);
  return value => group.querySelectorAll("button").forEach(item => item.setAttribute("aria-pressed", String(item.dataset.value === value)));
}
export function bindProjectToolkit(api) {
  const { state, shell, persistence } = api;
  const check = sheet(shell, "Проверить чертёж", `<p class="toolkit-help">Поиск дублей, небольших разрывов и потерянных опор размеров. Открытые полилинии показаны как подсказки. Объекты не изменяются.</p>
    <form class="toolkit-check-controls"><label>Разрыв до, мм<input id="drawingCheckTolerance" type="number" min="0.01" max="1000" step="any" value="2" required></label><button type="submit" class="survey-primary">Проверить</button></form>
    <p id="drawingCheckSummary" role="status"></p><div id="drawingCheckResults" class="toolkit-results"></div>`);
  check.id = "drawingCheckDialog";
  const tolerance = check.querySelector("input");
  const names = { duplicate: "Совпадающие объекты", gap: "Небольшой разрыв", "zero-length": "Нулевая длина", "lost-anchor": "Потеряна опора размера", "open-polyline": "Открытая полилиния" };
  const runCheck = () => {
    if (!check.querySelector("form").reportValidity()) return;
    const value = normalizeCheckTolerance(tolerance.value); tolerance.value = value;
    try { localStorage.setItem("zamer.check-tolerance.v1", JSON.stringify(value)); } catch { /* Storage must not block inspection. */ }
    const result = checkDrawing(state.entities.filter(entity => entity.layer !== "trace"), { tolerance: value, resolveAnchor: ref => Boolean(api.dimensionLinkedPoint(ref)) });
    check.querySelector("#drawingCheckSummary").textContent = result.total ? `Найдено: ${result.total}${result.truncated ? ". Показаны первые 300" : ""}. Нажмите, чтобы перейти.` : "В проверенных объектах замечаний нет";
    const list = check.querySelector("#drawingCheckResults"); list.replaceChildren();
    for (const issue of result.issues) {
      const button = document.createElement("button"); button.type = "button"; button.className = "toolkit-issue"; button.dataset.kind = issue.kind;
      const title = document.createElement("strong"); title.textContent = `${issue.kind === "open-polyline" ? "Подсказка · " : ""}${names[issue.kind]}`;
      const detail = document.createElement("span");
      detail.textContent = issue.kind === "gap" ? api.formatLength(issue.distance) : issue.copies ? `Объектов: ${issue.copies}` : issue.kind === "open-polyline" ? "Может быть намеренной · показать на плане" : "Показать на плане";
      button.append(title, detail); list.append(button);
      button.onclick = () => {
        check.close(); api.setTool("select");
        const ids = new Set(issue.entityIds);
        for (const entity of state.entities) if (ids.has(entity.id)) state.visibleLayers.add(entity.layer);
        api.setSelection(issue.entityIds);
        const rect = document.getElementById("cadCanvas").getBoundingClientRect();
        if (issue.kind === "gap") state.view.scale = api.clampScale(Math.max(state.view.scale, 80 / Math.max(issue.distance, .1)));
        let center = issue.point;
        if (issue.kind === "open-polyline" || issue.kind === "duplicate") {
          const bounds = state.entities.filter(entity => ids.has(entity.id)).map(api.viewportEntityBounds).filter(bounds => bounds && Object.values(bounds).every(Number.isFinite));
          if (bounds.length) {
            const minX = Math.min(...bounds.map(bounds => bounds.minX)), maxX = Math.max(...bounds.map(bounds => bounds.maxX));
            const minY = Math.min(...bounds.map(bounds => bounds.minY)), maxY = Math.max(...bounds.map(bounds => bounds.maxY));
            state.view.scale = api.clampScale(Math.min(Math.max(1, rect.width - 110) / Math.max(1, maxX - minX), Math.max(1, rect.height - 140) / Math.max(1, maxY - minY)));
            center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
          }
        }
        state.view.panX = rect.width / 2 - center.x * state.view.scale;
        state.view.panY = rect.height / 2 - center.y * state.view.scale;
        state.inspectionPoint = issue.point; api.statusChip.textContent = names[issue.kind]; api.renderLayerList(); api.draw();
      };
    }
  };
  check.querySelector("form").onsubmit = event => { event.preventDefault(); runCheck(); };
  const checkButton = document.createElement("button"); checkButton.id = "openDrawingCheck"; checkButton.type = "button"; checkButton.className = "survey-secondary"; checkButton.textContent = "Проверить чертёж";
  api.projectSettingsSheet.querySelector(".project-area-summary").after(checkButton);
  checkButton.onclick = () => {
    api.projectSettingsSheet.close();
    try { tolerance.value = normalizeCheckTolerance(JSON.parse(localStorage.getItem("zamer.check-tolerance.v1"))); } catch { tolerance.value = 2; }
    check.showModal(); runCheck();
  };

  const templates = sheet(shell, "Новый проект", '<div class="toolkit-templates"></div>'); templates.id = "projectTemplatesDialog";
  for (const template of PROJECT_TEMPLATES) {
    const button = document.createElement("button"); button.type = "button"; button.className = "toolkit-issue"; button.dataset.template = template.id;
    const name = document.createElement("strong"); name.textContent = template.name;
    const detail = document.createElement("span"); detail.textContent = template.detail; button.append(name, detail); templates.querySelector(".toolkit-templates").append(button);
    button.onclick = async () => {
      templates.close(); const name = await api.askProjectName("Название нового проекта", template.id === "blank" ? "Новый замер" : template.name);
      if (!name) return;
      try { await api.createProject({ name, template: "blank", project: { ...projectFromTemplate(template.id), theme: shell.dataset.theme, snaps: api.NEW_PROJECT_SNAPS, polarStep: api.NEW_PROJECT_POLAR_STEP } }); }
      catch (error) { api.showProjectMessage(error.message || "Проект не создан", true); }
    };
  }

  const filters = document.createElement("div"); filters.id = "projectOrganizationFilters"; filters.className = "toolkit-filters";
  document.getElementById("projectList").before(filters);
  const drawFilters = () => {
    const folders = [...new Set(persistence.projects.map(project => normalizeOrganization(project.organization).folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
    if (api.toolkitProjectFilter.folder && !folders.includes(api.toolkitProjectFilter.folder)) api.toolkitProjectFilter.folder = "";
    filters.hidden = persistence.showingTrash; filters.replaceChildren();
    const add = (label, pressed, callback) => { const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.setAttribute("aria-pressed", String(pressed)); button.onclick = callback; filters.append(button); };
    add("Все", !api.toolkitProjectFilter.folder && !api.toolkitProjectFilter.favorites, () => { Object.assign(api.toolkitProjectFilter, { folder: "", favorites: false }); api.renderProjectList(); });
    add("★ Избранное", api.toolkitProjectFilter.favorites, () => { api.toolkitProjectFilter.favorites = !api.toolkitProjectFilter.favorites; api.renderProjectList(); });
    for (const folder of folders) add(folder, api.toolkitProjectFilter.folder === folder, () => { api.toolkitProjectFilter.folder = api.toolkitProjectFilter.folder === folder ? "" : folder; api.renderProjectList(); });
  };
  new MutationObserver(drawFilters).observe(document.getElementById("projectList"), { childList: true }); drawFilters();
  const organization = sheet(shell, "Организация проекта", `<form class="survey-form" id="projectOrganizationForm">
    <label>Папка<input name="folder" maxlength="80" list="projectFolderSuggestions"></label><datalist id="projectFolderSuggestions"></datalist>
    <label>Заказчик<input name="client" maxlength="80"></label><label>Этаж<input name="floor" maxlength="40" placeholder="Например, 1 или цоколь"></label>
    <label class="export-photo-option"><input name="favorite" type="checkbox"> Избранное</label>
    <p class="toolkit-form-error" role="alert" hidden></p><button class="survey-primary" type="submit">Сохранить</button></form>`); organization.id = "projectOrganizationDialog";
  let editing = null;
  async function saveOrganization(projectId, info) {
    const identity = api.projectIdentity(projectId); const latest = await api.latestProjectFor(projectId); const now = new Date().toISOString();
    const project = { ...latest, organization: normalizeOrganization(info), savedAt: now, updatedAt: now, serverSavedAt: undefined, syncPending: true, clientSaveId: api.createClientSaveId() };
    const response = await fetch(identity.endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(project) });
    if (!response.ok && (!api.nativeApkMode || !(await api.saveProjectToLocalStore(project, "organization", identity)))) throw await api.projectRequestError(response, "Не удалось сохранить свойства проекта");
    if (response.ok) {
      const payload = await response.json(); const revision = Number(payload.revision) || api.projectRevision(project);
      await api.saveProjectToLocalStore({ ...project, revision, baseRevision: revision, savedAt: payload.savedAt || now, serverSavedAt: payload.savedAt || now, syncPending: false }, "organization", identity);
      if (api.isActiveProject(identity)) persistence.revision = revision;
    }
    if (api.isActiveProject(identity)) { state.organization = project.organization; persistence.lastHash = api.projectSnapshotKey(); persistence.needsRemoteSync = !response.ok; }
    await api.loadProjects();
  }
  organization.querySelector("form").onsubmit = async event => {
    event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('[type="submit"]'); const error = form.querySelector('[role="alert"]');
    button.disabled = true; error.hidden = true;
    try { const values = Object.fromEntries(new FormData(form)); await saveOrganization(editing, { ...values, favorite: form.elements.favorite.checked }); organization.close(); }
    catch (problem) { error.textContent = problem.message || "Сохранение не удалось"; error.hidden = false; }
    finally { button.disabled = false; }
  };

  const pdfRoot = document.createElement("div"); pdfRoot.id = "toolkitPdfSettings"; pdfRoot.className = "survey-form";
  document.getElementById("exportPdfSettings").querySelector(".export-options").append(pdfRoot);
  function plotChange(key, value) { state.plotSettings = { ...normalizePlotSettings(state.plotSettings), [key]: value }; api.markProjectDirty("plot-settings"); }
  const paperLabel = document.createElement("strong"); paperLabel.textContent = "Лист"; pdfRoot.append(paperLabel);
  const setPaper = choiceButtons(pdfRoot, "Размер листа", ["A4", "A3", "A2"].map(value => [value, value]), value => plotChange("paper", value));
  const setOrientation = choiceButtons(pdfRoot, "Ориентация", [["auto", "Авто"], ["portrait", "Книжная"], ["landscape", "Альбомная"]], value => plotChange("orientation", value));
  const fields = document.createElement("div"); fields.className = "survey-form";
  fields.innerHTML = '<label class="export-photo-option"><input id="pdfTiled" type="checkbox"> Разбить на листы в выбранном масштабе</label><small class="toolkit-help">Перекрытие 10 мм. Для печати без изменения масштаба выберите 1:… и печатайте при 100 %.</small><label>Выполнил<input id="pdfDesigner" maxlength="80"></label><label>Номер чертежа<input id="pdfDrawingNumber" maxlength="40"></label>';
  pdfRoot.append(fields);
  for (const [id, key] of [["pdfTiled", "tiled"], ["pdfDesigner", "designer"], ["pdfDrawingNumber", "drawingNumber"]]) fields.querySelector(`#${id}`).onchange = event => plotChange(key, event.target.type === "checkbox" ? event.target.checked : event.target.value);
  const syncPlot = () => {
    const value = normalizePlotSettings(state.plotSettings); setPaper(value.paper); setOrientation(value.orientation);
    fields.querySelector("#pdfTiled").checked = value.tiled; fields.querySelector("#pdfDesigner").value = value.designer; fields.querySelector("#pdfDrawingNumber").value = value.drawingNumber;
  };
  new MutationObserver(syncPlot).observe(document.getElementById("exportPdfSettings"), { attributes: true, attributeFilter: ["hidden"] }); syncPlot();
  document.querySelector('#exportScale option[value="fit"]').textContent = "Вписать в лист";
  // Use the app's own picker instead of Android's native select window.
  for (const id of ["exportScale", "projectPrintScale"]) {
    const select = document.getElementById(id);
    const picker = sheet(shell, "Масштаб PDF", '<div class="toolkit-scale-options"></div>'); picker.id = `${id}Picker`;
    const opener = document.createElement("button"); opener.type = "button"; opener.className = "annotation-scale-opener"; opener.id = `${id}Opener`;
    opener.setAttribute("aria-haspopup", "dialog"); opener.setAttribute("aria-controls", picker.id);
    select.hidden = true; select.tabIndex = -1; select.before(opener);
    const sync = () => { opener.textContent = select.selectedOptions[0]?.textContent || "Выберите масштаб"; };
    const list = picker.querySelector(".toolkit-scale-options");
    for (const option of select.options) {
      const button = document.createElement("button"); button.type = "button"; button.textContent = option.textContent; button.dataset.scale = option.value;
      button.onclick = () => { select.value = option.value; select.dispatchEvent(new Event("change", { bubbles: true })); sync(); picker.close(); opener.focus({ preventScroll: true }); };
      list.append(button);
    }
    opener.onclick = () => { sync(); for (const button of list.children) button.setAttribute("aria-pressed", String(button.dataset.scale === select.value)); picker.showModal(); };
    select.addEventListener("change", sync);
    new MutationObserver(sync).observe(id === "exportScale" ? document.getElementById("exportPdfSettings") : api.projectSettingsSheet, { attributes: true, attributeFilter: id === "exportScale" ? ["hidden"] : ["open"] });
    sync();
  }
  return { newProject: () => templates.showModal(), organize: async (projectId, action) => {
    const project = await api.latestProjectFor(projectId); const info = normalizeOrganization(project.organization);
    if (action === "favorite") return saveOrganization(projectId, { ...info, favorite: !info.favorite });
    editing = projectId; const form = organization.querySelector("form");
    for (const key of ["folder", "client", "floor"]) form.elements[key].value = info[key];
    form.elements.favorite.checked = info.favorite; form.querySelector('[role="alert"]').hidden = true;
    const suggestions = organization.querySelector("datalist"); suggestions.replaceChildren(...[...new Set(persistence.projects.map(project => project.organization?.folder).filter(Boolean))].map(folder => { const option = document.createElement("option"); option.value = folder; return option; }));
    organization.showModal();
  } };
}
