import { hatchGraphSegments } from "./hatch-boundaries.js";
import {
  arcGeometry,
  normalizeAnglePositive,
  pointInPolygon,
  pointToSegmentDistance,
} from "./geometry.js";
import { polylineSegments, polylineArcPoint } from "./polyline.js";

export const HATCH_PATTERNS = [
  { id: "ANSI31", name: "Диагональ", families: [[0, 0, 1, []]] },
  {
    id: "ANSI32",
    name: "Парные линии",
    families: [
      [0, 0, 1, []],
      [0, 0.22, 1, []],
    ],
  },
  {
    id: "CROSS",
    name: "Сетка",
    families: [
      [0, 0, 1, []],
      [90, 0, 1, []],
    ],
  },
  { id: "DOTS", name: "Точки", families: [[0, 0, 1, [0, -1]]] },
  {
    id: "BRICK",
    name: "Кирпич",
    families: [
      [-45, 0, 1, []],
      [45, 0, 2, [1, -1]],
    ],
  },
  {
    id: "EARTH",
    name: "Грунт",
    families: [
      [0, 0, 1, [1, -0.5]],
      [90, 0, 1, [1, -0.5]],
    ],
  },
  { id: "SOLID", name: "Заливка", families: [] },
];
export const DEFAULT_HATCH = Object.freeze({
  pattern: "ANSI31",
  angle: 45,
  spacing: 100,
  opacity: 0.65,
  associative: true,
  islandStyle: 0,
});
const EPS = 1e-5,
  MAX_EDGES = 1600,
  MAX_POINTS = 12000;
const finitePoint = (p) =>
  Number.isFinite(p?.x) &&
  Number.isFinite(p?.y) &&
  Math.max(Math.abs(p.x), Math.abs(p.y)) <= 1e9;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clone = (value) => JSON.parse(JSON.stringify(value));
export function hatchOptions(value = {}) {
  return {
    pattern:
      typeof value.pattern === "string"
        ? value.pattern.slice(0, 80)
        : DEFAULT_HATCH.pattern,
    angle: Number.isFinite(value.angle)
      ? ((value.angle % 360) + 360) % 360
      : DEFAULT_HATCH.angle,
    spacing: Math.max(
      0.01,
      Math.min(1e7, Number(value.spacing) || DEFAULT_HATCH.spacing),
    ),
    opacity: Number.isFinite(value.opacity)
      ? Math.max(0.05, Math.min(1, value.opacity))
      : DEFAULT_HATCH.opacity,
    associative: value.associative !== false,
    islandStyle: [0, 1, 2].includes(value.islandStyle) ? value.islandStyle : 0,
  };
}
export function validHatch(entity) {
  return (
    entity?.type === "hatch" &&
    Array.isArray(entity.contours) &&
    entity.contours.length > 0 &&
    entity.contours.length <= 128 &&
    entity.contours.reduce((n, r) => n + (r?.length || 0), 0) <= MAX_POINTS &&
    entity.contours.every(
      (ring) =>
        Array.isArray(ring) &&
        ring.length >= 3 &&
        ring.every(finitePoint) &&
        Math.abs(ringArea(ring)) > EPS,
    ) &&
    typeof entity.pattern === "string" &&
    entity.pattern.length <= 80 &&
    Number.isFinite(entity.angle) &&
    entity.spacing >= 0.01 &&
    entity.spacing <= 1e7 &&
    Number.isFinite(entity.opacity) &&
    entity.opacity >= 0.05 &&
    entity.opacity <= 1 &&
    (entity.origin == null || finitePoint(entity.origin)) &&
    (entity.seedPoint == null || finitePoint(entity.seedPoint)) &&
    (entity.boundaryIds == null ||
      (Array.isArray(entity.boundaryIds) &&
        entity.boundaryIds.length <= MAX_EDGES &&
        entity.boundaryIds.every((id) => typeof id === "string"))) &&
    (entity.patternLines == null ||
      (Array.isArray(entity.patternLines) &&
        entity.patternLines.length <= 100 &&
        entity.patternLines.every(
          (line) =>
            Number.isFinite(line.angle) &&
            finitePoint(line.base) &&
            finitePoint(line.offset) &&
            Math.hypot(line.offset.x, line.offset.y) > EPS &&
            Array.isArray(line.dashes) &&
            line.dashes.length <= 100 &&
            line.dashes.every(Number.isFinite),
        )))
  );
}
export function hatchBounds(entity) {
  const points = entity.contours?.flat() || [];
  if (!points.length) return null;
  return points.reduce(
    (b, p) => ({
      minX: Math.min(b.minX, p.x),
      minY: Math.min(b.minY, p.y),
      maxX: Math.max(b.maxX, p.x),
      maxY: Math.max(b.maxY, p.y),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
}
export function ringArea(ring) {
  const a = ring[0];
  return (
    ring.reduce((sum, p, i) => {
      const q = ring[(i + 1) % ring.length];
      return sum + (p.x - a.x) * (q.y - a.y) - (q.x - a.x) * (p.y - a.y);
    }, 0) / 2
  );
}
export function hatchContains(entity, point) {
  const inside = (entity.contours || []).map((ring) =>
    pointInPolygon(point, ring),
  );
  if (entity.islandStyle === 2) return inside[0];
  if (entity.islandStyle === 1)
    return inside[0] && !inside.slice(1).some(Boolean);
  return inside.filter(Boolean).length % 2 === 1;
}
function arcPoints(center, radius, start, sweep) {
  const steps = Math.max(
    8,
    Math.min(192, Math.ceil(Math.abs(sweep) / (Math.PI / 64))),
  );
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: center.x + radius * Math.cos(start + (sweep * i) / steps),
    y: center.y + radius * Math.sin(start + (sweep * i) / steps),
  }));
}
export function hatchBoundaryPaths(entity) {
  if (!entity || entity.layer === "dimensions" || entity.dimensionKind)
    return [];
  if (entity.type === "block" && entity.kind === "reusable") {
    const a = ((entity.rotation || 0) * Math.PI) / 180,
      scale = entity.scale || 1,
      sign = entity.flipX ? -1 : 1;
    const transform = (p) => ({
      x: entity.x + scale * (sign * p.x * Math.cos(a) - p.y * Math.sin(a)),
      y: entity.y + scale * (sign * p.x * Math.sin(a) + p.y * Math.cos(a)),
    });
    return (entity.parts || [])
      .flatMap((part) => hatchBoundaryPaths(part))
      .map((path) => ({ ...path, points: path.points.map(transform) }));
  }
  if (entity.type === "rectangle")
    return [
      {
        closed: true,
        points: [
          { x: entity.x1, y: entity.y1 },
          { x: entity.x2, y: entity.y1 },
          { x: entity.x2, y: entity.y2 },
          { x: entity.x1, y: entity.y2 },
        ],
      },
    ];
  if (entity.type === "circle")
    return [
      {
        closed: true,
        points: arcPoints(
          { x: entity.cx, y: entity.cy },
          entity.radius,
          0,
          Math.PI * 2,
        ).slice(0, -1),
      },
    ];
  if (["area", "elevation"].includes(entity.type))
    return (entity.contours || [entity.points])
      .filter(Boolean)
      .map((points) => ({ closed: true, points }));
  if (entity.type === "polyline") {
    const points = [];
    for (const segment of polylineSegments(entity)) {
      if (segment.arc) {
        const count = Math.max(
          8,
          Math.min(
            192,
            Math.ceil(Math.abs(segment.arc.sweep) / (Math.PI / 64)),
          ),
        );
        for (let i = 0; i < count; i++)
          points.push(polylineArcPoint(segment.arc, i / count));
      } else points.push(segment.p1);
    }
    if (!entity.closed) points.push(entity.points.at(-1));
    return [{ closed: Boolean(entity.closed), points }];
  }
  if (entity.type === "arc") {
    const arc = arcGeometry(entity.start, entity.through, entity.end);
    if (!arc) return [];
    const sweep = arc.counterClockwise
      ? normalizeAnglePositive(arc.endAngle - arc.startAngle)
      : -normalizeAnglePositive(arc.startAngle - arc.endAngle);
    return [
      {
        closed: false,
        points: arcPoints(arc.center, arc.radius, arc.startAngle, sweep),
      },
    ];
  }
  if (["line", "wall"].includes(entity.type))
    return [
      {
        closed: false,
        points: [
          { x: entity.x1, y: entity.y1 },
          { x: entity.x2, y: entity.y2 },
        ],
      },
    ];
  return [];
}

// Split intersections, then walk directed half-edges. Only bounded faces survive.
// Limits make accidental whole-site selections predictable on a phone.
export function hatchFaces(entities) {
  const segments = hatchGraphSegments(entities, MAX_EDGES);
  for (let i = 0; i < segments.length; i++)
    for (let j = i + 1; j < segments.length; j++) {
      const a = segments[i],
        b = segments[j],
        rx = a.b.x - a.a.x,
        ry = a.b.y - a.a.y,
        sx = b.b.x - b.a.x,
        sy = b.b.y - b.a.y;
      if (
        Math.max(a.a.x, a.b.x) < Math.min(b.a.x, b.b.x) - EPS ||
        Math.max(b.a.x, b.b.x) < Math.min(a.a.x, a.b.x) - EPS ||
        Math.max(a.a.y, a.b.y) < Math.min(b.a.y, b.b.y) - EPS ||
        Math.max(b.a.y, b.b.y) < Math.min(a.a.y, a.b.y) - EPS
      )
        continue;
      const cross = rx * sy - ry * sx,
        qx = b.a.x - a.a.x,
        qy = b.a.y - a.a.y;
      if (Math.abs(cross) > EPS * EPS) {
        const t = (qx * sy - qy * sx) / cross,
          u = (qx * ry - qy * rx) / cross;
        if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) {
          a.cuts.push(Math.max(0, Math.min(1, t)));
          b.cuts.push(Math.max(0, Math.min(1, u)));
        }
      } else {
        for (const p of [b.a, b.b])
          if (pointToSegmentDistance(p, a.a, a.b) < EPS)
            a.cuts.push(
              ((p.x - a.a.x) * rx + (p.y - a.a.y) * ry) / (rx * rx + ry * ry),
            );
        for (const p of [a.a, a.b])
          if (pointToSegmentDistance(p, b.a, b.b) < EPS)
            b.cuts.push(
              ((p.x - b.a.x) * sx + (p.y - b.a.y) * sy) / (sx * sx + sy * sy),
            );
      }
    }
  const nodes = new Map(),
    edges = new Map();
  const node = (p) => {
    const key = `${Math.round(p.x / EPS)},${Math.round(p.y / EPS)}`;
    if (!nodes.has(key)) nodes.set(key, { p, edges: [], key });
    return nodes.get(key);
  };
  for (const s of segments) {
    const cuts = [
      ...new Set(s.cuts.map((t) => Math.max(0, Math.min(1, t)))),
    ].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const at = (t) => ({
        x: s.a.x + (s.b.x - s.a.x) * t,
        y: s.a.y + (s.b.y - s.a.y) * t,
      });
      const a = node(at(cuts[i - 1])),
        b = node(at(cuts[i]));
      if (a === b || distance(a.p, b.p) < EPS) continue;
      const key = [a.key, b.key].sort().join("|");
      if (edges.has(key)) {
        edges.get(key).ids.add(s.id);
        continue;
      }
      const ids = new Set([s.id]),
        ab = { a, b, ids },
        ba = { a: b, b: a, ids };
      ab.twin = ba;
      ba.twin = ab;
      a.edges.push(ab);
      b.edges.push(ba);
      edges.set(key, ab);
    }
  }
  const leaves = [...nodes.values()].filter((n) => n.edges.length === 1);
  while (leaves.length) {
    const n = leaves.pop();
    if (n.edges.length !== 1) continue;
    const edge = n.edges.pop();
    edge.seen = edge.twin.seen = true;
    edge.b.edges = edge.b.edges.filter((e) => e !== edge.twin);
    if (edge.b.edges.length === 1) leaves.push(edge.b);
  }
  for (const n of nodes.values())
    n.edges.sort(
      (a, b) =>
        Math.atan2(a.b.p.y - n.p.y, a.b.p.x - n.p.x) -
        Math.atan2(b.b.p.y - n.p.y, b.b.p.x - n.p.x),
    );
  const faces = [];
  for (const edge of [...edges.values()].flatMap((e) => [e, e.twin])) {
    if (edge.seen) continue;
    let current = edge;
    const points = [],
      ids = new Set();
    let closed = false;
    for (let i = 0; i < segments.length * 8 + 16; i++) {
      if (current.seen) {
        closed = current === edge;
        break;
      }
      current.seen = true;
      points.push(current.a.p);
      for (const id of current.ids) ids.add(id);
      const exits = current.b.edges,
        index = exits.indexOf(current.twin);
      current = exits[(index - 1 + exits.length) % exits.length];
    }
    const area = points.length >= 3 ? ringArea(points) : 0;
    if (closed && area > EPS && points.length <= MAX_POINTS)
      faces.push({ points, area, boundaryIds: [...ids] });
  }
  return faces.sort((a, b) => a.area - b.area);
}
export function hatchRegionFromFaces(faces, point, { nearest = false } = {}) {
  let outer = faces.find((face) => pointInPolygon(point, face.points));
  if (!outer && nearest)
    outer = faces.reduce((best, face) => {
      const d = Math.min(
        ...face.points.map((p, i) =>
          pointToSegmentDistance(
            point,
            p,
            face.points[(i + 1) % face.points.length],
          ),
        ),
      );
      return !best || d < best.d ? { face, d } : best;
    }, null)?.face;
  if (!outer) return null;
  const nested = faces.filter(
    (face) =>
      face !== outer &&
      face.area < outer.area - EPS &&
      face.points.every((p) => pointInPolygon(p, outer.points)) &&
      !face.points.some((p) => outer.points.some((q) => distance(p, q) < EPS)),
  );
  return {
    contours: [outer.points, ...nested.map((face) => face.points)],
    boundaryIds: [
      ...new Set([outer, ...nested].flatMap((face) => face.boundaryIds)),
    ],
    seedPoint: { ...point },
  };
}
export function hatchRegion(entities, point) {
  return hatchRegionFromFaces(hatchFaces(entities), point);
}
export function createHatch(id, region, options = {}, layer = "measure") {
  const entity = {
    id,
    type: "hatch",
    layer,
    ...clone(region),
    ...hatchOptions(options),
    origin: options.origin ? { ...options.origin } : { x: 0, y: 0 },
  };
  return validHatch(entity) ? entity : null;
}
const associationCache = new WeakMap();
export function syncHatchAssociations(entities) {
  const map = new Map(entities.map((e) => [e.id, e]));
  for (const hatch of entities) {
    if (
      hatch.type !== "hatch" ||
      !hatch.associative ||
      !hatch.boundaryIds?.length
    )
      continue;
    const referenced = hatch.boundaryIds.map((id) => map.get(id));
    if (referenced.some((entity) => !entity)) continue;
    const hasDraft = referenced.some(
      (entity) => !["area", "elevation"].includes(entity.type),
    );
    const sources =
      hatch.boundaryMode !== "selected" && hasDraft
        ? referenced.filter(
            (entity) => !["area", "elevation"].includes(entity.type),
          )
        : referenced;
    const paths = sources.map((e) => hatchBoundaryPaths(e)),
      signature = JSON.stringify(paths),
      previous = associationCache.get(hatch);
    if (previous?.signature === signature) continue;
    let translation = { x: 0, y: 0 };
    const currentPoints = paths.flat(2).flatMap((path) => path.points),
      oldPoints = previous?.points;
    if (oldPoints?.length === currentPoints.length && oldPoints.length) {
      const dx = currentPoints[0].x - oldPoints[0].x,
        dy = currentPoints[0].y - oldPoints[0].y;
      if (
        currentPoints.every(
          (p, i) =>
            Math.hypot(p.x - oldPoints[i].x - dx, p.y - oldPoints[i].y - dy) <
            EPS,
        )
      )
        translation = { x: dx, y: dy };
    }
    associationCache.set(hatch, {
      signature,
      points: currentPoints.map((p) => ({ ...p })),
    });
    try {
      const faces = hatchFaces(sources);
      if (!faces.length) continue;
      const seed = hatch.seedPoint || hatch.contours[0][0];
      const shifted = {
        x: seed.x + translation.x,
        y: seed.y + translation.y,
      };
      const region =
        hatch.boundaryMode === "selected"
          ? {
              contours: faces.map((face) => face.points).reverse(),
              seedPoint: shifted,
            }
          : hatchRegionFromFaces(faces, shifted, { nearest: true });
      if (region) {
        hatch.contours = clone(region.contours);
        hatch.seedPoint = region.seedPoint;
      }
    } catch {
      /* Retain the last valid outline while a boundary is open. */
    }
  }
}
export function hatchPatternLines(entity) {
  if (entity.pattern === "SOLID") return [];
  if (entity.patternLines?.length) return entity.patternLines;
  const pattern =
    HATCH_PATTERNS.find((p) => p.id === entity.pattern) || HATCH_PATTERNS[0];
  return pattern.families.map(([offsetAngle, shift, spacing, dashes]) => {
    const angle = ((entity.angle + offsetAngle) * Math.PI) / 180,
      step = entity.spacing * spacing;
    return {
      angle: entity.angle + offsetAngle,
      base: {
        x: -Math.sin(angle) * entity.spacing * shift,
        y: Math.cos(angle) * entity.spacing * shift,
      },
      offset: { x: -Math.sin(angle) * step, y: Math.cos(angle) * step },
      dashes: dashes.map((d) => d * entity.spacing),
    };
  });
}
// PAT/DXF signs describe ink and gaps; Canvas expects alternating lengths.
export function hatchCanvasDash(dashes, scale) {
  if (!dashes.length) return { lengths: [], offset: 0 };
  const runs = [];
  for (const dash of dashes) {
    const ink = dash >= 0,
      length = Math.abs(dash) * scale,
      last = runs.at(-1);
    if (last?.ink === ink) last.length += length;
    else runs.push({ ink, length });
  }
  if (
    !runs.some((run) => run.ink) ||
    runs.reduce((sum, run) => sum + run.length, 0) < 1e-9
  )
    return null;
  if (runs.every((run) => run.ink)) return { lengths: [], offset: 0 };
  let start = 0;
  if (!runs[0].ink) {
    const gap = runs.shift();
    start = gap.length;
    runs.push(gap);
  }
  if (runs.length > 1 && runs.at(-1).ink === runs.at(-2).ink) {
    const tail = runs.pop();
    runs.at(-1).length += tail.length;
  }
  if (runs.length > 1 && runs[0].ink === runs.at(-1).ink) {
    const tail = runs.pop();
    runs[0].length += tail.length;
    if (tail.ink) start -= tail.length;
  }
  return { lengths: runs.map((run) => run.length), offset: start ? -start : 0 };
}

// Canvas and vector PDF use the same clipped paths. A viewport cap bounds work.
export function renderHatch(
  ctx,
  entity,
  view,
  color,
  viewport,
  lineWidth = 0.8,
) {
  if (!validHatch(entity)) return;
  ctx.save();
  ctx.beginPath();
  let contours =
    entity.islandStyle === 2 ? entity.contours.slice(0, 1) : entity.contours;
  if (entity.islandStyle === 1)
    contours = contours.filter(
      (ring, index) =>
        index === 0 ||
        !contours.some(
          (other, j) =>
            j > 0 &&
            j !== index &&
            Math.abs(ringArea(other)) > Math.abs(ringArea(ring)) &&
            pointInPolygon(ring[0], other),
        ),
    );
  for (const ring of contours) {
    ring.forEach((p, i) =>
      ctx[i ? "lineTo" : "moveTo"](
        p.x * view.scale + view.panX,
        p.y * view.scale + view.panY,
      ),
    );
    ctx.closePath();
  }
  ctx.globalAlpha *= entity.opacity;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (entity.pattern === "SOLID") {
    ctx.fill("evenodd");
    ctx.restore();
    return;
  }
  ctx.clip("evenodd");
  const bounds = hatchBounds(entity),
    pad = 2 / view.scale;
  const minX = Math.max(bounds.minX, (0 - view.panX) / view.scale - pad),
    maxX = Math.min(
      bounds.maxX,
      (viewport.width - view.panX) / view.scale + pad,
    );
  const minY = Math.max(bounds.minY, (0 - view.panY) / view.scale - pad),
    maxY = Math.min(
      bounds.maxY,
      (viewport.height - view.panY) / view.scale + pad,
    );
  if (maxX <= minX || maxY <= minY) {
    ctx.restore();
    return;
  }
  const corners = [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  for (const family of hatchPatternLines(entity)) {
    const angle = (family.angle * Math.PI) / 180,
      u = { x: Math.cos(angle), y: Math.sin(angle) },
      n = { x: -Math.sin(angle), y: Math.cos(angle) };
    const origin = {
      x: (entity.origin?.x || 0) + family.base.x,
      y: (entity.origin?.y || 0) + family.base.y,
    };
    const spacing = family.offset.x * n.x + family.offset.y * n.y;
    if (Math.abs(spacing) < EPS) continue;
    const ns = corners.map(
        (p) => (p.x - origin.x) * n.x + (p.y - origin.y) * n.y,
      ),
      ts = corners.map((p) => (p.x - origin.x) * u.x + (p.y - origin.y) * u.y);
    const lo = Math.floor(Math.min(...ns) / Math.abs(spacing)) - 1,
      hi = Math.ceil(Math.max(...ns) / Math.abs(spacing)) + 1;
    const stride = Math.max(1, Math.ceil((hi - lo) / 1200));
    const dash = hatchCanvasDash(family.dashes, view.scale);
    if (!dash) continue;
    ctx.setLineDash(dash.lengths);
    for (let index = lo; index <= hi; index += stride) {
      const k = spacing < 0 ? -index : index,
        base = {
          x: origin.x + k * family.offset.x,
          y: origin.y + k * family.offset.y,
        };
      const shift = (base.x - origin.x) * u.x + (base.y - origin.y) * u.y,
        from = Math.min(...ts) - shift - pad,
        to = Math.max(...ts) - shift + pad;
      ctx.lineDashOffset = from * view.scale + dash.offset;
      ctx.beginPath();
      ctx.moveTo(
        (base.x + from * u.x) * view.scale + view.panX,
        (base.y + from * u.y) * view.scale + view.panY,
      );
      ctx.lineTo(
        (base.x + to * u.x) * view.scale + view.panX,
        (base.y + to * u.y) * view.scale + view.panY,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}
