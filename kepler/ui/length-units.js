export const lengthScale = (project) => project.settings?.units === 'm' ? 1000 : 1;
export const lengthUnit = (scale) => scale === 1 ? 'мм' : 'м';

export function lengthValue(mm, scale) {
  const value = Math.round(mm);
  return scale === 1 ? String(value) : (value / scale).toFixed(value % 10 === 0 ? 2 : 3);
}

export function lengthAttributes(mm, scale, { step = 10, min, max } = {}) {
  return `type="number" inputmode="${scale === 1 ? 'numeric' : 'decimal'}" step="${step / scale}"`
    + (min === undefined ? '' : ` min="${min / scale}"`)
    + (max === undefined ? '' : ` max="${max / scale}"`)
    + ` value="${lengthValue(mm, scale)}"`;
}
