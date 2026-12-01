import { annotationWorldSize } from "./annotation-text.js";
export function normalizeDimensionStyle(value = {}) {
  const result = {};
  for (const [key, min, max] of [
    ["textHeight", 0.01, 1000000],
    ["arrowSize", 0.01, 1000000],
    ["extensionGap", 0, 1000000],
    ["extensionBeyond", 0, 1000000],
    ["textGap", 0, 1000000],
    ["precision", 0, 4],
    ["anglePrecision", 0, 3],
  ]) {
    const number = value?.[key];
    if (
      typeof number === "number" &&
      Number.isFinite(number) &&
      number >= min &&
      number <= max &&
      ((!key.endsWith("Precision") && key !== "precision") ||
        Number.isInteger(number))
    )
      result[key] = number;
  }
  if (["arrow", "tick", "none"].includes(value?.arrowType))
    result.arrowType = value.arrowType;
  return result;
}
export const isStyledDimension = (entity) =>
  entity?.type === "line" &&
  entity.layer === "dimensions" &&
  entity.dimensionKind !== "leader";
export function dimensionStyleFor(entity, projectStyle) {
  return {
    ...normalizeDimensionStyle(projectStyle),
    ...normalizeDimensionStyle(entity?.dimensionStyle),
  };
}
// Automatic appearance must not become a stored override or a change to an
// original DWG. Explicit native and user styles keep precedence.
export function dimensionArtworkStyleFor(entity, projectStyle) {
  const style = dimensionStyleFor(entity, projectStyle);
  const linear = isStyledDimension(entity) &&
    !["angular", "radius", "diameter", "arc-length", "jogged-radius"].includes(entity.dimensionKind);
  return linear ? { arrowType: "tick", ...style } : style;
}
export function dimensionMeasurementSettings(settings, style) {
  return {
    ...settings,
    ...(style.precision !== undefined ? { precision: style.precision } : {}),
    ...(style.anglePrecision !== undefined
      ? { anglePrecision: style.anglePrecision }
      : {}),
  };
}
export function dimensionStyleDefaults(scale) {
  return {
    textHeight: annotationWorldSize(12, scale),
    arrowSize: annotationWorldSize(9, scale),
    extensionGap: 0,
    extensionBeyond: annotationWorldSize(12, scale),
    textGap: annotationWorldSize(15, scale),
    arrowType: "tick",
  };
}
