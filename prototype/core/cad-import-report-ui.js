import { cadTypeLabel, normalizeCadImportReport } from "./cad-import-report.js";
export function showCadImportReport(
  root,
  report,
  { originalRetained = false, importName = null, warning = "" } = {},
) {
  report = normalizeCadImportReport(report);
  if (!report) return Promise.resolve(null);
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "survey-sheet project-settings cad-report-sheet";
    dialog.id = "cadImportReportDialog";
    dialog.setAttribute("aria-labelledby", "cadImportReportTitle");
    dialog.innerHTML =
      '<header class="sheet-head"><h2 id="cadImportReportTitle"></h2><button type="button" class="icon-button" aria-label="Закрыть отчёт">×</button></header><div class="survey-content"><form class="survey-form"><div class="cad-report-sections"></div><div class="cad-report-actions"></div></form></div>';
    dialog.querySelector("h2").textContent =
      `Отчёт ${report.format.toUpperCase()}`;
    const form = dialog.querySelector("form"),
      sections = dialog.querySelector(".cad-report-sections");
    if (importName !== null) {
      const label = document.createElement("label");
      label.textContent = "Название проекта";
      const input = document.createElement("input");
      input.name = "name";
      input.value = importName;
      input.required = true;
      input.maxLength = 80;
      label.append(input);
      form.prepend(label);
    }
    const note = document.createElement("p");
    note.className = "toolkit-help";
    note.textContent = originalRetained
      ? "Исходный DWG сохранён целиком. Объекты вне возможностей редактора остаются в исходнике; на холсте они не показаны."
      : "Это импорт поддерживаемых объектов. Исходный CAD-документ не включён в проект; обратный экспорт создаёт новый файл.";
    sections.append(note);
    if (warning) {
      const text = document.createElement("p");
      text.className = "cad-report-warning";
      text.textContent = warning;
      sections.append(text);
    }
    for (const [title, items, kind] of [
      ["Доступны для редактирования", report.editable, "editable"],
      ["Не отображаются на холсте", report.unavailable, "unavailable"],
      ["Объекты листов · не показаны на плане", report.layouts, "layouts"],
      ["Пропущенные части внутри блоков", report.partial, "partial"],
    ]) {
      if (!items.length) continue;
      const section = document.createElement("section");
      section.dataset.reportKind = kind;
      const heading = document.createElement("h3");
      heading.textContent = title;
      section.append(heading);
      for (const item of items) {
        const row = document.createElement("div");
        row.className = "cad-report-row";
        const label = document.createElement("span");
        label.textContent = `${cadTypeLabel(item.type)} · ${item.type}`;
        const count = document.createElement("strong");
        count.textContent = item.count;
        row.append(label, count);
        section.append(row);
      }
      sections.append(section);
    }
    if (!report.editable.length) {
      const empty = document.createElement("p");
      empty.textContent =
        "В модели нет объектов, которые редактор может показать.";
      sections.append(empty);
    }
    if (report.limited) {
      const limit = document.createElement("p");
      limit.className = "cad-report-warning";
      limit.textContent =
        "Достигнут предел количества объектов. Чертёж отображается частично.";
      sections.append(limit);
    }
    if (report.notices.length) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `Сообщения чтения · ${report.notices.length}`;
      details.append(summary);
      for (const message of report.notices) {
        const p = document.createElement("p");
        p.textContent = message;
        details.append(p);
      }
      sections.append(details);
    }
    const actions = dialog.querySelector(".cad-report-actions");
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = importName === null ? "Закрыть" : "Отмена";
    close.onclick = () => dialog.close();
    actions.append(close);
    if (importName !== null) {
      const submit = document.createElement("button");
      submit.type = "submit";
      submit.className = "survey-primary";
      submit.textContent = "Импортировать";
      actions.append(submit);
    }
    let answer = null;
    form.onsubmit = (event) => {
      event.preventDefault();
      const name = form.elements.name.value.trim();
      if (!name) {
        form.elements.name.focus();
        return;
      }
      answer = name;
      dialog.close();
    };
    dialog.querySelector("header button").onclick = () => dialog.close();
    dialog.onclose = () => {
      dialog.remove();
      resolve(answer);
    };
    root.append(dialog);
    dialog.showModal();
  });
}
