// Screen-space placement only. Never changes model coordinates or authored
// callouts; their text bounds are reserved before automatic annotations.
export function boxesOverlap(a, b, gap = 3) {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}
export function textBounds(center, width, height, angle = 0) {
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const w = c * width + s * height, h = s * width + c * height;
  return { x: center.x - w / 2, y: center.y - h / 2, w, h };
}
export class AnnotationLayout {
  constructor(width, height) { this.width = width; this.height = height; this.boxes = []; this.hidden = 0; this.moved = 0; }
  reserve(box, id) { const entry = { ...box, id }; this.boxes.push(entry); return entry; }
  place(box, { id, offsets = [] } = {}) {
    for (const [dx, dy] of [[0, 0], ...offsets]) {
      const q = { ...box, x: box.x + dx, y: box.y + dy };
      if (q.x < 3 || q.y < 3 || q.x + q.w > this.width - 3 || q.y + q.h > this.height - 3) continue;
      if (this.boxes.some((other) => boxesOverlap(q, other))) continue;
      if (dx || dy) this.moved++;
      return { ...this.reserve(q, id), dx, dy };
    }
    this.hidden++; return null;
  }
}
export function dimensionLabelOffsets(normal, tangent) {
  const result = [];
  for (const distance of [14, 28, 42, 60, 84, 112]) {
    for (const side of [1, -1]) result.push([normal.x * distance * side, normal.y * distance * side]);
  }
  for (const distance of [24, 48, 72]) {
    for (const side of [1, -1]) result.push([tangent.x * distance * side, tangent.y * distance * side]);
  }
  return result;
}
