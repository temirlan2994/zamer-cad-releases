import {
  createHatch,
  hatchBoundaryPaths,
  hatchPatternLines,
  validHatch,
} from "./hatching.js";

export function appendNativeHatch(out, entity, layer, owner, handle) {
  if (!validHatch(entity)) return;
  out.push(0, "HATCH", 5, handle, 330, owner, 100, "AcDbEntity", 8, layer);
  if (/^#[0-9a-f]{6}$/i.test(entity.color || ""))
    out.push(420, parseInt(entity.color.slice(1), 16));
  if (Number.isFinite(entity.lineWeight))
    out.push(370, Math.round(entity.lineWeight * 100));
  if (entity.opacity < 1)
    out.push(440, 0x02000000 + Math.round(255 * (1 - entity.opacity)));
  out.push(
    100,
    "AcDbHatch",
    10,
    0,
    20,
    0,
    30,
    0,
    210,
    0,
    220,
    0,
    230,
    1,
    2,
    entity.pattern,
    70,
    entity.pattern === "SOLID" ? 1 : 0,
    71,
    0,
    91,
    entity.contours.length,
  );
  for (const [index, ring] of entity.contours.entries()) {
    out.push(92, index === 0 ? 3 : 2, 72, 0, 73, 1, 93, ring.length);
    for (const p of ring) out.push(10, p.x, 20, -p.y);
    out.push(97, 0);
  }
  out.push(75, entity.islandStyle || 0, 76, 1);
  if (entity.pattern !== "SOLID") {
    const families = hatchPatternLines(entity);
    out.push(52, -entity.angle, 41, 1, 77, 0, 78, families.length);
    for (const family of families) {
      out.push(
        53,
        -family.angle,
        43,
        (entity.origin?.x || 0) + family.base.x,
        44,
        -((entity.origin?.y || 0) + family.base.y),
        45,
        family.offset.x,
        46,
        -family.offset.y,
        79,
        family.dashes.length,
      );
      for (const dash of family.dashes) out.push(49, dash);
    }
  }
  const seed = entity.seedPoint || entity.contours[0][0];
  out.push(98, 1, 10, seed.x, 20, -seed.y);
}
export function importNativeHatch(record, scale) {
  const fields = record.fields;
  let i = 0;
  const first = (code, fallback) => {
    const pair = fields.find((p) => p[0] === code);
    return pair ? pair[1].trim() : fallback;
  };
  const seek = (code) => {
    while (i < fields.length && fields[i][0] !== code) i++;
    return i < fields.length;
  };
  const read = (code) => {
    if (fields[i]?.[0] !== code) throw Error("hatch");
    return Number(fields[i++][1]);
  };
  const point = (code = 10) => ({
    x: read(code) * scale,
    y: -read(code + 10) * scale,
  });
  const vector = (code) => ({
    x: read(code) * scale,
    y: -read(code + 1) * scale,
  });
  const contours = [];
  if (Number(first(450, 0)) !== 0) return null; // Gradient artwork must not silently become a solid fill.
  try {
    if (!seek(91)) return null;
    const count = read(91);
    if (!Number.isInteger(count) || count < 1 || count > 128) return null;
    for (let loop = 0; loop < count; loop++) {
      if (!seek(92)) return null;
      const flags = read(92);
      if (flags & 2) {
        const bulged = read(72),
          closed = read(73),
          vertices = read(93);
        if (!closed || vertices < 2 || vertices > 12000) return null;
        const points = [],
          bulges = [];
        for (let v = 0; v < vertices; v++) {
          points.push(point());
          bulges.push(bulged && fields[i]?.[0] === 42 ? -read(42) : 0);
        }
        const paths = hatchBoundaryPaths({
          type: "polyline",
          closed: true,
          points,
          bulges,
        });
        if (!paths.length) return null;
        contours.push(paths[0].points);
      } else {
        const edges = read(93);
        if (edges < 1 || edges > 1600) return null;
        const points = [];
        for (let e = 0; e < edges; e++) {
          const kind = read(72);
          if (kind === 1) {
            const a = point(),
              b = point(11);
            points.push(a, b);
          } else if (kind === 2 || kind === 3) {
            const center = point();
            let rx,
              ry,
              rotation = 0;
            if (kind === 2) rx = ry = read(40) * scale;
            else {
              const axis = point(11);
              rx = Math.hypot(axis.x, axis.y);
              rotation = Math.atan2(axis.y, axis.x);
              ry = rx * read(40);
            }
            const start = (-read(50) * Math.PI) / 180,
              end = (-read(51) * Math.PI) / 180,
              ccw = read(73);
            let sweep = ccw
              ? -((start - end + Math.PI * 4) % (Math.PI * 2))
              : (end - start + Math.PI * 4) % (Math.PI * 2);
            if (Math.abs(sweep) < 1e-9)
              sweep = ccw ? -Math.PI * 2 : Math.PI * 2;
            const steps = Math.max(
              8,
              Math.min(256, Math.ceil((Math.abs(sweep) * 64) / Math.PI)),
            );
            for (let n = 0; n <= steps; n++) {
              const a = start + (sweep * n) / steps,
                x = rx * Math.cos(a),
                y = ry * Math.sin(a);
              points.push({
                x: center.x + x * Math.cos(rotation) - y * Math.sin(rotation),
                y: center.y + x * Math.sin(rotation) + y * Math.cos(rotation),
              });
            }
          } else return null;
        }
        const cleaned = points.filter(
          (p, n) =>
            !n ||
            Math.hypot(p.x - points[n - 1].x, p.y - points[n - 1].y) > 1e-6,
        );
        if (
          cleaned.length > 2 &&
          Math.hypot(
            cleaned[0].x - cleaned.at(-1).x,
            cleaned[0].y - cleaned.at(-1).y,
          ) < 1e-6
        )
          cleaned.pop();
        contours.push(cleaned);
      }
      if (fields[i]?.[0] === 97) {
        const handles = read(97);
        for (let h = 0; h < handles; h++) read(330);
      }
    }
    const options = {
      pattern: first(2, "SOLID"),
      angle: -Number(first(52, 0)),
      opacity: 1 - (Number(first(440, 0)) & 255) / 255,
      associative: false,
      islandStyle: Number(first(75, 0)),
    };
    const entity = createHatch("import-hatch", { contours }, options);
    if (!entity) return null;
    const families = [];
    if (seek(78)) {
      const count = read(78);
      if (count > 100 || count < 0) return null;
      for (let f = 0; f < count; f++) {
        const angle = -read(53),
          base = vector(43),
          offset = vector(45),
          count = read(79),
          dashes = [];
        if (count > 100 || count < 0) return null;
        for (let d = 0; d < count; d++) dashes.push(read(49) * scale);
        families.push({ angle, base, offset, dashes });
      }
    }
    if (families.length) {
      entity.patternLines = families;
      entity.spacing = Math.max(
        0.01,
        Math.hypot(families[0].offset.x, families[0].offset.y),
      );
    }
    return validHatch(entity) ? entity : null;
  } catch {
    return null;
  }
}
