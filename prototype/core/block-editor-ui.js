import { toolDialog, toolButton, toolField, toolError } from "./tool-dialog.js";
import { normalizeBlockAttributes, normalizeBlockName, normalizeReusableBlocks, updateReusableBlockInstance, isReusableBlock } from "./reusable-blocks.js";

export function bindBlockEditor(api) {
  const { state, shell } = api;
  const dialog = toolDialog(shell, "blockEditorDialog", "Редактор блока"), form = document.createElement("form");
  form.className = "tool-form"; dialog.body.append(form);
  const preview = document.createElement("canvas"); preview.className = "tool-preview"; preview.width = 520; preview.height = 180; form.append(preview);
  const name = toolField(form, "name", "Название блока"); name.maxLength = 48;
  const article = toolField(form, "article", "Артикул"); article.maxLength = 100;
  const material = toolField(form, "material", "Материал"); material.maxLength = 100;
  const note = toolField(form, "note", "Примечание"); note.maxLength = 240;
  const scopeRow = document.createElement("label"); scopeRow.className = "tool-field"; scopeRow.textContent = "Обновить экземпляры";
  const scope = document.createElement("select"); scope.name = "scope";
  scope.innerHTML = '<option value="selected">Выбранные на плане</option><option value="all">Все на этом плане</option><option value="library">Только библиотеку</option>';
  scopeRow.append(scope); form.append(scopeRow);
  const geometry = toolButton("Изменить геометрию на холсте", startGeometry); geometry.id = "editBlockGeometryButton"; form.append(geometry);
  const error = toolError(form), submit = document.createElement("button"); submit.type = "submit"; submit.className = "survey-primary"; submit.textContent = "Сохранить блок"; form.append(submit);
  const bar = document.createElement("section"); bar.className = "block-edit-bar"; bar.hidden = true; bar.id = "blockEditBar";
  const label = document.createElement("span"), save = toolButton("✓", saveGeometry), cancel = toolButton("×", cancelGeometry);
  save.id = "saveBlockGeometryButton"; save.ariaLabel = "Завершить геометрию блока"; cancel.ariaLabel = "Отменить редактирование блока"; bar.append(label, save, cancel);
  document.querySelector(".workspace").append(bar);
  let definition = null, targetIds = [], project = null, session = null;
  function values() {
    return { ...definition, name: normalizeBlockName(name.value), attributes: normalizeBlockAttributes({ article: article.value, material: material.value, note: note.value }) };
  }
  function valid(value) {
    if (!value.name) { error("Укажите название блока"); return false; }
    if (state.reusableBlocks.some(item => item.id !== value.id && item.name.toLowerCase() === value.name.toLowerCase())) { error("Такое название уже есть"); return false; }
    return true;
  }
  function fill() {
    const attrs = normalizeBlockAttributes(definition.attributes);
    name.value = definition.name; article.value = attrs.article; material.value = attrs.material; note.value = attrs.note;
    scope.querySelector('[value="selected"]').disabled = !targetIds.length; scope.value = targetIds.length ? "selected" : "all";
    api.preview(preview, definition.parts); error("");
  }
  function open(id, selectedIds = []) {
    if (session) return;
    const stored = state.reusableBlocks.find(item => item.id === id);
    const instance = state.entities.find(item => isReusableBlock(item) && item.definitionId === id && selectedIds.includes(item.id)) || state.entities.find(item => isReusableBlock(item) && item.definitionId === id);
    const fromInstance = instance ? { id, name: instance.name, parts: instance.parts, attributes: instance.attributes } : null;
    definition = selectedIds.length && fromInstance ? fromInstance : stored || fromInstance;
    if (!definition) return;
    targetIds = [...selectedIds]; project = api.projectId(); fill(); dialog.show();
  }
  form.onsubmit = event => {
    event.preventDefault(); if (project !== api.projectId()) return;
    const value = values(); if (!valid(value)) return;
    const target = entity => isReusableBlock(entity) && entity.definitionId === value.id &&
      (scope.value === "all" || (scope.value === "selected" && targetIds.includes(entity.id)));
    if (state.entities.some(entity => target(entity) && api.locked(entity))) { error("Среди экземпляров есть заблокированные. Снимите блокировку или выберите только библиотеку"); return; }
    const blocks = normalizeReusableBlocks([...state.reusableBlocks.filter(item => item.id !== value.id), value]);
    const normalized = blocks.find(item => item.id === value.id);
    if (!normalized) { error("Геометрия блока недопустима"); return; }
    const entities = state.entities.map(entity => target(entity) ? updateReusableBlockInstance(entity, normalized) : entity);
    if (entities.some(entity => !entity)) { error("Один из экземпляров выходит за допустимые координаты"); return; }
    api.change({ entities, reusableBlocks: blocks }, "block-update"); dialog.element.close(); api.status("Блок сохранён, выбранные экземпляры обновлены");
  };
  function startGeometry() {
    const value = values(); if (!valid(value) || project !== api.projectId()) return;
    if (value.parts.some(part => api.locked(part))) { error("В блоке есть заблокированные слои"); return; }
    definition = value;
    api.select();
    const originalContent = api.content();
    const keys = ["entities", "underlays", "view", "undo", "redo", "selectedIds", "selectedId", "lineDefaults", "activeLineLayer", "layerStyles", "customLineLayers", "lockedLayers", "visibleLayers"];
    const saved = Object.fromEntries(keys.map(key => [key, state[key]]));
    const disabled = ["projectSettingsButton", "layersButton", "blockPaletteButton", "surveyButton"].map(id => document.getElementById(id)).filter(Boolean).map(button => ({ button, value: button.disabled }));
    session = { saved, content: originalContent, view: { ...state.view }, scope: scope.value, disabled };
    for (const { button } of disabled) button.disabled = true;
    dialog.element.close();
    state.entities = value.parts.map(part => ({ ...structuredClone(part), id: api.id(part.type) }));
    state.underlays = []; state.undo = []; state.redo = []; state.selectedIds = []; state.selectedId = null;
    state.lineDefaults = { ...state.lineDefaults }; state.layerStyles = structuredClone(state.layerStyles);
    state.customLineLayers = structuredClone(state.customLineLayers); state.lockedLayers = [...state.lockedLayers]; state.visibleLayers = new Set(state.visibleLayers);
    state.view = { ...state.view };
    shell.classList.add("block-editing"); bar.hidden = false; label.textContent = `Блок: ${value.name}`;
    api.fit(); api.draw();
  }
  function restore() {
    const previous = session; if (!previous) return null;
    api.select(); Object.assign(state, previous.saved); session = null;
    for (const { button, value } of previous.disabled) button.disabled = value;
    shell.classList.remove("block-editing"); bar.hidden = true; api.draw(); return previous;
  }
  function saveGeometry() {
    if (!session || !api.finish()) return;
    const normalized = normalizeReusableBlocks([{ ...definition, parts: state.entities }])[0];
    if (!normalized) { label.textContent = "Используйте линии, дуги, круги, полилинии и штриховки. Блок не должен быть пустым"; return; }
    definition = normalized; const previous = restore();
    fill(); scope.value = previous.scope; dialog.show();
  }
  function cancelGeometry() { if (session) { restore(); api.status("Редактирование блока отменено"); } }
  document.getElementById("backToProjectsButton").addEventListener("click", event => {
    if (!session) return; event.preventDefault(); event.stopImmediatePropagation(); cancelGeometry();
  }, { capture: true });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && session && state.tool === "select" && !api.picking() && !state.moveCommand && !state.lineEdit && !document.querySelector("dialog[open]")) {
      event.preventDefault(); event.stopImmediatePropagation(); cancelGeometry();
    }
  }, { capture: true });
  return { open, get active() { return Boolean(session); }, get content() { return session?.content; }, get view() { return session?.view; }, reset() { cancelGeometry(); if (dialog.element.open) dialog.element.close(); } };
}
