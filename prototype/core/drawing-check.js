import { arcGeometry, normalizeAnglePositive } from "./geometry.js";

const EPSILON = 1e-6;
const pointKey = point => `${Math.round(point.x / EPSILON)},${Math.round(point.y / EPSILON)}`;
const finitePoint = point => point && Number.isFinite(point.x) && Number.isFinite(point.y);
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function normalizeCheckTolerance(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0.01 && number <= 1000 ? number : 2;
}

function ends(entity) {
  if ((entity.type === "line" || entity.type === "wall") && !entity.dimensionKind && entity.layer !== "dimensions") {
    return [{ x: entity.x1, y: entity.y1 }, { x: entity.x2, y: entity.y2 }];
  }
  if (entity.type === "arc") return [entity.start, entity.end];
  if (entity.type === "polyline" && !entity.closed && entity.points?.length >= 2) return [entity.points[0], entity.points.at(-1)];
  return [];
}

function geometryKey(entity) {
  const layer = entity.layer || "measure";
  const pair = points => points.map(pointKey).sort().join(";");
  if ((entity.type === "line" || entity.type === "wall") && !entity.dimensionKind && entity.layer !== "dimensions") {
    const points = ends(entity);
    return points.every(finitePoint) ? `${layer}:${entity.type}:${entity.width || 0}:${pair(points)}` : null;
  }
  if (entity.type === "circle" && finitePoint({ x: entity.cx, y: entity.cy })) {
    return `${layer}:circle:${pointKey({ x: entity.cx, y: entity.cy })}:${Math.round(entity.radius / EPSILON)}`;
  }
  if (entity.type === "arc" && [entity.start, entity.through, entity.end].every(finitePoint)) {
    const geometry = arcGeometry(entity.start, entity.through, entity.end);
    if (!geometry) return null;
    const sweep = geometry.counterClockwise ? -normalizeAnglePositive(geometry.startAngle - geometry.endAngle) : normalizeAnglePositive(geometry.endAngle - geometry.startAngle);
    const arcMiddle = { x: geometry.center.x + geometry.radius * Math.cos(geometry.startAngle + sweep / 2), y: geometry.center.y + geometry.radius * Math.sin(geometry.startAngle + sweep / 2) };
    return `${layer}:arc:${pointKey(geometry.center)}:${Math.round(geometry.radius / EPSILON)}:${pair([entity.start, entity.end])}:${pointKey(arcMiddle)}`;
  }
  if (entity.type === "polyline" && entity.points?.length >= 2 && entity.points.every(finitePoint)) {
    const points = entity.points.map(pointKey);
    const bulges = entity.points.map((_, index) => Math.round((entity.bulges?.[index] || 0) / EPSILON));
    if (entity.closed) {
      // Rotate only to the smallest vertex, avoiding quadratic rotation of big contours.
      const start = points.reduce((best, point, index) => point < points[best] ? index : best, 0);
      const forward = points.map((_, index) => `${points[(start + index) % points.length]}:${bulges[(start + index) % points.length]}`).join(";");
      const reverse = points.map((_, index) => `${points[(start - index + points.length) % points.length]}:${-bulges[(start - index - 1 + points.length) % points.length]}`).join(";");
      return `${layer}:poly:closed:${[forward, reverse].sort()[0]}`;
    }
    const forward = points.map((point, index) => `${point}:${index === points.length - 1 ? 0 : bulges[index]}`).join(";");
    const reverse = [...points].reverse().map((point, index) => `${point}:${index === points.length - 1 ? 0 : -bulges[points.length - index - 2]}`).join(";");
    return `${layer}:poly:open:${[forward, reverse].sort()[0]}`;
  }
  if (entity.type === "text" && finitePoint(entity)) {
    return `${layer}:text:${pointKey(entity)}:${entity.height}:${entity.rotation || 0}:${entity.textWidth || 0}:${entity.text}`;
  }
  return null;
}

/** Read-only checks. Open polylines are notices, not assumed drafting mistakes. */
export function checkDrawing(entities, { tolerance = 2, limit = 300, resolveAnchor } = {}) {
  tolerance = normalizeCheckTolerance(tolerance);
  const issues = [];
  let total = 0;
  const counts = {};
  function add(kind, ids, point, detail = {}) {
    total += 1;
    counts[kind] = (counts[kind] || 0) + 1;
    if (issues.length < limit) issues.push({ kind, entityIds: [...new Set(ids)], point, ...detail });
  }
  const all = new Map(entities.map(entity => [entity.id, entity]));
  const anchorExists = resolveAnchor || (ref => Boolean(ref && all.has(ref.entityId) && typeof ref.pointKey === "string"));
  const duplicates = new Map();
  const nodes = new Map();
  const pendingOpen = [];
  const fingerprints = new Map();
  for (const entity of entities) {
    const fingerprint = geometryKey(entity); fingerprints.set(entity, fingerprint || entity.id);
    const points = ends(entity);
    if (points.length && points.every(finitePoint)) {
      if (distance(...points) <= EPSILON && entity.type !== "polyline") add("zero-length", [entity.id], points[0]);
      else {
        points.forEach((point, endpoint) => {
          const key = `${entity.layer || "measure"}:${pointKey(point)}`;
          const list = nodes.get(key) || [];
          list.push({ point, entity, endpoint }); nodes.set(key, list);
        });
      }
      if (entity.type === "polyline" && entity.points.length >= 3 && distance(...points) > tolerance) pendingOpen.push({ entity, point: middle(...points) });
    }
    const key = fingerprint;
    if (key) {
      const group = duplicates.get(key) || [];
      group.push(entity); duplicates.set(key, group);
    }
    if (entity.layer === "dimensions" && entity.type === "line" && !entity.dimensionKind) {
      for (const [refKey, lostKey, endpoint] of [["refStart", "lostRefStart", "start"], ["refEnd", "lostRefEnd", "end"]]) {
        if (entity[lostKey] || (entity[refKey] && !anchorExists(entity[refKey]))) {
          const point = endpoint === "start" ? { x: entity.x1, y: entity.y1 } : { x: entity.x2, y: entity.y2 };
          if (finitePoint(point)) add("lost-anchor", [entity.id], point, { endpoint });
        }
      }
    }
  }
  for (const group of duplicates.values()) {
    if (group.length < 2) continue;
    const entity = group[0];
    const point = ends(entity)[0] || (entity.type === "circle" ? { x: entity.cx, y: entity.cy } : entity.points?.[0] || entity);
    add("duplicate", group.map(entity => entity.id), point, { copies: group.length });
  }
  const grid = new Map();
  const cells = point => [Math.floor(point.x / tolerance), Math.floor(point.y / tolerance)];
  for (const entries of nodes.values()) {
    const list = [...new Map(entries.map(endpoint => [fingerprints.get(endpoint.entity), endpoint])).values()];
    if (list.length !== 1) continue; // Already joined ends are not small gaps.
    const endpoint = list[0];
    const [x, y] = cells(endpoint.point);
    const layer = endpoint.entity.layer || "measure";
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
      for (const other of grid.get(`${layer}:${x + dx},${y + dy}`) || []) {
        if (other.entity === endpoint.entity && endpoint.entity.type !== "polyline") continue;
        const separation = distance(other.point, endpoint.point);
        if (separation > EPSILON && separation <= tolerance) {
          add("gap", [other.entity.id, endpoint.entity.id], middle(other.point, endpoint.point), { distance: separation });
        }
      }
    }
    const key = `${layer}:${x},${y}`;
    const bucket = grid.get(key) || [];
    bucket.push(endpoint); grid.set(key, bucket);
  }
  for (const { entity, point } of pendingOpen) add("open-polyline", [entity.id], point);
  return { issues, total, counts, tolerance, truncated: total > issues.length };
}
