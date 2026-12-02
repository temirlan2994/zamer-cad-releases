import {
  normalizePdfSettings,
  normalizePdfTemplates,
  pdfTemplateSettings,
  PDF_STAMP_FIELDS,
  PDF_PAPERS,
} from "./pdf-settings.js";
import { buildPdfPreview } from "./pdf-preview.js";
const storageKey = "zamer.pdf.templates.v1";
function dialog(root, id, title, onViewport) {
  const element = document.createElement("dialog");
  element.id = id;
  element.className = "survey-sheet pdf-control-dialog";
  const header = document.createElement("header");
  header.className = "sheet-head";
  const heading = document.createElement("h2");
  heading.id = id + "Title";
  heading.textContent = title;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "icon-button";
  close.ariaLabel = "Закрыть";
  close.textContent = "×";
  close.onclick = () => element.close();
  header.append(heading, close);
  const body = document.createElement("div");
  body.className = "pdf-control-body";
  element.append(header, body);
  element.setAttribute("aria-labelledby", heading.id);
  root.append(element);
  element.addEventListener("focusin", () => onViewport());
  return { element, body, show: () => { element.showModal(); onViewport(); } };
}
function choice(root, label, options, callback) {
  const group = document.createElement("section"),
    heading = document.createElement("h3"),
    buttons = document.createElement("div");
  heading.textContent = label;
  buttons.className = "pdf-choices";
  group.append(heading, buttons);
  root.append(group);
  for (const [value, text] of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.value = value;
    button.textContent = text;
    button.onclick = () => callback(value);
    buttons.append(button);
  }
  return (value) => {
    for (const button of buttons.children)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.value === value),
      );
  };
}
export function bindPdfComposer({
  state,
  shell,
  getData,
  onChange,
  onPickWindow,
  icon,
}) {
  const stage = document.getElementById("exportPdfSettings"),
    sheet = document.getElementById("exportSheet"),
    viewer = document.getElementById("pdfPreviewArea"),
    canvas = document.getElementById("pdfPreviewCanvas"),
    status = document.getElementById("pdfPreviewStatus"),
    counter = document.getElementById("pdfPreviewPage");
  const scaleSelect = document.getElementById("exportScale"),
    photos = document.getElementById("exportPhotos"),
    scope = document.getElementById("exportScope");
  let pageIndex = 0,
    pageCount = 1,
    generation = 0,
    timer,
    controller,
    lastPreview,
    zoom = 1,
    pan = { x: 0, y: 0 };
  const settings = () => normalizePdfSettings(state.plotSettings);
  let nativeKeyboard = null;
  function syncDialogViewport(event) {
    if (event?.type === "zamer-ime-insets") nativeKeyboard = event.detail;
    const viewport = window.visualViewport;
    const height = window.innerHeight;
    const top = Math.max(0, viewport?.offsetTop || 0);
    let bottom = Math.min(height, top + (viewport?.height || height));
    if (nativeKeyboard?.visible && nativeKeyboard.availableHeight > 0)
      bottom = Math.min(bottom, nativeKeyboard.availableHeight);
    const keyboard = navigator.virtualKeyboard?.boundingRect;
    if (keyboard?.height > 0 && keyboard.top > top) bottom = Math.min(bottom, keyboard.top);
    for (const element of shell.querySelectorAll(".pdf-control-dialog[open]")) {
      element.style.setProperty("--pdf-dialog-bottom", `${Math.max(0, height - bottom)}px`);
      element.style.setProperty("--pdf-dialog-height", `${Math.max(0, bottom - top)}px`);
    }
    requestAnimationFrame(() => {
      const active = document.activeElement;
      const element = active?.closest(".pdf-control-dialog[open]");
      if (!element || !active.matches("input, textarea, select")) return;
      const body = element.querySelector(".pdf-control-body");
      const bounds = body.getBoundingClientRect();
      const row = active.closest("label") || active;
      const field = (row.getBoundingClientRect().height <= bounds.height - 12 ? row : active).getBoundingClientRect();
      if (field.top < bounds.top + 6) body.scrollTop -= bounds.top + 6 - field.top;
      else if (field.bottom > bounds.bottom - 6) body.scrollTop += field.bottom - bounds.bottom + 6;
    });
  }
  window.addEventListener("zamer-ime-insets", syncDialogViewport);
  window.addEventListener("resize", syncDialogViewport);
  window.visualViewport?.addEventListener("resize", syncDialogViewport);
  window.visualViewport?.addEventListener("scroll", syncDialogViewport);
  navigator.virtualKeyboard?.addEventListener("geometrychange", syncDialogViewport);
  const makeDialog = (id, title) => dialog(shell, id, title, syncDialogViewport);
  const buttons = Object.fromEntries(
    [...document.querySelectorAll("[data-pdf-control]")].map((button) => [
      button.dataset.pdfControl,
      button,
    ]),
  );
  for (const button of Object.values(buttons))
    button.querySelector("span").innerHTML = icon(button.dataset.pdfIcon);
  function set(patch, { resetPage = true } = {}) {
    state.plotSettings = normalizePdfSettings({ ...settings(), ...patch });
    if (resetPage) {
      pageIndex = 0;
      zoom = 1;
      pan = { x: 0, y: 0 };
    }
    scaleSelect.value = state.plotSettings.scale;
    onChange();
    sync();
    schedule();
  }
  function sync() {
    const value = settings();
    for (const key of ["frame", "stamp", "tiled", "table"])
      buttons[key].setAttribute("aria-pressed", String(value[key]));
    buttons.all.setAttribute("aria-pressed", String(value.area === "all"));
    buttons.window.setAttribute(
      "aria-pressed",
      String(value.area === "window"),
    );
    buttons.paper.querySelector("small").textContent = value.paper;
    buttons.paper.ariaLabel = "Формат листа " + value.paper;
    const orientation = currentOrientation();
    buttons.orientation.ariaLabel = `Ориентация: ${orientation === "landscape" ? "альбомная. Переключить на книжную" : "книжная. Переключить на альбомную"}`;
    buttons.scale.ariaLabel =
      value.scale === "fit"
        ? "Вписать чертёж в лист"
        : "Масштаб PDF 1:" + value.scale;
    buttons.orientation.querySelector("small").textContent = {
      portrait: "Книжн.",
      landscape: "Альбом.",
    }[orientation];
    buttons.orientation.querySelector("span").innerHTML = icon(
      orientation,
    );
    buttons.scale.querySelector("small").textContent =
      value.scale === "fit" ? "Вписать" : `1:${value.scale}`;
    buttons.photos.setAttribute("aria-pressed", String(photos.checked));
    buttons.layers.setAttribute("aria-pressed", String(scope.value === "all"));
    buttons.photos.hidden = !getData().details.records.some(
      (record) => record.photo,
    );
    document.getElementById("pdfPreviousPage").disabled = pageIndex === 0;
    document.getElementById("pdfNextPage").disabled =
      pageIndex >= pageCount - 1;
    counter.textContent = `Лист ${pageIndex + 1} из ${pageCount}`;
  }
  function currentOrientation() {
    const value = settings().orientation;
    if (value !== "auto") return value;
    const page = lastPreview?.pages[pageIndex];
    return page && page.width > page.height ? "landscape" : "portrait";
  }
  async function render() {
    if (stage.hidden || sheet.hidden) return;
    const id = ++generation;
    controller?.abort();
    controller = new AbortController();
    canvas.dataset.ready = "loading";
    status.textContent = "Подготавливаю предпросмотр…";
    status.dataset.error = "false";
    const size = viewer.getBoundingClientRect();
    try {
      const data = getData(),
        requestedZoom = zoom;
      const result = await buildPdfPreview({
        ...data,
        pageIndex,
        width: 24 + Math.max(1, size.width - 24) * requestedZoom,
        height: 24 + Math.max(1, size.height - 62) * requestedZoom,
        signal: controller.signal,
      });
      if (id !== generation || stage.hidden || sheet.hidden) return;
      lastPreview = { ...result, zoom: requestedZoom };
      paintPreview();
      pageIndex = result.index;
      pageCount = result.pages.length;
      status.textContent = "";
      canvas.dataset.ready = "true";
      canvas.dataset.pages = String(pageCount);
      canvas.dataset.page = String(pageIndex);
      canvas.dataset.paper = settings().paper;
      canvas.dataset.scale = settings().scale;
      canvas.dataset.extent = settings().area;
      canvas.dataset.pageWidth = String(result.pages[pageIndex].width);
      canvas.dataset.pageHeight = String(result.pages[pageIndex].height);
      sync();
    } catch (error) {
      if (error.name === "AbortError" || id !== generation) return;
      status.textContent = error.message || "Не удалось построить предпросмотр";
      status.dataset.error = "true";
      canvas.dataset.ready = "false";
      lastPreview = null;
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  function paintPreview() {
    if (!lastPreview?.canvas) return;
    const size = viewer.getBoundingClientRect(),
      dpr = Math.min(devicePixelRatio || 1, 2),
      ratio = zoom / lastPreview.zoom,
      w = lastPreview.canvas.width * ratio,
      h = lastPreview.canvas.height * ratio;
    canvas.width = Math.ceil(size.width * dpr);
    canvas.height = Math.ceil(size.height * dpr);
    const maxX = Math.max(0, (w / dpr - size.width + 24) / 2),
      maxY = Math.max(0, (h / dpr - (size.height - 38) + 24) / 2);
    pan.x = Math.max(-maxX, Math.min(maxX, pan.x));
    pan.y = Math.max(-maxY, Math.min(maxY, pan.y));
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      lastPreview.canvas,
      (canvas.width - w) / 2 + pan.x * dpr,
      (canvas.height - h) / 2 - 18 * dpr + pan.y * dpr,
      w,
      h,
    );
    canvas.dataset.zoom = String(zoom);
  }
  const zoomBar = document.createElement("div");
  zoomBar.className = "pdf-preview-zoom";
  for (const [id, label, content] of [
    ["out", "Уменьшить предпросмотр", "−"],
    ["fit", "Показать лист целиком", icon("fit")],
    ["in", "Увеличить предпросмотр", "+"],
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.previewZoom = id;
    button.ariaLabel = label;
    button.innerHTML = content;
    button.onclick = () => {
      zoom =
        id === "fit"
          ? 1
          : Math.max(0.75, Math.min(4, zoom * (id === "in" ? 1.5 : 1 / 1.5)));
      if (id === "fit") pan = { x: 0, y: 0 };
      paintPreview();
      schedule();
    };
    zoomBar.append(button);
  }
  viewer.append(zoomBar);
  const points = new Map();
  let gesture;
  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {}
    if (points.size === 1)
      gesture = { start: [...points.values()][0], pan: { ...pan } };
    if (points.size === 2) {
      const [a, b] = [...points.values()];
      gesture = {
        pinch: true,
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        zoom,
        pan: { ...pan },
        middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!points.has(event.pointerId)) return;
    event.preventDefault();
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 2 && gesture?.pinch) {
      const [a, b] = [...points.values()],
        rect = viewer.getBoundingClientRect(),
        center = {
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2 - 18,
        },
        middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      zoom = Math.max(
        0.75,
        Math.min(
          4,
          (gesture.zoom * Math.hypot(a.x - b.x, a.y - b.y)) /
            Math.max(1, gesture.distance),
        ),
      );
      const ratio = zoom / gesture.zoom;
      pan = {
        x:
          middle.x -
          center.x -
          (gesture.middle.x - center.x - gesture.pan.x) * ratio,
        y:
          middle.y -
          center.y -
          (gesture.middle.y - center.y - gesture.pan.y) * ratio,
      };
    } else if (points.size === 1 && !gesture?.pinch && gesture && zoom > 1)
      pan = {
        x: gesture.pan.x + event.clientX - gesture.start.x,
        y: gesture.pan.y + event.clientY - gesture.start.y,
      };
    paintPreview();
  });
  for (const type of ["pointerup", "pointercancel"])
    canvas.addEventListener(type, (event) => {
      points.delete(event.pointerId);
      if (!points.size) {
        gesture = null;
        schedule();
      }
    });
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      zoom = Math.max(
        0.75,
        Math.min(4, zoom * Math.exp(-event.deltaY * 0.001)),
      );
      paintPreview();
      schedule(100);
    },
    { passive: false },
  );
  function schedule(delay = 0) {
    clearTimeout(timer);
    if (!stage.hidden && !sheet.hidden) {
      generation++;
      controller?.abort();
      canvas.dataset.ready = "loading";
      timer = setTimeout(render, delay);
    }
  }
  const more = makeDialog("pdfMoreDialog", "Дополнительные страницы");
  const moreControls = document.getElementById("pdfMoreControls");
  moreControls.hidden = false;
  more.body.append(moreControls);
  buttons.more.onclick = () => more.show();
  const paper = makeDialog("pdfPaperDialog", "Формат листа");
  const syncPaper = choice(
    paper.body,
    "Формат",
    ["A5", "A4", "A3", "A2", "A1", "A0"].map((id) => [
      id,
      `${id} · ${PDF_PAPERS[id].join(" × ")}`,
    ]),
    (value) => {
      set({ paper: value });
      paper.element.close();
    },
  );
  const openPaper = () => {
    syncPaper(settings().paper);
    paper.show();
  };
  buttons.paper.onclick = openPaper;
  buttons.orientation.onclick = () => set({ orientation: currentOrientation() === "landscape" ? "portrait" : "landscape" });
  const scale = makeDialog("exportScalePicker", "Масштаб");
  const scaleChoices = document.createElement("div");
  scaleChoices.className = "pdf-choices pdf-scale-choices";
  scale.body.append(scaleChoices);
  function chooseScale(value) {
    if (![...scaleSelect.options].some((option) => option.value === value))
      scaleSelect.add(new Option(`1:${value}`, value));
    set({ scale: value });
    scale.element.close();
  }
  for (const option of scaleSelect.options) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.scale = option.value;
    button.textContent = option.textContent;
    button.onclick = () => chooseScale(option.value);
    scaleChoices.append(button);
  }
  const customScale = document.createElement("form");
  customScale.className = "pdf-custom-scale";
  customScale.innerHTML =
    '<label>Другой масштаб 1:<input inputmode="decimal" aria-label="Другой масштаб" value="100"></label><button type="submit">✓</button>';
  scale.body.append(customScale);
  customScale.onsubmit = (event) => {
    event.preventDefault();
    const n = Number(
      customScale.querySelector("input").value.replace(",", "."),
    );
    if (n > 0 && n <= 100000) chooseScale(String(n));
    else
      customScale
        .querySelector("input")
        .setCustomValidity("Укажите положительный масштаб до 100000");
  };
  customScale.querySelector("input").oninput = (event) =>
    event.target.setCustomValidity("");
  buttons.scale.onclick = () => {
    for (const button of scaleChoices.children)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.scale === settings().scale),
      );
    scale.show();
  };
  scaleSelect.addEventListener("change", () =>
    set({ scale: scaleSelect.value }),
  );
  for (const key of ["stamp", "tiled", "table"])
    buttons[key].onclick = () => set({ [key]: !settings()[key] });
  buttons.frame.onclick = () => set(settings().frame ? { frame: false, stamp: false } : { frame: true });
  buttons.frame.ariaLabel = "Рамка листа: 20 мм слева, по 5 мм с остальных сторон";
  buttons.all.onclick = () => set({ area: "all" });
  buttons.window.onclick = () => onPickWindow();
  buttons.photos.onclick = () => {
    photos.checked = !photos.checked;
    sync();
    schedule();
  };
  buttons.layers.onclick = () => {
    scope.value = scope.value === "all" ? "visible" : "all";
    scope.dispatchEvent(new Event("change", { bubbles: true }));
    sync();
    schedule();
  };
  const stamp = makeDialog("pdfStampDialog", "Данные штампа");
  const stampForm = document.createElement("form");
  stampForm.className = "pdf-stamp-form";
  stamp.body.append(stampForm);
  for (const [key, label, length] of PDF_STAMP_FIELDS) {
    const row = document.createElement("label"),
      name = document.createElement("span"),
      input = document.createElement("input");
    name.textContent = label;
    input.name = key;
    input.id =
      key === "designer"
        ? "pdfDesigner"
        : key === "drawingNumber"
          ? "pdfDrawingNumber"
          : "pdf-" + key;
    input.maxLength = length;
    row.append(name, input);
    stampForm.append(row);
  }
  const stampApply = document.createElement("button");
  stampApply.type = "submit";
  stampApply.className = "survey-primary";
  stampApply.textContent = "Применить";
  stampForm.append(stampApply);
  buttons.editStamp.onclick = () => {
    for (const [key] of PDF_STAMP_FIELDS)
      stampForm.elements[key].value = settings()[key];
    stamp.show();
  };
  stampForm.onsubmit = (event) => {
    event.preventDefault();
    set({
      ...Object.fromEntries(
        PDF_STAMP_FIELDS.map(([key]) => [key, stampForm.elements[key].value]),
      ),
      stamp: true,
    });
    stamp.element.close();
  };
  const templates = makeDialog("pdfTemplatesDialog", "Шаблоны PDF"),
    list = document.createElement("div");
  list.className = "pdf-template-list";
  templates.body.append(list);
  const saveForm = document.createElement("form");
  saveForm.className = "pdf-template-save";
  saveForm.innerHTML =
    '<label>Название шаблона<input maxlength="60" required placeholder="Например, обмер A3"></label><button type="submit">Сохранить текущие настройки</button><p role="status"></p>';
  templates.body.append(saveForm);
  const hint = document.createElement("small");
  hint.textContent =
    "Шаблоны доступны в других чертежах на этом устройстве. Участок рамки в шаблон не входит.";
  templates.body.append(hint);
  let savedTemplates = [];
  try {
    savedTemplates = normalizePdfTemplates(
      JSON.parse(localStorage.getItem(storageKey) || "[]"),
    );
  } catch {}
  function saveTemplates() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(savedTemplates));
      return true;
    } catch {
      saveForm.querySelector("p").textContent =
        "Не удалось сохранить шаблон на устройстве";
      return false;
    }
  }
  function renderTemplates() {
    list.replaceChildren();
    for (const item of savedTemplates) {
      const row = document.createElement("div"),
        apply = document.createElement("button"),
        remove = document.createElement("button");
      apply.type = remove.type = "button";
      apply.textContent = item.name;
      apply.dataset.templateId = item.id;
      remove.innerHTML = icon("delete");
      remove.ariaLabel = "Удалить шаблон " + item.name;
      apply.onclick = () => {
        set(item.settings);
        templates.element.close();
      };
      remove.onclick = () => {
        const previous = savedTemplates;
        savedTemplates = savedTemplates.filter((t) => t.id !== item.id);
        if (!saveTemplates()) savedTemplates = previous;
        renderTemplates();
      };
      row.append(apply, remove);
      list.append(row);
    }
    if (!savedTemplates.length) {
      const empty = document.createElement("p");
      empty.textContent = "Сохранённых шаблонов пока нет";
      list.append(empty);
    }
  }
  buttons.templates.onclick = () => {
    saveForm.querySelector("p").textContent = "";
    renderTemplates();
    templates.show();
  };
  saveForm.onsubmit = (event) => {
    event.preventDefault();
    const name = saveForm.querySelector("input").value.trim();
    if (!name) return;
    if (savedTemplates.length >= 40) {
      saveForm.querySelector("p").textContent =
        "Можно сохранить до 40 шаблонов";
      return;
    }
    if (
      savedTemplates.some(
        (item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      saveForm.querySelector("p").textContent =
        "Шаблон с таким названием уже есть";
      return;
    }
    savedTemplates.push({
      id: "pdf-" + Date.now().toString(36),
      name,
      settings: pdfTemplateSettings(settings()),
    });
    if (saveTemplates()) {
      renderTemplates();
      saveForm.querySelector("input").value = "";
      saveForm.querySelector("p").textContent = "Шаблон сохранён";
    } else savedTemplates.pop();
  };
  document.getElementById("pdfPreviousPage").onclick = () => {
    pageIndex = Math.max(0, pageIndex - 1);
    schedule();
  };
  document.getElementById("pdfNextPage").onclick = () => {
    pageIndex = Math.min(pageCount - 1, pageIndex + 1);
    schedule();
  };
  const onVisibility = () => {
    const active = !stage.hidden && !sheet.hidden;
    sheet.classList.toggle("pdf-composer-open", active);
    if (active) {
      const value = settings();
      if (
        ![...scaleSelect.options].some((option) => option.value === value.scale)
      )
        scaleSelect.add(new Option(`1:${value.scale}`, value.scale));
      scaleSelect.value = value.scale;
      pageIndex = 0;
      zoom = 1;
      pan = { x: 0, y: 0 };
      sync();
      schedule();
    } else {
      controller?.abort();
      generation++;
      lastPreview = null;
      canvas.dataset.ready = "false";
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    }
  };
  new MutationObserver(onVisibility).observe(stage, {
    attributes: true,
    attributeFilter: ["hidden"],
  });
  new MutationObserver(onVisibility).observe(sheet, {
    attributes: true,
    attributeFilter: ["hidden"],
  });
  new ResizeObserver(() => schedule(60)).observe(viewer);
  return {
    refresh: () => {
      sync();
      schedule();
    },
    setWindow: (window) => set({ area: "window", window }),
    isOpen: () => !stage.hidden && !sheet.hidden,
  };
}
