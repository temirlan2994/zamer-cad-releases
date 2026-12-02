import { toolDialog, toolButton, toolField, toolError } from "./tool-dialog.js";
import { calibrateUnderlay, createUnderlayRenderer, MAX_UNDERLAYS, normalizeUnderlays, isUnderlay, UNDERLAY_LAYER, rasterizeUnderlay, validUnderlay, validUnderlays } from "./underlays.js";
import { parseLineDecimal } from "./line-input.js";
import { MAX_ZAMER_FILE_BYTES } from "./project-format.js";

export function bindUnderlayUi(api) {
  const { state, shell } = api, renderer = createUnderlayRenderer(api.draw);
  const items = () => state.entities.filter(isUnderlay);
  let selectedId = null, preview = null, generation = 0;
  const dialog = toolDialog(shell, "underlayDialog", "Подложки"), list = document.createElement("div");
  list.className = "underlay-list"; dialog.body.append(list);
  const upload = document.createElement("input"); upload.type = "file"; upload.accept = ".pdf,application/pdf,image/jpeg,image/png,image/webp"; upload.hidden = true; dialog.body.append(upload);
  const add = toolButton("+ PDF или фото", () => upload.click()); add.id = "addUnderlayButton"; dialog.body.append(add);
  const form = document.createElement("form"); form.className = "tool-form"; dialog.body.append(form);
  const title = document.createElement("strong"); form.append(title);
  const opacity = toolField(form, "opacity", "Прозрачность / видимость", .5, "range"); opacity.min = .05; opacity.max = 1; opacity.step = .05;
  const rotation = toolField(form, "rotation", "Поворот, °", 0); rotation.inputMode = "decimal";
  const visible = toolField(form, "visible", "Показывать подложку", "", "checkbox");
  const locked = toolField(form, "locked", "Закрепить положение", "", "checkbox");
  const actions = document.createElement("div"); actions.className = "tool-button-row"; form.append(actions);
  const move = toolButton("Переместить", () => startPick("move")); move.id = "moveUnderlayButton";
  const calibrate = toolButton("По длине", () => startPick("calibrate")); calibrate.id = "calibrateUnderlayButton";
  const remove = toolButton("Удалить", () => { if (api.change({ underlays: items().filter(item => item.id !== selectedId) }, "underlay-delete") === false) return; selectedId = null; preview = null; render(); });
  actions.append(move, calibrate, remove);
  const error = toolError(form), save = document.createElement("button"); save.type = "submit"; save.className = "survey-primary"; save.textContent = "Применить"; form.append(save);
  const importDialog = toolDialog(shell, "underlayImportDialog", "Добавить подложку"), importForm = document.createElement("form"); importForm.className = "tool-form"; importDialog.body.append(importForm);
  const imagePreview = document.createElement("img"); imagePreview.className = "underlay-import-preview"; imagePreview.alt = "Просмотр подложки"; importForm.append(imagePreview);
  const pageInput = toolField(importForm, "page", "Страница PDF", 1, "number"); pageInput.min = 1;
  const importError = toolError(importForm), addFile = document.createElement("button"); addFile.className = "survey-primary"; addFile.textContent = "Добавить на чертёж"; importForm.append(addFile);
  let pendingFile = null, raster = null, importGeneration = 0, importProject = null, loadedPage = null, pendingPage = null;
  async function loadPage() {
    const requestedPage = Number(pageInput.value);
    if ((raster && loadedPage === requestedPage) || pendingPage === requestedPage) return;
    pendingPage = requestedPage;
    const id = ++importGeneration; raster = null; addFile.disabled = true; importError("Подготавливаю подложку…");
    try {
      const result = await rasterizeUnderlay(pendingFile, requestedPage);
      if (id !== importGeneration || !importDialog.element.open || importProject !== api.projectId()) return;
      raster = result; loadedPage = requestedPage; imagePreview.src = result.data; pageInput.max = result.pageCount;
      pageInput.closest("label").hidden = result.pageCount < 2; importError(""); addFile.disabled = false;
    } catch (e) { if (id === importGeneration) importError(e.message); }
    finally { if (id === importGeneration) pendingPage = null; }
  }
  upload.onchange = () => {
    pendingFile = upload.files[0]; upload.value = ""; if (!pendingFile) return;
    if (items().length >= MAX_UNDERLAYS) { error("В чертеже уже восемь подложек"); return; }
    importProject = api.projectId(); pageInput.value = 1; loadedPage = pendingPage = null; imagePreview.removeAttribute("src");
    dialog.element.close(); importDialog.show(); void loadPage();
  };
  pageInput.onchange = () => void loadPage();
  pageInput.oninput = () => void loadPage();
  importDialog.element.addEventListener("close", () => { importGeneration++; raster = null; loadedPage = pendingPage = null; });
  importForm.onsubmit = event => {
    event.preventDefault(); if (!raster || importProject !== api.projectId()) return;
    const center = api.center(), width = api.canvas.getBoundingClientRect().width / state.view.scale * .75;
    const height = width * raster.height / raster.width;
    const item = { type: "underlay", layer: UNDERLAY_LAYER, id: api.id("underlay"), name: pendingFile.name.slice(0, 160) + (raster.pageCount > 1 ? ` · ${pageInput.value}` : ""),
      data: raster.data, x: center.x - width / 2, y: center.y - height / 2, width, height, rotation: 0, opacity: .5, locked: false, visible: true };
    const values = [...items(), item];
    if (!validUnderlays(values)) { importError("Подложка слишком большая для этого чертежа"); return; }
    if (new Blob([JSON.stringify({ ...api.content(), entities: [...state.entities.filter(entity => !isUnderlay(entity)), ...values] })]).size > MAX_ZAMER_FILE_BYTES) { importError("Вместе с исходным чертежом подложки превышают 32 МБ. Уменьшите изображение или удалите ненужную подложку"); return; }
    if (api.change({ underlays: values }, "underlay-add") === false) { importError("Слой подложек заблокирован. Откройте замок в меню слоёв"); return; }
    selectedId = item.id; importDialog.element.close(); render(); dialog.show();
  };
  function current() { return items().find(item => item.id === selectedId); }
  function values() { return { ...current(), opacity: Number(opacity.value), rotation: parseLineDecimal(rotation.value), visible: visible.checked, locked: locked.checked }; }
  function render() {
    preview = null; error("");
    if (!current()) selectedId = items()[0]?.id;
    list.replaceChildren(...items().map(item => {
      const button = toolButton(item.name, () => { selectedId = item.id; render(); }); button.dataset.underlayId = item.id;
      button.setAttribute("aria-pressed", String(item.id === selectedId)); return button;
    }));
    form.hidden = !current(); add.disabled = items().length >= MAX_UNDERLAYS;
    if (!current()) return;
    const item = current(); title.textContent = item.name; opacity.value = item.opacity; rotation.value = item.rotation;
    visible.checked = item.visible; locked.checked = item.locked;
    const layerLocked = api.underlayLayerLocked();
    move.disabled = calibrate.disabled = item.locked || layerLocked; rotation.disabled = item.locked || layerLocked;
    opacity.disabled = visible.disabled = locked.disabled = remove.disabled = save.disabled = layerLocked;
    if (layerLocked) error("Слой подложек заблокирован. Откройте замок в меню слоёв");
  }
  form.oninput = () => { const value = values(); if (validUnderlay(value)) { preview = value; move.disabled = calibrate.disabled = rotation.disabled = value.locked || api.underlayLayerLocked(); api.draw(); } };
  function apply() {
    const value = values(); if (!validUnderlay(value)) { error("Проверьте поворот и прозрачность"); return false; }
    preview = null; if (api.change({ underlays: items().map(item => item.id === selectedId ? value : item) }, "underlay-style") === false) { error("Слой подложек заблокирован"); return false; } return true;
  }
  form.onsubmit = event => { event.preventDefault(); if (apply()) dialog.element.close(); };
  dialog.element.addEventListener("close", () => { preview = null; api.draw(); });
  const lengthDialog = toolDialog(shell, "underlayLengthDialog", "Известная длина"), lengthForm = document.createElement("form"); lengthForm.className = "tool-form"; lengthDialog.body.append(lengthForm);
  const length = toolField(lengthForm, "length", "Длина, мм", ""); length.inputMode = "decimal";
  const lengthError = toolError(lengthForm), lengthSave = document.createElement("button"); lengthSave.className = "survey-primary"; lengthSave.textContent = "Задать масштаб"; lengthForm.append(lengthSave);
  let calibration = null;
  function startPick(mode) {
    if (!apply() || current()?.locked) return;
    const item = current(), token = ++generation, project = api.projectId(); dialog.element.close(); api.select();
    const valid = () => token === generation && project === api.projectId() && items().some(value => value.id === item.id);
    api.pick(mode === "move" ? "Укажите новый левый верхний угол подложки" : "Первая точка известной длины", first => {
      if (!first || !valid()) return;
      if (mode === "move") { api.change({ underlays: items().map(value => value.id === item.id ? { ...value, x: first.x, y: first.y } : value) }, "underlay-move"); return; }
      api.pick("Вторая точка известной длины", second => {
        if (!second || !valid()) return;
        calibration = { item, first, second, project }; length.value = "";
        length.closest("label").querySelector("span").textContent = `Длина, ${api.unit()}`;
        lengthError(""); lengthDialog.show(); length.focus();
      });
    });
  }
  lengthForm.onsubmit = event => {
    event.preventDefault(); if (!calibration || calibration.project !== api.projectId()) return;
    const value = calibrateUnderlay(calibration.item, calibration.first, calibration.second, api.fromLength(parseLineDecimal(length.value)));
    if (!value) { lengthError("Укажите положительную длину и две разные точки"); return; }
    api.change({ underlays: items().map(item => item.id === value.id ? value : item) }, "underlay-calibrate"); lengthDialog.element.close();
  };
  return { renderer, open(id = null) { if (id) selectedId = id; render(); dialog.show(); }, values: () => preview ? items().map(item => item.id === preview.id ? preview : item) : items(),
    reset() { generation++; preview = null; renderer.reset(); for (const sheet of [dialog, importDialog, lengthDialog]) if (sheet.element.open) sheet.element.close(); },
    normalize: normalizeUnderlays };
}
