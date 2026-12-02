import { isLinePoint, MAX_LINE_COORDINATE } from "./line-edits.js";

export const MAX_UNDERLAYS = 8;
export const UNDERLAY_LAYER = "underlays";
export const isUnderlay = entity => entity?.type === "underlay";
export const MAX_UNDERLAY_DATA = 4 * 1024 * 1024;
export function validUnderlay(value) {
  return value && typeof value.id === "string" && value.id.length > 0 && value.id.length <= 100 &&
    typeof value.name === "string" && value.name.length <= 180 &&
    typeof value.data === "string" && value.data.length <= MAX_UNDERLAY_DATA && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z\d+/]+=*$/.test(value.data) &&
    isLinePoint(value) && [value.width, value.height].every(n => Number.isFinite(n) && n > 0 && n <= MAX_LINE_COORDINATE) &&
    Number.isFinite(value.rotation) && Math.abs(value.rotation) <= 360000 &&
    Number.isFinite(value.opacity) && value.opacity >= .05 && value.opacity <= 1 &&
    typeof value.locked === "boolean" && typeof value.visible === "boolean" &&
    (value.flipX === undefined || typeof value.flipX === "boolean") && underlayCorners(value).every(isLinePoint);
}
export function underlayEntity(value) {
  return validUnderlay(value) ? { ...value, type: "underlay", layer: UNDERLAY_LAYER } : null;
}
/** Existing .zamer files store underlays separately; new files use ordinary entities. */
export function drawingEntitiesWithUnderlays(drawing) {
  const entities = Array.isArray(drawing?.entities) ? drawing.entities : [];
  const ids = new Set(entities.map(entity => entity?.id));
  return [...entities, ...normalizeUnderlays(drawing?.underlays).filter(item => !ids.has(item.id)).map(underlayEntity)];
}
export function drawingUnderlays(drawing) {
  return drawingEntitiesWithUnderlays(drawing).filter(isUnderlay);
}
export function underlayBounds(value) {
  const points = underlayCorners(value);
  return { minX: Math.min(...points.map(p => p.x)), minY: Math.min(...points.map(p => p.y)), maxX: Math.max(...points.map(p => p.x)), maxY: Math.max(...points.map(p => p.y)) };
}
export function underlayContains(value, point) {
  const a = -value.rotation * Math.PI / 180, dx = point.x - value.x, dy = point.y - value.y;
  const x = (dx * Math.cos(a) - dy * Math.sin(a)) * (value.flipX ? -1 : 1), y = dx * Math.sin(a) + dy * Math.cos(a);
  return x >= 0 && y >= 0 && x <= value.width && y <= value.height;
}
export function validUnderlays(value) {
  return Array.isArray(value) && value.length <= MAX_UNDERLAYS && value.every(validUnderlay) &&
    new Set(value.map(item => item.id)).size === value.length && value.reduce((sum, item) => sum + item.data.length, 0) <= 16 * 1024 * 1024;
}
export function normalizeUnderlays(value) {
  return validUnderlays(value) ? value.map(item => ({ ...item })) : [];
}
export function underlayCorners(value) {
  const a = value.rotation * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  return [[0, 0], [value.width, 0], [value.width, value.height], [0, value.height]].map(([x, y]) => {
    x *= value.flipX ? -1 : 1;
    return { x: value.x + x * cos - y * sin, y: value.y + x * sin + y * cos };
  });
}
export function calibrateUnderlay(value, first, second, length) {
  if (!validUnderlay(value) || ![first, second].every(isLinePoint) || !(length > 0) || !Number.isFinite(length)) return null;
  const measured = Math.hypot(second.x - first.x, second.y - first.y);
  if (measured < 1e-6) return null;
  const factor = length / measured;
  // Keep the first calibration point fixed in drawing coordinates.
  const result = { ...value, x: first.x + (value.x - first.x) * factor, y: first.y + (value.y - first.y) * factor,
    width: value.width * factor, height: value.height * factor };
  return validUnderlay(result) && underlayCorners(result).every(isLinePoint) ? result : null;
}

export function createUnderlayRenderer(invalidate) {
  const images = new Map();
  function imageFor(item) {
    let entry = images.get(item.data);
    if (!entry) {
      const image = new Image();
      const ready = new Promise((resolve, reject) => {
        image.onload = () => { invalidate?.(); resolve(image); };
        image.onerror = () => reject(new Error("Не удалось прочитать подложку"));
      });
      ready.catch(() => {});
      entry = { image, ready }; images.set(item.data, entry); image.src = item.data;
    }
    return entry;
  }
  return {
    ready: values => Promise.all(values.filter(item => item.visible).map(item => imageFor(item).ready)),
    draw(ctx, view, values) {
      const active = new Set(values.map(item => item.data));
      if (images.size > MAX_UNDERLAYS * 2) for (const key of images.keys()) if (!active.has(key)) images.delete(key);
      for (const item of values) {
        if (!item.visible) continue;
        const image = imageFor(item).image;
        if (!image.complete || !image.naturalWidth) continue;
        ctx.save(); ctx.globalAlpha *= item.opacity;
        ctx.translate(view.panX + item.x * view.scale, view.panY + item.y * view.scale);
        ctx.rotate(item.rotation * Math.PI / 180);
        if (item.flipX) ctx.scale(-1, 1);
        ctx.drawImage(image, 0, 0, item.width * view.scale, item.height * view.scale); ctx.restore();
      }
    },
    reset() { images.clear(); },
  };
}

export async function rasterizeUnderlay(file, pageNumber = 1) {
  if (!file || file.size > 32 * 1024 * 1024) throw new Error("Выберите PDF или изображение до 32 МБ");
  let source, pdf = null, pageCount = 1;
  if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
    const pdfjs = await import("./vendor/pdfjs-4.10.38/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-4.10.38/pdf.worker.min.mjs", import.meta.url).href;
    pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false,
      cMapUrl: new URL("./vendor/pdfjs-4.10.38/cmaps/", import.meta.url).href, cMapPacked: true,
      standardFontDataUrl: new URL("./vendor/pdfjs-4.10.38/standard_fonts/", import.meta.url).href,
      useWorkerFetch: false }).promise;
    try {
      pageCount = pdf.numPages;
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageCount) throw new Error(`В PDF ${pageCount} страниц`);
      const page = await pdf.getPage(pageNumber), natural = page.getViewport({ scale: 1 });
      const scale = Math.min(3, 3200 / Math.max(natural.width, natural.height));
      const viewport = page.getViewport({ scale });
      source = document.createElement("canvas"); source.width = Math.ceil(viewport.width); source.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: source.getContext("2d"), viewport, background: "#ffffff" }).promise;
    } finally { await pdf.destroy(); }
  } else {
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) throw new Error("Поддерживаются PDF, JPEG, PNG и WebP");
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  }
  try {
    const scale = Math.min(1, 3200 / Math.max(source.width, source.height));
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(source.width * scale)); canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext("2d"); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", .85);
    if (data.length > MAX_UNDERLAY_DATA) throw new Error("Изображение слишком большое. Выберите меньший участок или файл");
    return { data, width: canvas.width, height: canvas.height, pageCount };
  } finally { source.close?.(); }
}
