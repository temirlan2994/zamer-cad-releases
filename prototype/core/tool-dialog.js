const dialogs = new Set();
let keyboard = null;
function viewport() {
  const top = Math.max(0, window.visualViewport?.offsetTop || 0), height = window.innerHeight;
  let bottom = Math.min(height, top + (window.visualViewport?.height || height));
  if (keyboard?.visible && keyboard.availableHeight > 0) bottom = Math.min(bottom, keyboard.availableHeight);
  for (const dialog of dialogs) if (dialog.open) {
    dialog.style.setProperty("--tool-dialog-bottom", `${Math.max(0, height - bottom)}px`);
    dialog.style.setProperty("--tool-dialog-height", `${Math.max(0, bottom - top - 16)}px`);
  }
  requestAnimationFrame(() => {
    const active = document.activeElement, dialog = active?.closest(".drafting-dialog[open]");
    if (!dialog || !active.matches("input,textarea,select")) return;
    const body = dialog.querySelector(".tool-dialog-body"), bounds = body.getBoundingClientRect();
    const field = active.closest("label") || active;
    const rect = (field.getBoundingClientRect().height < bounds.height - 12 ? field : active).getBoundingClientRect();
    if (rect.top < bounds.top + 6) body.scrollTop -= bounds.top + 6 - rect.top;
    else if (rect.bottom > bounds.bottom - 6) body.scrollTop += rect.bottom - bounds.bottom + 6;
  });
}
if (typeof window !== "undefined") {
  window.addEventListener("zamer-ime-insets", event => { keyboard = event.detail; viewport(); });
  window.addEventListener("resize", viewport);
  window.visualViewport?.addEventListener("resize", viewport);
  window.visualViewport?.addEventListener("scroll", viewport);
}
export function toolDialog(root, id, title) {
  const element = document.createElement("dialog");
  element.id = id; element.className = "survey-sheet drafting-dialog";
  element.innerHTML = '<header class="sheet-head"><h2></h2><button type="button" class="icon-button" aria-label="Закрыть">×</button></header><div class="tool-dialog-body"></div>';
  element.querySelector("h2").textContent = title;
  element.querySelector("h2").id = id + "Title";
  element.setAttribute("aria-labelledby", id + "Title");
  element.querySelector("header button").onclick = () => element.close();
  element.addEventListener("focusin", viewport); root.append(element); dialogs.add(element);
  return { element, body: element.querySelector(".tool-dialog-body"), show() {
    try { keyboard = JSON.parse(window.ZamerAndroid?.keyboardViewport?.() || "null") || keyboard; } catch { /* Browser viewport. */ }
    element.showModal(); viewport();
  } };
}
export function toolButton(label, handler, className = "survey-secondary") {
  const button = document.createElement("button"); button.type = "button"; button.className = className;
  button.textContent = label; if (handler) button.onclick = handler; return button;
}
export function toolField(root, name, label, value = "", type = "text") {
  const row = document.createElement("label"); row.className = "tool-field";
  const caption = document.createElement("span"); caption.textContent = label;
  const input = document.createElement("input"); input.name = name; input.type = type; input.value = value;
  if (type === "text") input.autocomplete = "off";
  row.append(caption, input); root.append(row); return input;
}
export function toolError(root) {
  const error = document.createElement("p"); error.className = "tool-error"; error.setAttribute("role", "alert"); error.hidden = true; root.append(error);
  return message => { error.textContent = message || ""; error.hidden = !message; };
}
