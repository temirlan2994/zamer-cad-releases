import { LINE_WEIGHT_VALUES } from "./line-layers.js";

export const DRAWING_COLORS = Object.freeze([
  ["#4e79a7", "Стальной синий"],
  ["#5b8a86", "Шалфей"],
  ["#9c755f", "Каштан"],
  ["#b07aa1", "Вереск"],
  ["#d19b55", "Охра"],
  ["#7c8e59", "Олива"],
  ["#ba6f68", "Терракота"],
  ["#7a85a0", "Сланец"],
  ["#555d66", "Графит"],
]);

export function layerAppearanceEditor({
  info,
  rawStyle,
  automaticColor,
  editableLines,
  locked,
  onChange,
  sections = ["color", "weight", "type"],
  automaticLabel = "Авто",
  selectedColor,
}) {
  const root = document.createElement("div");
  root.className = "layer-appearance-editor";
  const button = (label, data, value) => {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.dataset[data] = value;
    node.disabled = locked;
    return node;
  };
  const section = (key, label) => {
    const group = document.createElement("section");
    group.dataset.styleSection = key;
    const title = document.createElement("h3");
    title.textContent = label;
    const choices = document.createElement("div");
    choices.className = "layer-style-choices";
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", label);
    group.append(title, choices);
    root.append(group);
    return choices;
  };
  const colors = section("color", "Цвет линии");
  const auto = button(automaticLabel, "styleColor", "auto");
  auto.className = "layer-auto-color";
  auto.title = "Цвет по теме чертежа";
  colors.append(auto);
  for (const [color, name] of DRAWING_COLORS) {
    const choice = button("", "styleColor", color);
    choice.className = "layer-color-choice";
    choice.style.setProperty("--swatch", color);
    choice.setAttribute("aria-label", name);
    choice.title = name;
    colors.append(choice);
  }
  const custom = document.createElement("label");
  custom.className = "layer-custom-color";
  custom.textContent = "Свой цвет";
  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.disabled = locked;
  colorInput.setAttribute("aria-label", "Свой цвет линии");
  custom.append(colorInput);
  colors.append(custom);
  colorInput.addEventListener("change", () => {
    onChange({ color: colorInput.value });
    refresh();
  });
  if (editableLines) {
    const weights = section("weight", "Толщина, мм");
    weights.append(button(automaticLabel, "styleWeight", "auto"));
    for (const weight of LINE_WEIGHT_VALUES) {
      const choice = button(
        String(weight).replace(".", ","),
        "styleWeight",
        String(weight),
      );
      const sample = document.createElement("span");
      sample.className = "layer-stroke-sample";
      sample.style.borderTopWidth = `${Math.max(1, Math.min(6, weight * 4))}px`;
      sample.setAttribute("aria-hidden", "true");
      choice.prepend(sample);
      weights.append(choice);
    }
    const types = section("type", "Тип линии");
    for (const [value, label] of [
      ["auto", automaticLabel],
      ["solid", "Сплошная"],
      ["dashed", "Штриховая"],
      ["dotted", "Точечная"],
    ]) {
      const choice = button(label, "styleType", value);
      choice.className = "layer-type-choice";
      if (value !== "auto") {
        const sample = document.createElement("span");
        sample.className = "layer-stroke-sample";
        sample.style.borderTopStyle = value;
        sample.setAttribute("aria-hidden", "true");
        choice.prepend(sample);
      }
      types.append(choice);
    }
  }
  root.addEventListener("click", (event) => {
    const choice = event.target.closest("button");
    if (!choice || choice.disabled) return;
    if (choice.dataset.styleColor)
      onChange({ color: choice.dataset.styleColor });
    if (choice.dataset.styleWeight)
      onChange({
        lineWeight:
          choice.dataset.styleWeight === "auto"
            ? null
            : Number(choice.dataset.styleWeight),
      });
    if (choice.dataset.styleType)
      onChange({
        lineType:
          choice.dataset.styleType === "auto" ? null : choice.dataset.styleType,
      });
    refresh();
  });
  function refresh() {
    const style = rawStyle(),
      layer = info();
    const color = selectedColor ? selectedColor() : automaticColor() ? "auto" : layer.color;
    for (const choice of root.querySelectorAll("[data-style-color]"))
      choice.setAttribute(
        "aria-pressed",
        String(choice.dataset.styleColor === color),
      );
    for (const choice of root.querySelectorAll("[data-style-weight]"))
      choice.setAttribute(
        "aria-pressed",
        String(
          choice.dataset.styleWeight === String(style.lineWeight ?? "auto"),
        ),
      );
    for (const choice of root.querySelectorAll("[data-style-type]"))
      choice.setAttribute(
        "aria-pressed",
        String(choice.dataset.styleType === (style.lineType ?? "auto")),
      );
    colorInput.value = layer.color;
  }
  for (const group of root.querySelectorAll("[data-style-section]")) {
    if (!sections.includes(group.dataset.styleSection)) group.remove();
  }
  refresh();
  return root;
}
