// Local coordinates of a free-angle wall: X along axis.a→axis.b,
// Y to its left (plan Y points down). Orthogonal walls keep their old frame.
export function wallLocalPoint(wall, point) {
  if (wall.orient !== 'a') return wall.orient === 'h' ? { x: point.x, y: point.y } : { x: point.y, y: point.x };
  const dx = point.x - wall.center.x1, dy = point.y - wall.center.y1;
  return { x: dx * wall.tangent.x + dy * wall.tangent.y, y: dx * wall.normal.x + dy * wall.normal.y };
}
export function wallWorldPoint(wall, x, y) {
  if (wall.orient !== 'a') return wall.orient === 'h' ? { x, y } : { x: y, y: x };
  return { x: wall.center.x1 + wall.tangent.x * x + wall.normal.x * y, y: wall.center.y1 + wall.tangent.y * x + wall.normal.y * y };
}
export function localAngledWall(wall) {
  const points = wall.poly.map((p) => wallLocalPoint(wall, p));
  const lo = Math.min(...points.map((p) => p.y)), hi = Math.max(...points.map((p) => p.y));
  return { ...wall, orient: 'h', poly: undefined, polys: undefined, rects: undefined,
    band: { x: wall.from, y: lo, w: wall.to - wall.from, h: hi - lo }, outward: 1,
    center: { x1: wall.from, y1: (lo + hi) / 2, x2: wall.to, y2: (lo + hi) / 2 } };
}
export function wallRectPolygon(wall, rect) {
  return [[rect.x,rect.y],[rect.x+rect.w,rect.y],[rect.x+rect.w,rect.y+rect.h],[rect.x,rect.y+rect.h]].map(([x,y])=>wallWorldPoint(wall,x,y));
}
export function polygonBox(poly) {
  const xs = poly.map(p=>p.x), ys = poly.map(p=>p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs)-Math.min(...xs), h: Math.max(...ys)-Math.min(...ys) };
}
export function openingContainsPoint(placed, point, pad = 0) {
  const p = placed.wall.orient === 'a' ? wallLocalPoint(placed.wall, point) : point;
  const r = placed.localRect || placed.rect;
  return p.x >= r.x-pad && p.x <= r.x+r.w+pad && p.y >= r.y-pad && p.y <= r.y+r.h+pad;
}
