import { arcGeometry, normalizeAnglePositive } from "./geometry.js";
import { boundaryCrossingPoints } from "./line-edits.js";
import { polylineSegments, POLYLINE_ARC_GEOMETRY } from "./polyline.js";

const EPS = 1e-5,
  TURN = 2 * Math.PI;
const finite = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const line = (a, b) => ({ type: "line", x1: a.x, y1: a.y, x2: b.x, y2: b.y });
export function hatchBoundaryEdges(entity) {
  if (!entity || entity.layer === "dimensions" || entity.dimensionKind)
    return [];
  if (entity.type === "block" && entity.kind === "reusable") {
    const a = ((entity.rotation || 0) * Math.PI) / 180,
      s = entity.scale || 1,
      flip = entity.flipX ? -1 : 1;
    const transform = (p) => ({
      x: entity.x + s * (flip * p.x * Math.cos(a) - p.y * Math.sin(a)),
      y: entity.y + s * (flip * p.x * Math.sin(a) + p.y * Math.cos(a)),
    });
    return entity.parts.flatMap(hatchBoundaryEdges).map((edge) => {
      if (edge.type === "circle") {
        const c = transform({ x: edge.cx, y: edge.cy });
        return { ...edge, cx: c.x, cy: c.y, radius: edge.radius * s };
      }
      if (edge.type === "arc")
        return {
          type: "arc",
          start: transform(edge.start),
          through: transform(edge.through),
          end: transform(edge.end),
        };
      return line(
        transform({ x: edge.x1, y: edge.y1 }),
        transform({ x: edge.x2, y: edge.y2 }),
      );
    });
  }
  if (["line", "wall"].includes(entity.type))
    return [
      line({ x: entity.x1, y: entity.y1 }, { x: entity.x2, y: entity.y2 }),
    ];
  if (["circle", "arc"].includes(entity.type)) return [entity];
  if (entity.type === "polyline")
    return polylineSegments(entity).map(
      (segment) => segment.arc || line(segment.p1, segment.p2),
    );
  const rings =
    entity.type === "rectangle"
      ? [
          [
            { x: entity.x1, y: entity.y1 },
            { x: entity.x2, y: entity.y1 },
            { x: entity.x2, y: entity.y2 },
            { x: entity.x1, y: entity.y2 },
          ],
        ]
      : ["area", "elevation"].includes(entity.type)
        ? entity.contours || [entity.points]
        : [];
  return rings
    .filter(Boolean)
    .flatMap((ring) =>
      ring.map((p, i) => line(p, ring[(i + 1) % ring.length])),
    );
}
function parameterized(edge, id) {
  if (edge.type === "circle" || edge.type === "arc") {
    const geometry =
      edge.type === "circle"
        ? {
            center: { x: edge.cx, y: edge.cy },
            radius: edge.radius,
            startAngle: 0,
            sweep: TURN,
          }
        : edge[POLYLINE_ARC_GEOMETRY]
          ? edge
          : arcGeometry(edge.start, edge.through, edge.end);
    if (!geometry) return null;
    const sweep =
      geometry.sweep ??
      (geometry.counterClockwise
        ? normalizeAnglePositive(geometry.endAngle - geometry.startAngle)
        : -normalizeAnglePositive(geometry.startAngle - geometry.endAngle));
    const { center, radius, startAngle } = geometry;
    const at = (t) => ({
      x: center.x + radius * Math.cos(startAngle + sweep * t),
      y: center.y + radius * Math.sin(startAngle + sweep * t),
    });
    const parameter = (p) => {
      if (
        edge.type === "arc" &&
        Math.hypot(p.x - edge.start.x, p.y - edge.start.y) < EPS
      )
        return 0;
      if (
        edge.type === "arc" &&
        Math.hypot(p.x - edge.end.x, p.y - edge.end.y) < EPS
      )
        return 1;
      return (
        normalizeAnglePositive(
          (Math.atan2(p.y - center.y, p.x - center.x) - startAngle) *
            Math.sign(sweep),
        ) / Math.abs(sweep)
      );
    };
    const steps = Math.max(8, Math.ceil(Math.abs(sweep) / (Math.PI / 64)));
    const knots = Array.from({ length: steps + 1 }, (_, i) => ({
      t: i / steps,
      p: at(i / steps),
    }));
    if (edge.type === "arc") {
      knots[0].p = edge.start;
      knots.at(-1).p = edge.end;
    } else knots.at(-1).p = knots[0].p;
    return {
      edge,
      id,
      at,
      parameter,
      knots,
      length: radius * Math.abs(sweep),
      box: {
        minX: center.x - radius,
        minY: center.y - radius,
        maxX: center.x + radius,
        maxY: center.y + radius,
      },
    };
  }
  const a = { x: edge.x1, y: edge.y1 },
    b = { x: edge.x2, y: edge.y2 },
    dx = b.x - a.x,
    dy = b.y - a.y,
    length = Math.hypot(dx, dy);
  if (!finite(a) || !finite(b) || length <= EPS) return null;
  return {
    edge,
    id,
    length,
    at: (t) => ({ x: a.x + dx * t, y: a.y + dy * t }),
    parameter: (p) => ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length),
    knots: [
      { t: 0, p: a },
      { t: 1, p: b },
    ],
    box: {
      minX: Math.min(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxX: Math.max(a.x, b.x),
      maxY: Math.max(a.y, b.y),
    },
  };
}
// Insert exact curve intersections before tessellating. Otherwise a trimmed
// endpoint on a circle floats off the chord approximation and breaks closure.
export function hatchGraphSegments(entities, limit = 1600) {
  const edges = entities
    .flatMap((entity) =>
      hatchBoundaryEdges(entity).map((edge) => parameterized(edge, entity.id)),
    )
    .filter(Boolean);
  const estimate = edges.reduce((sum, edge) => sum + edge.knots.length - 1, 0);
  if (estimate > limit)
    throw Error("Слишком много границ. Выберите объекты для штриховки.");
  let addedKnots = 0;
  if (edges.length > limit)
    throw Error("Слишком много границ. Выберите объекты для штриховки.");
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const a = edges[i],
        b = edges[j];
      if (
        a.box.maxX < b.box.minX - EPS ||
        b.box.maxX < a.box.minX - EPS ||
        a.box.maxY < b.box.minY - EPS ||
        b.box.maxY < a.box.minY - EPS
      )
        continue;
      for (const p of boundaryCrossingPoints(a.edge, [b.edge]))
        for (const edge of [a, b]) {
          if (++addedKnots > limit * 8)
            throw Error(
              "Слишком много границ. Выберите объекты для штриховки.",
            );
          const t = edge.parameter(p);
          if (t >= -EPS / edge.length && t <= 1 + EPS / edge.length)
            edge.knots.push({ t: Math.max(0, Math.min(1, t)), p, exact: true });
        }
    }
  const segments = [];
  for (const edge of edges) {
    const knots = [];
    for (const knot of edge.knots.sort((a, b) => a.t - b.t)) {
      if (
        knots.length &&
        Math.abs(knot.t - knots.at(-1).t) * edge.length < EPS
      ) {
        if (knot.exact) knots[knots.length - 1] = knot;
      } else knots.push(knot);
    }
    for (let i = 1; i < knots.length; i++)
      if (
        Math.hypot(
          knots[i].p.x - knots[i - 1].p.x,
          knots[i].p.y - knots[i - 1].p.y,
        ) > EPS
      )
        segments.push({
          a: knots[i - 1].p,
          b: knots[i].p,
          id: edge.id,
          cuts: [0, 1],
        });
  }
  if (segments.length > limit)
    throw Error("Слишком много границ. Выберите объекты для штриховки.");
  return segments;
}
export function remapHatchBoundaries(entity, replacements) {
  if (
    entity.type !== "hatch" ||
    !entity.associative ||
    !entity.boundaryIds?.some((id) => replacements.has(id))
  )
    return entity;
  const boundaryIds = [
    ...new Set(
      entity.boundaryIds.flatMap((id) =>
        replacements.has(id)
          ? replacements.get(id).map((piece) => piece.id)
          : [id],
      ),
    ),
  ];
  return { ...entity, boundaryIds };
}
