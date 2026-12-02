export const MIN_SCALE_FACTOR = .001;
export const MAX_SCALE_FACTOR = 1000;

const finitePoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y);

/** Uniform scaling from a fixed base and a reference distance, without rotation. */
export function referenceScale(base, reference, { point, length, factor } = {}) {
  if (!finitePoint(base) || !finitePoint(reference) || (point !== undefined && !finitePoint(point))) return null;
  const referenceLength = Math.hypot(reference.x - base.x, reference.y - base.y);
  if (referenceLength <= 1e-6) return null;
  const distance = point ? Math.hypot(point.x - base.x, point.y - base.y) : referenceLength;
  let nextLength = factor !== undefined ? factor * referenceLength : length !== undefined ? length : point ? distance : NaN;
  let ratio = factor !== undefined ? factor : nextLength / referenceLength;
  if (!Number.isFinite(nextLength) || !Number.isFinite(ratio) || ratio < MIN_SCALE_FACTOR * (1 - 1e-10) || ratio > MAX_SCALE_FACTOR * (1 + 1e-10)) return null;
  ratio = Math.max(MIN_SCALE_FACTOR, Math.min(MAX_SCALE_FACTOR, ratio));
  nextLength = referenceLength * ratio;
  const direction = distance > 1e-6 && point ? point : reference;
  const directionLength = direction === reference ? referenceLength : distance;
  return { factor: ratio, referenceLength, length: nextLength, end: {
    x: base.x + (direction.x - base.x) * nextLength / directionLength,
    y: base.y + (direction.y - base.y) * nextLength / directionLength,
  } };
}
