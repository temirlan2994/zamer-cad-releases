import { historyTimeline } from "./action-history.js";
import {
  normalizeDimensionStyle,
  dimensionStyleFor,
  dimensionStyleDefaults,
  isStyledDimension,
} from "./dimension-style.js";
import { showCadImportReport } from "./cad-import-report-ui.js";
function sheet(root, title, body) {
  const dialog = document.createElement("dialog");
  dialog.className = "survey-sheet project-settings workflow-sheet";
  dialog.innerHTML =
    '<header class="sheet-head"><h2></h2><button class="icon-button" type="button" aria-label="Закрыть">×</button></header><div class="survey-content">' +
    body +
    "</div>";
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("h2").id =
    `workflow-title-${root.querySelectorAll(".workflow-sheet").length}`;
  dialog.setAttribute("aria-labelledby", dialog.querySelector("h2").id);
  dialog.querySelector("header button").onclick = () => dialog.close();
  root.append(dialog);
  return dialog;
}
function hidden(node, until) {
  for (
    let current = node;
    current && current !== until;
    current = current.parentElement
  )
    if (current.hidden) return true;
  return false;
}
const toolNames = {
  line: "Линия",
  polyline: "Полилиния",
  circle: "Круг",
  rectangle: "Прямоугольник",
  arc: "Дуга",
  dimension: "Размер",
  angle: "Угол",
  leader: "Выноска",
  text: "Текст",
  area: "Площадь",
  elevation: "Отметка",
  move: "Перемещение",
  copy: "Копирование",
  rotate: "Поворот",
  scale: "Масштабирование",
  mirror: "Зеркало",
  trim: "Обрезка",
  extend: "Удлинение",
  offset: "Отступ",
  fillet: "Скругление",
  break: "Разрыв",
  select: "Параметры",
  array: "Тиражирование",
  measure: "Замер",
  "scale-selection": "Масштабирование",
  "revision-cloud": "Облако изменений",
};
export function bindWorkflowUi(api) {
  const { state, shell, projectSettingsSheet, statusChip } = api;
  const addSettings = (id, label, click) => {
    const button = document.createElement("button");
    button.id = id;
    button.type = "button";
    button.className = "survey-secondary";
    button.textContent = label;
    button.onclick = click;
    projectSettingsSheet.querySelector(".project-area-summary").after(button);
    return button;
  };
  const history = sheet(
    shell,
    "История действий",
    '<p class="toolkit-help">Действия в текущем сеансе. Нажмите шаг, чтобы вернуться к нему. После новой правки отменённые шаги заменяются новой историей.</p><p id="actionHistoryStatus" role="status"></p><div id="actionHistoryList" class="toolkit-results"></div>',
  );
  history.id = "actionHistoryDialog";
  const historyButton = addSettings(
    "actionHistoryButton",
    "История действий",
    () => {
      projectSettingsSheet.close();
      renderHistory();
      history.showModal();
    },
  );
  function renderHistory() {
    const list = history.querySelector("#actionHistoryList");
    list.replaceChildren();
    const busy = !api.canNavigateHistory();
    history.querySelector("#actionHistoryStatus").textContent = busy
      ? "Завершите текущую команду, чтобы перейти к другому шагу."
      : `Текущий шаг: ${state.undo.length}`;
    for (const item of historyTimeline(state.undo, state.redo).reverse()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "toolkit-issue history-action";
      button.dataset.depth = item.depth;
      button.textContent = `${item.depth} · ${item.label}${item.depth === state.undo.length ? " · сейчас" : ""}`;
      button.setAttribute(
        "aria-current",
        String(item.depth === state.undo.length),
      );
      button.disabled = busy;
      button.onclick = () => {
        const target = item.depth;
        let remaining = Math.abs(target - state.undo.length);
        while (remaining-- > 0 && state.undo.length !== target) {
          const before = state.undo.length;
          if (target < before) api.undoLastAction();
          else api.redoLastAction();
          if (state.undo.length === before) break;
        }
        renderHistory();
        if (state.undo.length !== target)
          history.querySelector("#actionHistoryStatus").textContent =
            statusChip.textContent;
        else statusChip.textContent = `История · шаг ${target}`;
      };
      list.append(button);
    }
  }
  document
    .getElementById("undoButton")
    .addEventListener("contextmenu", (event) => {
      event.preventDefault();
      renderHistory();
      history.showModal();
    });

  const reportButton = addSettings(
    "cadImportReportButton",
    "Отчёт открытия DWG / DXF",
    () => {
      projectSettingsSheet.close();
      void showCadImportReport(shell, state.cadImportReport, {
        originalRetained: Boolean(state.cadSource),
      });
    },
  );
  const styles = sheet(
    shell,
    "Стиль размеров",
    '<form class="survey-form" id="dimensionStyleForm"><div class="workflow-scope"><label><input type="radio" name="scope" value="all" checked> Общий стиль проекта</label><label><input type="radio" name="scope" value="selected"> <span id="dimensionStyleSelectionLabel"></span></label></div><p class="toolkit-help">Размеры задаются в миллиметрах чертежа. Пустое поле сохраняет автоматическое значение по масштабу или точности проекта.</p><div class="dimension-style-fields"></div><fieldset class="dimension-arrow-types"><legend>Стрелки</legend></fieldset><p id="dimensionStyleError" role="alert" hidden></p><div class="workflow-form-actions"><button id="dimensionStyleReset" type="button">Сбросить</button><button class="survey-primary" type="submit">Применить</button></div></form>',
  );
  styles.id = "dimensionStyleDialog";
  const styleForm = styles.querySelector("form");
  const fieldSpecs = [
    ["textHeight", "Высота цифр, мм", 0.01, 1000000],
    ["arrowSize", "Размер стрелок, мм", 0.01, 1000000],
    ["extensionGap", "Отступ от объекта, мм", 0, 1000000],
    ["extensionBeyond", "Выход выносных линий, мм", 0, 1000000],
    ["textGap", "Отступ подписи, мм", 0, 1000000],
    ["precision", "Знаков у длины", 0, 4],
    ["anglePrecision", "Знаков у угла", 0, 3],
  ];
  for (const [key, label, min, max] of fieldSpecs) {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.name = key;
    input.type = "number";
    input.min = min;
    input.max = max;
    input.step = key.includes("recision") ? "1" : "any";
    input.inputMode = "decimal";
    input.placeholder = "Авто";
    wrapper.append(input);
    styles.querySelector(".dimension-style-fields").append(wrapper);
  }
  for (const [value, label] of [
    ["", "Авто"],
    ["arrow", "Стрелка"],
    ["tick", "Засечка"],
    ["none", "Без стрелок"],
  ]) {
    const wrapper = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "arrowType";
    input.value = value;
    const span = document.createElement("span");
    span.textContent = label;
    wrapper.append(input, span);
    styles.querySelector("fieldset").append(wrapper);
  }
  const dimensionStyleButton = addSettings(
    "dimensionStyleButton",
    "Стиль размеров",
    () => {
      projectSettingsSheet.close();
      const selected = api.selectedEntities().filter(isStyledDimension);
      styles.querySelector("#dimensionStyleSelectionLabel").textContent =
        `Выбранные размеры · ${selected.length}`;
      styleForm.querySelector('[value="selected"]').disabled = !selected.length;
      styleForm.elements.scope.value = selected.length ? "selected" : "all";
      fillStyle();
      styles.showModal();
    },
  );
  function fillStyle() {
    const selected = api.selectedEntities().filter(isStyledDimension);
    const value =
      styleForm.elements.scope.value === "selected"
        ? dimensionStyleFor(selected[0])
        : normalizeDimensionStyle(state.dimensionStyle);
    const defaults = dimensionStyleDefaults(state.annotationScale);
    for (const [key] of fieldSpecs) {
      styleForm.elements[key].value = value[key] ?? "";
      styleForm.elements[key].placeholder =
        defaults[key] !== undefined
          ? `Авто · ${Number(defaults[key].toFixed(2))}`
          : "Авто";
    }
    styleForm.elements.arrowType.value = value.arrowType || "";
    styles.querySelector("#dimensionStyleError").hidden = true;
  }
  styleForm
    .querySelectorAll('[name="scope"]')
    .forEach((input) => (input.onchange = fillStyle));
  styles.querySelector("#dimensionStyleReset").onclick = () => {
    for (const [key] of fieldSpecs) styleForm.elements[key].value = "";
    styleForm.elements.arrowType.value = "";
  };
  styleForm.onsubmit = (event) => {
    event.preventDefault();
    const value = {};
    for (const [key] of fieldSpecs)
      if (styleForm.elements[key].value !== "")
        value[key] = Number(styleForm.elements[key].value);
    value.arrowType = styleForm.elements.arrowType.value;
    const style = normalizeDimensionStyle(value);
    const selected = api.selectedEntities().filter(isStyledDimension);
    const scope = styleForm.elements.scope.value;
    if (scope === "all") {
      if (
        state.entities.some(
          (entity) =>
            isStyledDimension(entity) && api.isLayerLocked(entity.layer),
        )
      ) {
        styles.querySelector("#dimensionStyleError").textContent =
          "Сначала разблокируйте слои размеров";
        styles.querySelector("#dimensionStyleError").hidden = false;
        return;
      }
      const before = normalizeDimensionStyle(state.dimensionStyle);
      if (JSON.stringify(before) !== JSON.stringify(style)) {
        state.dimensionStyle = style;
        state.undo.push({ type: "dimension-style", before, after: style });
        state.redo.length = 0;
        api.markProjectDirty("dimension-style");
        api.draw();
      }
    } else {
      if (!selected.length) return;
      const edits = selected.map((entity) => {
        const before = api.cloneProjectEntity(entity),
          after = { ...before };
        if (Object.keys(style).length) after.dimensionStyle = style;
        else delete after.dimensionStyle;
        return { entityId: entity.id, before, after };
      });
      api.commitEntityBatch(
        edits,
        selected.map((entity) => entity.id),
        "dimension-style",
      );
    }
    styles.close();
    statusChip.textContent =
      scope === "all"
        ? "Общий стиль размеров применён"
        : `Стиль применён · ${selected.length}`;
  };

  const workspace = document.querySelector(".workspace");
  const dock = document.createElement("section");
  dock.id = "commandDock";
  dock.className = "command-dock";
  dock.hidden = true;
  dock.setAttribute("aria-label", "Параметры текущего инструмента");
  dock.innerHTML =
    '<header><strong id="commandDockTitle"></strong><button id="commandDockCancel" type="button" aria-label="Отменить текущую команду">×</button></header><div class="command-dock-body"></div><footer><button id="commandDockApply" type="button"><span aria-hidden="true">✓</span><span class="dock-apply-label">Применить</span></button></footer>';
  workspace.append(dock);
  const body = dock.querySelector(".command-dock-body");
  const panelIds = [
    "cornerMetrics",
    "lineEditOptions",
    "copyToolMenu",
    "copyControls",
    "angleModes",
    "chainControls",
    "radialModes",
    "ordinateModes",
    "leaderTools",
    "leaderInlineEditor",
    "planAnnotationActions",
    "revisionCloudControls",
    "traceControls",
    "circleControls",
    "dimensionAssist",
    "dimensionLinks",
    "quickMeasurePanel",
  ];
  const panels = panelIds
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  for (const panel of panels) body.append(panel);
  const applySelectors = [
    "#leaderInlineApply",
    "#lineEditApply",
    "#lineEditForm .line-command-submit",
    '#circleTangentForm [type="submit"]',
    "#copyConfirm",
    "#finishDimensionChain",
    "#keyboardConfirmButton",
    "#lineEditFinish",
    "#quickMeasureFinish",
    "#planAnnotationClose",
    "#revisionCloudFinish",
  ];
  const cancelSelectors = [
    "#leaderInlineCancel",
    "#lineEditCancel",
    "#copyClose",
    "#leaderToolsCancel",
    "#dimensionLinkCancel",
    "#quickMeasureClose",
  ];
  const originals = [...applySelectors, ...cancelSelectors]
    .map((selector) => document.querySelector(selector))
    .filter(Boolean);
  for (const original of originals)
    original.classList.add("dock-original-action");
  let applyTarget = null,
    cancelTarget = null;
  api.bindPointAction(dock.querySelector("#commandDockApply"), () =>
    applyTarget?.click(),
  );
  api.bindPointAction(dock.querySelector("#commandDockCancel"), () => {
    if (cancelTarget) cancelTarget.click();
    else document.getElementById("escapeSelectButton").click();
  });
  function sync() {
    reportButton.hidden = !state.cadImportReport;
    const visible = panels.filter((panel) => !panel.hidden);
    const shown = visible.length > 0;
    dock.hidden = !shown;
    if (!shown) return;
    const mode = state.quickMeasure
      ? "measure"
      : state.lineEdit?.mode ||
        state.actionPicking ||
        state.moveCommand?.mode ||
        (state.copyPicking ? "copy" : state.tool);
    dock.querySelector("strong").textContent = toolNames[mode] || "Параметры";
    const find = (selectors) =>
      selectors
        .map((selector) => document.querySelector(selector))
        .find((node) => node && !hidden(node, body));
    applyTarget = find(applySelectors);
    cancelTarget = find(cancelSelectors);
    const apply = dock.querySelector("#commandDockApply");
    apply.hidden = !applyTarget;
    dock.querySelector("footer").hidden = !applyTarget;
    if (applyTarget) {
      apply.disabled = applyTarget.disabled;
      dock.querySelector(".dock-apply-label").textContent =
        applyTarget.id === "copyConfirm" &&
        (state.copyPicking || state.actionPicking)
          ? "Выбрать"
          : ["quickMeasureFinish", "planAnnotationClose"].includes(
                applyTarget.id,
              )
            ? "Замкнуть"
            : [
                  "lineEditFinish",
                  "finishDimensionChain",
                  "revisionCloudFinish",
                ].includes(applyTarget.id)
              ? "Готово"
              : applyTarget.closest("#lineEditForm")
                ? "Принять значение"
                : "Применить";
    }
    const rail = workspace.querySelector(".tool-rail"),
      rect = workspace.getBoundingClientRect(),
      railRect = rail?.getBoundingClientRect();
    const bottom = railRect?.height
      ? Math.max(8, rect.bottom - railRect.top + 8)
      : 8;
    dock.style.setProperty("--command-dock-bottom", `${bottom}px`);
    const point = api.cursorScreen?.();
    const height = dock.getBoundingClientRect().height;
    const nearBottom =
      point &&
      point.y >= rect.height - bottom - height - 24 &&
      point.y <= rect.height - bottom + 24;
    if (!dock.contains(document.activeElement))
      dock.dataset.placement = nearBottom ? "top" : "bottom";
  }
  return { sync, historyButton, dimensionStyleButton, reportButton };
}
