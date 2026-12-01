import { HATCH_PATTERNS, hatchOptions, renderHatch } from "./hatching.js";
import { DRAWING_COLORS } from "./layer-appearance-ui.js";

export function bindHatchSettings({ onApply, colorForTheme }) {
  const dialog = document.getElementById("hatchSettingsDialog"),
    form = dialog.querySelector("form"),
    patterns = document.getElementById("hatchPatterns");
  const angle = form.elements.angle,
    spacing = form.elements.spacing,
    opacity = form.elements.opacity,
    associative = form.elements.associative,
    islandStyle = form.elements.islandStyle;
  const palette = document.getElementById("hatchColors"),
    error = document.getElementById("hatchSettingsError");
  const revealFocusedField = () =>
    requestAnimationFrame(() => {
      if (dialog.open && dialog.contains(document.activeElement))
        document.activeElement.scrollIntoView({ block: "nearest" });
    });
  window.addEventListener("zamer-ime-insets", revealFocusedField);
  window.visualViewport?.addEventListener("resize", revealFocusedField);
  let source = {},
    pattern = "ANSI31",
    color;
  function refresh() {
    for (const button of patterns.children)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.pattern === pattern),
      );
    for (const button of palette.querySelectorAll("button"))
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.color === (color || "auto")),
      );
    spacing.disabled = pattern === "SOLID";
    angle.disabled = pattern === "SOLID";
    document.getElementById("hatchOpacityValue").textContent =
      `${opacity.value}%`;
  }
  for (const item of HATCH_PATTERNS) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.pattern = item.id;
    const sample = document.createElement("canvas");
    sample.width = 100;
    sample.height = 48;
    sample.setAttribute("aria-hidden", "true");
    button.append(sample, document.createTextNode(item.name));
    button.addEventListener("click", () => {
      pattern = item.id;
      refresh();
    });
    patterns.append(button);
  }
  for (const item of [
    { value: "auto", name: "Авто" },
    ...DRAWING_COLORS.map(([value, name]) => ({ value, name })),
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.color = item.value;
    button.title = button.ariaLabel = item.name;
    if (item.value === "auto") button.textContent = "Авто";
    else {
      button.style.setProperty("--swatch", item.value);
      button.className = "hatch-color";
    }
    button.addEventListener("click", () => {
      color = item.value === "auto" ? undefined : item.value;
      refresh();
    });
    palette.append(button);
  }
  const custom = document.createElement("input");
  custom.type = "color";
  custom.ariaLabel = "Другой цвет штриховки";
  custom.addEventListener("input", () => {
    color = custom.value;
    refresh();
  });
  palette.append(custom);
  opacity.addEventListener("input", refresh);
  document
    .getElementById("closeHatchSettings")
    .addEventListener("click", () => dialog.close());
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const a = Number(angle.value.replace(",", ".")),
      s = Number(spacing.value.replace(",", "."));
    if (!Number.isFinite(a) || !Number.isFinite(s) || s < 0.01 || s > 1e7) {
      error.textContent = "Укажите угол и шаг от 0,01 до 10 000 000 мм";
      error.hidden = false;
      return;
    }
    const next = {
      ...hatchOptions({
        pattern,
        angle: a,
        spacing: s,
        opacity: Number(opacity.value) / 100,
        associative: associative.checked,
        islandStyle: Number(islandStyle.value),
      }),
      color,
    };
    if (source.patternLines && source.pattern === pattern) {
      const ratio = next.spacing / source.spacing,
        radians = ((next.angle - source.angle) * Math.PI) / 180;
      const transform = (p) => ({
        x: ratio * (p.x * Math.cos(radians) - p.y * Math.sin(radians)),
        y: ratio * (p.x * Math.sin(radians) + p.y * Math.cos(radians)),
      });
      next.patternLines = source.patternLines.map((line) => ({
        ...line,
        angle: line.angle + next.angle - source.angle,
        base: transform(line.base),
        offset: transform(line.offset),
        dashes: line.dashes.map((d) => d * ratio),
      }));
    } else next.patternLines = undefined;
    onApply(next, source.id);
    dialog.close();
  });
  return {
    open(entity) {
      source = entity;
      pattern = entity.pattern;
      color = entity.color;
      angle.value = String(Math.round(entity.angle * 100) / 100);
      spacing.value = String(Math.round(entity.spacing * 1000) / 1000);
      opacity.value = String(Math.round(entity.opacity * 100));
      associative.checked = entity.associative !== false;
      associative.disabled = Boolean(entity.id && !entity.boundaryIds?.length);
      islandStyle.value = String(entity.islandStyle || 0);
      custom.value = color || colorForTheme();
      error.hidden = true;
      for (const button of patterns.children) {
        const sample = button.firstElementChild,
          c = sample.getContext("2d");
        c.clearRect(0, 0, 100, 48);
        renderHatch(
          c,
          {
            type: "hatch",
            contours: [
              [
                { x: 0, y: 0 },
                { x: 100, y: 0 },
                { x: 100, y: 48 },
                { x: 0, y: 48 },
              ],
            ],
            ...hatchOptions({
              pattern: button.dataset.pattern,
              spacing: 10,
              angle: 45,
              opacity: 1,
            }),
          },
          { scale: 1, panX: 0, panY: 0 },
          colorForTheme(),
          { width: 100, height: 48 },
        );
      }
      refresh();
      dialog.showModal();
    },
    get openDialog() {
      return dialog.open;
    },
  };
}
