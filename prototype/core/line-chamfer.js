import { isLinePoint, isValidLine, lineCrossing } from "./line-edits.js";
import { normalizeLineOverrides } from "./line-layers.js";

function leg(line, corner, pick) {
  if (!isValidLine(line) || !isLinePoint(pick)) return null;
  const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
  const u = { x: (line.x2 - line.x1) / length, y: (line.y2 - line.y1) / length };
  const project = p => (p.x - corner.x) * u.x + (p.y - corner.y) * u.y;
  const a = project({ x: line.x1, y: line.y1 }), b = project({ x: line.x2, y: line.y2 });
  const p = project(pick);
  if (Math.abs(p) < 1e-6 && a < -1e-6 && b > 1e-6) return null;
  const keepStart = Math.abs(p) < 1e-6 ? a < 0 : p < 0;
  return { u: { x: u.x * (keepStart ? -1 : 1), y: u.y * (keepStart ? -1 : 1) }, length: keepStart ? -a : b, keepStart };
}

/** Distances are measured from the virtual intersection on the kept branches. */
export function chamferLines(first, second, firstPick, secondPick, distance1, distance2, angle = null) {
  const corner = lineCrossing(first, second, { extendFirst: true, extendSecond: true });
  if (!corner) return null;
  const a = leg(first, corner, firstPick), b = leg(second, corner, secondPick);
  if (!a || !b || !(distance1 > 0) || !Number.isFinite(distance1)) return null;
  if (angle !== null) {
    const theta = Math.acos(Math.max(-1, Math.min(1, a.u.x * b.u.x + a.u.y * b.u.y)));
    const alpha = angle * Math.PI / 180;
    if (!(alpha > 0 && alpha + theta < Math.PI - 1e-8)) return null;
    distance2 = distance1 * Math.sin(alpha) / Math.sin(theta + alpha);
  }
  if (!(distance2 > 0) || !Number.isFinite(distance2) || distance1 >= a.length - 1e-6 || distance2 >= b.length - 1e-6) return null;
  const p = { x: corner.x + a.u.x * distance1, y: corner.y + a.u.y * distance1 };
  const q = { x: corner.x + b.u.x * distance2, y: corner.y + b.u.y * distance2 };
  if (![p, q].every(isLinePoint)) return null;
  const trim = (line, branch, point) => ({ ...line, ...(branch.keepStart ? { x2: point.x, y2: point.y } : { x1: point.x, y1: point.y }) });
  const result = { first: trim(first, a, p), second: trim(second, b, q), edge: { type: "line", layer: first.layer, ...normalizeLineOverrides(first),
    ...(first.groupId && first.groupId === second.groupId ? { groupId: first.groupId } : {}), x1: p.x, y1: p.y, x2: q.x, y2: q.y } };
  return [result.first, result.second, result.edge].every(isValidLine) ? result : null;
}

export function chamferSelectedPair(first, second, distance1, distance2, angle = null, secondPick = null) {
  const corner = lineCrossing(first, second, { extendFirst: true, extendSecond: true });
  if (!corner) return null;
  const farther = line => {
    const a = { x: line.x1, y: line.y1 }, b = { x: line.x2, y: line.y2 };
    return Math.hypot(a.x - corner.x, a.y - corner.y) >= Math.hypot(b.x - corner.x, b.y - corner.y) ? a : b;
  };
  return chamferLines(first, second, farther(first), secondPick || farther(second), distance1, distance2, angle);
}
