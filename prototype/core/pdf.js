import { PDF_PAPERS, normalizePlotWindow } from "./pdf-settings.js";
import { underlayCorners, underlayBounds, isUnderlay, drawingUnderlays } from "./underlays.js";
import { hatchBounds } from "./hatching.js";
import { dimensionStyleFor, dimensionArtworkStyleFor, dimensionMeasurementSettings, isStyledDimension } from "./dimension-style.js";
import { createVectorPdf } from "./vector-pdf.js";
import { normalizePlotSettings } from "./project-toolkit.js";
import { ANNOTATION_LINE_SPACING, annotationTextLines, annotationTextWidth, leaderAppearance, leaderElbowPoint, leaderFrameSize, leaderPlanPath, leaderTextHeight, textBlockLayout } from "./annotation-text.js";
import { arcGeometry, entityBounds, normalizeAnglePositive, transformBlockPoint } from "./geometry.js";
import { entitySize } from "./blocks.js";
import { angularDimensionGeometry, dimensionGeometry } from "./dimensions.js";
import { additionalDimensionArtwork, additionalDimensionKinds, angularDimensionArtwork, linearDimensionArtwork, radialDimensionArtwork } from "./dimension-artwork.js";
import { planAnnotationAnchors, planAnnotationGeometry, planZoneLabelHeight, planZoneLabelLines } from "./plan-annotations.js";
import { polylineBounds } from "./polyline.js";
import { isReusableBlock, reusableBlockBounds } from "./reusable-blocks.js";
import { formatProjectAngle, formatProjectLength, normalizeMeasurementSettings, projectUnit } from "./project-settings.js";

const PT_PER_MM = 72 / 25.4;
const A4 = { width: 210 * PT_PER_MM, height: 297 * PT_PER_MM };
const MARGIN = 30;
const PLOT_TOP = 106;
const PLOT_BOTTOM = 114;
const PLOT_INSET = 6;
const ink = "#1b2936";
const muted = "#4c5968";
const border = "#8c9aaa";
const fontFamily = 'Arial, "Noto Sans", sans-serif';
const mm = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const sheetDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });
const encoder = new TextEncoder();

function boundsOf(points) {
  const pointsInDrawing = points.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
  if (!pointsInDrawing.length) return null;
  return {
    minX: Math.min(...pointsInDrawing.map(({ x }) => x)),
    minY: Math.min(...pointsInDrawing.map(({ y }) => y)),
    maxX: Math.max(...pointsInDrawing.map(({ x }) => x)),
    maxY: Math.max(...pointsInDrawing.map(({ y }) => y)),
  };
}

function arcBounds(entity) {
  const arc = arcGeometry(entity.start, entity.through, entity.end);
  if (!arc) return boundsOf([entity.start, entity.through, entity.end]);
  const { center, radius, startAngle, endAngle, counterClockwise } = arc;
  const sign = counterClockwise ? 1 : -1;
  const sweep = normalizeAnglePositive((endAngle - startAngle) * sign);
  return boundsOf([entity.start, entity.through, entity.end, ...arcExtrema(center, radius, startAngle, sweep * sign)]);
}

function arcExtrema(center, radius, startAngle, sweep) {
  if (Math.abs(sweep) <= Number.EPSILON) return [];
  return [0, Math.PI / 2, Math.PI, Math.PI * 1.5]
    .filter((angle) => normalizeAnglePositive((angle - startAngle) * Math.sign(sweep)) <= Math.abs(sweep) + 1e-9)
    .map((angle) => ({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius }));
}

function textCorners(origin, left, top, right, bottom, rotation = 0) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => ({
    x: origin.x + x * cos - y * sin, y: origin.y + x * sin + y * cos,
  }));
}

function centeredTextCorners(origin, width, height, rotation) {
  return textCorners(origin, -width / 2, -height / 2, width / 2, height / 2, rotation);
}

function arrowPoints(point, ux, uy, size, style) {
  if (style.arrowType === "none") return [];
  if (style.arrowType === "tick") return [-1, 1].map(sign => ({ x: point.x + sign * (ux + uy) * size / 2, y: point.y + sign * (uy - ux) * size / 2 }));
  return [point, ...[-1, 1].map(sign => ({ x: point.x + ux * size + sign * -uy * size * .62, y: point.y + uy * size + sign * ux * size * .62 }))];
}

function dimensionPlotBounds(entity, textWidth, scaleFactor, measurementSettings) {
  const style = dimensionArtworkStyleFor(entity);
  measurementSettings = dimensionMeasurementSettings(measurementSettings, style);
  if (entity.dimensionKind === "angular") {
    const geometry = angularDimensionGeometry(entity);
    const art = angularDimensionArtwork(geometry, scaleFactor, entity.arcRadius, style);
    if (!art) return null;
    const { vertex, startAngle, sweep, measurement } = geometry;
    const text = formatProjectAngle(measurement, measurementSettings);
    const width = textWidth([text], art.textHeight, 700) + art.textHeight * 0.25;
    const size = style.arrowType || style.arrowSize ? Math.min(style.arrowSize || 9 * (scaleFactor || 1) / .085, art.radius * Math.abs(sweep) * .22) : 0;
    const sign = Math.sign(sweep);
    return boundsOf([vertex, art.firstLegEnd, art.secondLegEnd,
      ...arrowPoints(art.firstArcEnd, -Math.sin(startAngle) * sign, Math.cos(startAngle) * sign, size, style),
      ...arrowPoints(art.secondArcEnd, Math.sin(startAngle + sweep) * sign, -Math.cos(startAngle + sweep) * sign, size, style),
      ...arcExtrema(vertex, art.radius, startAngle, sweep),
      ...centeredTextCorners(art.label, width, art.textHeight * 1.25)]);
  }
  if (additionalDimensionKinds.includes(entity.dimensionKind)) {
    const art = additionalDimensionArtwork(entity, scaleFactor, style);
    if (!art) return null;
    const text = art.prefix + formatProjectLength(art.measurement, measurementSettings);
    const width = textWidth([text], art.textHeight, 700) + art.textHeight * 0.5;
    const extrema = art.arc ? arcExtrema(art.arc.center, art.arc.radius, art.arc.startAngle, art.arc.sweep) : [];
    return boundsOf([...art.paths.flat(), ...extrema, ...art.arrows.flatMap(({point,ux,uy}) => arrowPoints(point, ux, uy, art.arrowSize, style)), ...centeredTextCorners(art.label, width, art.textHeight * 1.28)]);
  }
  if (entity.dimensionKind === "radius" || entity.dimensionKind === "diameter") {
    const art = radialDimensionArtwork(entity, scaleFactor, style);
    if (!art) return null;
    const text = `${art.diameter ? "⌀" : "R"} ${formatProjectLength(art.measurement, measurementSettings)}`;
    const width = textWidth([text], art.textHeight, 700) + art.textHeight * 0.5;
    return boundsOf([art.start, art.end, ...arrowPoints(art.rim, art.ux * (art.inside ? -1 : 1), art.uy * (art.inside ? -1 : 1), art.arrowSize, style),
      ...(art.diameter ? arrowPoints(art.opposite, art.ux, art.uy, art.arrowSize, style) : []), ...centeredTextCorners(art.label, width, art.textHeight * 1.28)]);
  }
  const geometry = dimensionGeometry(entity);
  const art = linearDimensionArtwork(geometry, scaleFactor, style);
  if (!art) return null;
  const width = textWidth([formatProjectLength(geometry.measurement, measurementSettings)], art.textHeight, 700) + art.textHeight * 0.25;
  return boundsOf([art.start, art.end, art.lineStart, art.lineEnd, art.extensionStart, art.extensionEnd,
    ...arrowPoints(art.lineStart, art.ux, art.uy, art.arrowSize, style), ...arrowPoints(art.lineEnd, -art.ux, -art.uy, art.arrowSize, style),
    ...centeredTextCorners(art.label, width, art.textHeight * 1.25, art.rotation)]);
}

function entityPlotBounds(entity, textWidth, scaleFactor, zoneAnchors, measurementSettings) {
  if (isUnderlay(entity)) return entity.visible ? underlayBounds(entity) : null;
  if (entity.type === "hatch") return hatchBounds(entity);
  if (isReusableBlock(entity)) return reusableBlockBounds(entity);
  if (entity.type === "polyline") return polylineBounds(entity);
  if (entity.type === "area" || entity.type === "elevation") {
    const geometry = planAnnotationGeometry(entity);
    if (!geometry) return null;
    const { minX, minY, maxX, maxY } = geometry.bounds;
    const label = zoneAnchors.get(entity.id) || geometry.anchor;
    const lines = planZoneLabelLines(entity, geometry, measurementSettings);
    const size = planZoneLabelHeight(scaleFactor);
    const width = textWidth(lines, size, 700) + size * 1.2;
    const height = size * (1.7 + (lines.length - 1) * ANNOTATION_LINE_SPACING);
    return boundsOf([{ x: minX, y: minY }, { x: maxX, y: maxY }, ...centeredTextCorners(label, width, height)]);
  }
  if (entity.type === "arc") return arcBounds(entity);
  if (entity.type === "line" && entity.dimensionKind === "leader") {
    const height = leaderTextHeight(entity);
    const lines = annotationTextLines(entity.text);
    const appearance = leaderAppearance(entity);
    const frame = leaderFrameSize(height, textWidth(lines, height, 600), lines.length, appearance.frame);
    const center = { x: entity.x2, y: entity.y2 };
    const rect = { x: center.x - frame.width / 2, y: center.y - frame.height / 2, ...frame };
    const path = leaderPlanPath({ x: entity.x1, y: entity.y1 }, rect, appearance.line, height * 1.1, leaderElbowPoint(entity));
    return boundsOf([...path, ...centeredTextCorners(center, frame.width, frame.height)]);
  }
  if (entity.type === "line" && entity.layer === "dimensions") return dimensionPlotBounds(entity, textWidth, scaleFactor, measurementSettings);
  if (entity.type === "block") {
    const { width, height } = entitySize(entity);
    const block = { ...entity, rotation: entity.rotation || 0 };
    return boundsOf([
      transformBlockPoint(block, -width / 2, -height / 2),
      transformBlockPoint(block, width / 2, -height / 2),
      transformBlockPoint(block, width / 2, height / 2),
      transformBlockPoint(block, -width / 2, height / 2),
    ]);
  }
  if (entity.type === "text") {
    const layout = textBlockLayout(entity);
    const padding = layout.frame ? layout.height * 0.25 : 0;
    const width = Math.max(layout.width, textWidth(layout.lines, layout.height, 400));
    const minY = -layout.height - padding;
    const maxY = ((layout.lines.length - 1) * ANNOTATION_LINE_SPACING + 0.22) * layout.height + padding;
    const rotation = (entity.rotation || 0) * Math.PI / 180;
    return boundsOf(textCorners(entity, -padding, minY, width + padding, maxY, rotation));
  }
  const bounds = entityBounds(entity);
  if (entity.type !== "wall") return bounds;
  const halfWidth = (entity.width || 180) / 2;
  return {
    minX: bounds.minX - halfWidth, maxX: bounds.maxX + halfWidth,
    minY: bounds.minY - halfWidth, maxY: bounds.maxY + halfWidth,
  };
}

export function pdfPlotBounds(entities, textWidth = annotationTextWidth, scaleFactor, measurementSettings, underlays = []) {
  let combined = null;
  const zoneAnchors = planAnnotationAnchors(entities);
  for (const entity of entities) {
    const bounds = entityPlotBounds(entity, textWidth, scaleFactor, zoneAnchors, measurementSettings);
    if (!bounds || !Object.values(bounds).every(Number.isFinite)) continue;
    combined = combined ? {
      minX: Math.min(combined.minX, bounds.minX),
      minY: Math.min(combined.minY, bounds.minY),
      maxX: Math.max(combined.maxX, bounds.maxX),
      maxY: Math.max(combined.maxY, bounds.maxY),
    } : bounds;
  }
  for (const item of underlays.filter(item => item.visible)) for (const point of underlayCorners(item)) {
    combined = combined ? { minX: Math.min(combined.minX, point.x), minY: Math.min(combined.minY, point.y), maxX: Math.max(combined.maxX, point.x), maxY: Math.max(combined.maxY, point.y) }
      : { minX: point.x, minY: point.y, maxX: point.x, maxY: point.y };
  }
  return combined;
}

function pagePlotArea(page,options={}) {
  const settings=normalizePlotSettings(options),mm=PT_PER_MM;
  const left=settings.frame?20*mm:10*mm,right=settings.frame?5*mm:10*mm,top=settings.frame?5*mm:10*mm,bottom=settings.frame?5*mm:10*mm;
  const stamp = pdfStampBounds(page, settings);
  return {x:left,y:top,width:page.width-left-right,height:page.height-top-bottom-(stamp?stamp.height+2*mm:0)};
}

export function pdfFrameBounds(page, options) {
  if (!normalizePlotSettings(options).frame) return null;
  return { x: 20 * PT_PER_MM, y: 5 * PT_PER_MM,
    width: page.width - 25 * PT_PER_MM, height: page.height - 10 * PT_PER_MM };
}

export function pdfStampBounds(page, options) {
  const settings = normalizePlotSettings(options);
  if (!settings.stamp) return null;
  const frame = pdfFrameBounds(page, settings);
  const right = frame ? frame.x + frame.width : page.width - 10 * PT_PER_MM;
  const bottom = frame ? frame.y + frame.height : page.height - 10 * PT_PER_MM;
  const width = Math.min(140 * PT_PER_MM, frame?.width ?? page.width - 20 * PT_PER_MM);
  const height = 32 * PT_PER_MM;
  return { x: right - width, y: bottom - height, width, height };
}

function fitScale(area, width, height) {
  return Math.min((area.width - PLOT_INSET * 2) / width, (area.height - PLOT_INSET * 2) / height);
}

function plotPaper(options) {
  const [width, height] = PDF_PAPERS[normalizePlotSettings(options).paper];
  return { width: width * PT_PER_MM, height: height * PT_PER_MM };
}

export function pdfPlotLayout(bounds, scaleMode = "fit", options = {}) {
  const plotWidth = Math.max(10, (bounds?.maxX ?? 1000) - (bounds?.minX ?? 0));
  const plotHeight = Math.max(10, (bounds?.maxY ?? 1000) - (bounds?.minY ?? 0));
  const portraitPage = plotPaper(options);
  const portrait = pagePlotArea(portraitPage, options);
  const landscapePage = { width: portraitPage.height, height: portraitPage.width };
  const landscape = pagePlotArea(landscapePage, options);
  const portraitScale = fitScale(portrait, plotWidth, plotHeight);
  const landscapeScale = fitScale(landscape, plotWidth, plotHeight);
  const orientation = normalizePlotSettings(options).orientation;
  const useLandscape = orientation === "landscape" || (orientation === "auto" && landscapeScale > portraitScale * 1.02);
  const page = useLandscape ? landscapePage : portraitPage;
  const area = useLandscape ? landscape : portrait;
  const maximumScale = useLandscape ? landscapeScale : portraitScale;
  const requested = scaleMode === "fit" ? null : Number(scaleMode);
  if (requested !== null && !(requested > 0 && Number.isFinite(requested))) {
    throw new Error("Укажите масштаб листа");
  }
  const scale = requested === null ? Math.min(maximumScale, PT_PER_MM) : PT_PER_MM / requested;
  if (scale > maximumScale * (1 + 1e-9)) {
    throw new Error(`Чертёж не помещается на ${normalizePlotSettings(options).paper} в масштабе 1:${requested}. Включите разбиение, выберите меньший масштаб или «Вписать в лист».`);
  }
  const middleX = ((bounds?.minX ?? 0) + (bounds?.maxX ?? 1000)) / 2;
  const middleY = ((bounds?.minY ?? 0) + (bounds?.maxY ?? 1000)) / 2;
  return {
    page, area, ratio: PT_PER_MM / scale, fitted: requested === null,
    view: { scale, panX: area.x + area.width / 2 - middleX * scale, panY: area.y + area.height / 2 - middleY * scale },
  };
}

/** Exact-scale tiles share 10 mm of geometry at adjoining edges. */
export function pdfPlotSheets(bounds, scaleMode = "fit", options = {}) {
  const settings = normalizePlotSettings(options);
  if (!settings.tiled || scaleMode === "fit" || !bounds) return [pdfPlotLayout(bounds, scaleMode, settings)];
  const ratio = Number(scaleMode);
  if (!(ratio > 0 && Number.isFinite(ratio))) throw new Error("Укажите масштаб листа");
  const scale = PT_PER_MM / ratio;
  const width = Math.max(10, bounds.maxX - bounds.minX), height = Math.max(10, bounds.maxY - bounds.minY);
  function grid(orientation) {
    const layout = pdfPlotLayout(bounds, "fit", { ...settings, orientation });
    const spanX = (layout.area.width - PLOT_INSET * 2) / scale;
    const spanY = (layout.area.height - PLOT_INSET * 2) / scale;
    const overlap = 10 * PT_PER_MM / scale;
    const stepX = spanX - overlap, stepY = spanY - overlap;
    const columns = Math.max(1, Math.ceil((width - spanX - 1e-8) / stepX) + 1);
    const rows = Math.max(1, Math.ceil((height - spanY - 1e-8) / stepY) + 1);
    return { layout, spanX, spanY, stepX, stepY, columns, rows, count: columns * rows };
  }
  const portrait = grid("portrait"), landscape = grid("landscape");
  const chosen = settings.orientation === "landscape" ? landscape : settings.orientation === "portrait" ? portrait
    : landscape.count < portrait.count ? landscape : portrait;
  if (chosen.count > 100) throw new Error(`Получается ${chosen.count} листов. Уменьшите масштаб или выберите больший лист (максимум 100).`);
  const { layout, spanX, spanY, stepX, stepY, columns, rows } = chosen;
  const startX = (bounds.minX + bounds.maxX - (spanX + (columns - 1) * stepX)) / 2;
  const startY = (bounds.minY + bounds.maxY - (spanY + (rows - 1) * stepY)) / 2;
  return Array.from({ length: rows * columns }, (_, index) => {
    const column = index % columns, row = Math.floor(index / columns);
    const minX = startX + column * stepX, minY = startY + row * stepY;
    return { ...layout, ratio, fitted: false, row: row + 1, column: column + 1, rows, columns,
      world: { minX, minY, maxX: minX + spanX, maxY: minY + spanY },
      view: { scale, panX: layout.area.x + PLOT_INSET - minX * scale, panY: layout.area.y + PLOT_INSET - minY * scale } };
  });
}

export function paintPdfStamp(ctx,page,project,options,index,total,ratio) {
  const bounds = pdfStampBounds(page, options);
  if(!bounds)return;
  const { x, y, width, height } = bounds;
  ctx.save();ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.lineWidth=.35*PT_PER_MM;ctx.strokeRect(x,y,width,height);
  ctx.lineWidth=.18*PT_PER_MM;
  const first = 12 * PT_PER_MM, row = 10 * PT_PER_MM, col = width * .6;
  for(const offset of [first,first+row]){ctx.beginPath();ctx.moveTo(x,y+offset);ctx.lineTo(x+width,y+offset);ctx.stroke();}
  ctx.beginPath();ctx.moveTo(x+col,y+first);ctx.lineTo(x+col,y+height);
  ctx.moveTo(x+width*.8,y+first+row);ctx.lineTo(x+width*.8,y+height);ctx.stroke();
  const cell=(label,value,cx,cy,cw,ch)=>{
    ctx.font=`6px ${fontFamily}`;ctx.fillStyle=muted;ctx.fillText(label,cx+4,cy+8,cw-8);
    ctx.font=`8.5px ${fontFamily}`;ctx.fillStyle=ink;
    const lines=wrapLine(ctx,value,cw-8).slice(0,Math.max(1,Math.floor((ch-11)/10)));lines.forEach((text,i)=>ctx.fillText(text,cx+4,cy+19+i*10,cw-8));
  };
  cell('Объект / наименование',[options.stampProject,options.stampTitle].filter(Boolean).join(' · '),x,y,width,first);
  cell('Организация / заказчик',[options.stampCompany,options.stampClient].filter(Boolean).join(' · '),x,y+first,col,row);
  cell('Чертёж / этаж',[options.drawingNumber,options.stampFloor].filter(Boolean).join(' · '),x+col,y+first,width-col,row);
  cell('Выполнил / проверил',[options.designer,options.stampChecker].filter(Boolean).join(' / '),x,y+first+row,col,row);
  cell('Масштаб · лист',`1:${mm.format(ratio)} · ${index+1}/${total}`,x+col,y+first+row,width*.2,row);
  cell('Дата',options.stampDate,x+width*.8,y+first+row,width*.2,row);
  ctx.restore();
}

export function pdfScaleBar(scale) {
  const maximum = 102 / scale;
  const order = 10 ** Math.floor(Math.log10(maximum));
  const lengthMm = ([5, 2, 1].find((n) => n * order <= maximum) || 1) * order;
  return { lengthMm, lengthPt: lengthMm * scale };
}

function newPage(page, vector) { return vector.addPage(page); }

function pageHeader(ctx, page, title, subtitle = "") {
  ctx.fillStyle = ink;
  ctx.font = `bold 19px ${fontFamily}`;
  ctx.fillText(title, MARGIN, 43, page.width - MARGIN * 2);
  ctx.fillStyle = muted;
  ctx.font = `11px ${fontFamily}`;
  ctx.fillText(subtitle, MARGIN, 63, page.width - MARGIN * 2);
}

function pageFooter(ctx, page, index, total, revision, generatedAt, unit) {
  ctx.strokeStyle = border;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(MARGIN, page.height - 44);
  ctx.lineTo(page.width - MARGIN, page.height - 44);
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.font = `9px ${fontFamily}`;
  ctx.fillText(`Замер CAD · редакция ${revision} · ${generatedAt} · ${unit}`, MARGIN, page.height - 29, (page.width - MARGIN * 2) * .75);
  ctx.textAlign = "right";
  ctx.fillText(`Лист ${index} из ${total}`, page.width - MARGIN, page.height - 29);
  ctx.textAlign = "left";
}

function drawScaleBar(ctx, x, y, scale, measurementSettings) {
  const { lengthMm, lengthPt } = pdfScaleBar(scale);
  ctx.fillStyle = ink;
  ctx.fillRect(x, y, lengthPt / 2, 4);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.7;
  ctx.strokeRect(x, y, lengthPt, 4);
  ctx.font = `9px ${fontFamily}`;
  ctx.textBaseline = "bottom";
  ctx.fillText("0", x, y - 2);
  ctx.fillText(formatProjectLength(lengthMm, { ...measurementSettings, precision: 4 }), x + lengthPt + 4, y - 2);
  ctx.textBaseline = "alphabetic";
}

function wrapLine(ctx, value, width) {
  const parts = String(value || "").trim().split(/\s+/u).filter(Boolean);
  if (!parts.length) return [];
  const output = [];
  let line = "";
  for (const part of parts) {
    const next = line ? `${line} ${part}` : part;
    if (ctx.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) output.push(line);
    line = "";
    for (const char of part) {
      if (line && ctx.measureText(line + char).width > width) {
        output.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) output.push(line);
  return output;
}

function tablePages(ctx, details, project) {
  const entries = [
    ["Проект", project.name],
    ["Объект", details.site], ["Помещение", details.room], ["Дата выезда", details.visitDate],
    ["Исполнитель", details.operator], ["Уровень отсчёта", details.datum],
    ...details.records.map(({ label, detail }) => [label, detail]),
  ].filter(([, value]) => String(value ?? "").trim());
  if (entries.length <= 1) return [];
  const lineHeight = 14, top = 86, bottom = A4.height - 56;
  const linesPerPage = Math.floor((bottom - top) / lineHeight);
  const pages = [[]];
  for (const [label, value] of entries) {
    ctx.font = `bold 10px ${fontFamily}`;
    const titleLines = wrapLine(ctx, label, A4.width - 2 * MARGIN);
    ctx.font = `10px ${fontFamily}`;
    const valueLines = wrapLine(ctx, value, A4.width - 2 * MARGIN);
    if (pages.at(-1).length + titleLines.length + 1 > linesPerPage) pages.push([]);
    for (const line of [
      ...titleLines.map((text) => ({ text, title: true })),
      ...valueLines.map((text) => ({ text, title: false })),
      { text: "", title: false },
    ]) {
      if (pages.at(-1).length === linesPerPage) pages.push([]);
      pages.at(-1).push(line);
    }
  }
  return pages.filter((page) => page.some(({ text }) => text));
}

function drawTablePage(ctx, page, title, lines) {
  pageHeader(ctx, page, "Паспорт и ведомость замеров", title);
  for (const [index, { text, title: label }] of lines.entries()) {
    ctx.fillStyle = label ? ink : muted;
    ctx.font = `${label ? "bold " : ""}10px ${fontFamily}`;
    ctx.fillText(text, MARGIN, 86 + index * 14);
  }
}

async function drawPhotoPage(ctx, page, title, records) {
  pageHeader(ctx, page, "Фотографии с замера", title);
  const reserve = (page.height - 155) / 2;
  for (const [index, { label, photo }] of records.entries()) {
    const image = new Image();
    image.src = photo;
    try {
      await image.decode();
    } catch {
      throw new Error(`Не удалось прочитать фото «${label}». В PDF можно выгрузить план и ведомость без фотографий.`);
    }
    const y = 84 + index * reserve;
    ctx.fillStyle = ink;
    ctx.font = `bold 10px ${fontFamily}`;
    ctx.fillText(label, MARGIN, y, page.width - MARGIN * 2);
    const scale = Math.min((page.width - MARGIN * 2) / image.naturalWidth, (reserve - 22) / image.naturalHeight);
    ctx.drawImage(image, MARGIN, y + 8, image.naturalWidth * scale, image.naturalHeight * scale);
  }
}

async function capturePage(canvas) {
  // Release the event loop between tiles; the editor camera is already restored.
  await new Promise(resolve => setTimeout(resolve, 0));
  return canvas.vectorPage;
}

export function pdfFromJpegPages(pages) {
  if (!pages.length) throw new RangeError("PDF needs at least one page");
  const chunks = [];
  const offsets = [0];
  let total = 0;
  const write = (part) => {
    const chunk = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(chunk);
    total += chunk.byteLength;
  };
  function object(body, stream = null) {
    offsets.push(total);
    write(`${offsets.length - 1} 0 obj\n${body}`);
    if (stream !== null) {
      write("\nstream\n");
      write(stream);
      write("\nendstream");
    }
    write("\nendobj\n");
  }
  write("%PDF-1.4\n");
  write(Uint8Array.of(37, 226, 227, 207, 211, 10));
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  for (const [index, page] of pages.entries()) {
    const width = page.width.toFixed(5), height = page.height.toFixed(5);
    const imageId = 4 + index * 3, contentId = imageId + 1;
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Plan ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    object(`<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.byteLength} >>`, page.bytes);
    const commands = encoder.encode(`q\n${width} 0 0 ${height} 0 0 cm\n/Plan Do\nQ\n`);
    object(`<< /Length ${commands.byteLength} >>`, commands);
  }
  const xref = total;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) write(`${String(offset).padStart(10, "0")} 00000 n \n`);
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

export async function buildPlotPdf(project, entities, details, options, renderPlot) {
  await options.prepare?.();
  options={...options,...normalizePlotSettings(options)};
  entities = entities.map(entity => isStyledDimension(entity) ? { ...entity, dimensionStyle: dimensionStyleFor(entity, project.dimensionStyle) } : entity);
  const measurementSettings = normalizeMeasurementSettings(project.measurementSettings);
  const unit = projectUnit(measurementSettings).label;
  const vector = options.vectorDocument || await createVectorPdf();
  const probe = vector.measureContext();
  const textWidth = (lines, height, weight) => {
    probe.font = `${weight} ${height}px Inter, Arial, sans-serif`;
    return lines.reduce((width, line) => Math.max(width, probe.measureText(line).width), height * 0.8);
  };
  const bounds = options.area === "window" ? normalizePlotWindow(options.window) : pdfPlotBounds(entities,textWidth,project.annotationScale,measurementSettings,options.underlays ?? drawingUnderlays(project));
  if(options.area === "window" && !bounds)throw new Error("Выделите участок чертежа рамкой");
  const anchors = planAnnotationAnchors(entities);
  const extents = entities.map(entity => ({ entity, bounds: entityPlotBounds(entity, textWidth, project.annotationScale, anchors, measurementSettings) }));
  const layouts = pdfPlotSheets(bounds, options.scale || measurementSettings.printScale, options);
  const title = project.name || "Замер";
  const room = [details.site, details.room, details.visitDate].filter(Boolean).join(" · ");
  const revision = details.revision ?? project.revision ?? "—";
  const savedTime = Date.parse(project.savedAt);
  const generatedAt = sheetDate.format(Number.isFinite(savedTime) ? savedTime : Date.now());
  const readings = options.table ? tablePages(probe, details, project) : [];
  const photos = options.photos ? details.records.filter(({ photo }) => /^data:image\/(jpeg|png|webp);base64,/u.test(photo || "")) : [];
  const total = layouts.length + readings.length + Math.ceil(photos.length / 2);
  const pages = [];
  for (const layout of layouts) {
    const { page, area, view, ratio, fitted } = layout;
    const image = newPage(page, vector); const { ctx } = image;
    const frame = pdfFrameBounds(page, options);
    if(frame) {
      ctx.save();ctx.strokeStyle=ink;ctx.lineWidth=.5*PT_PER_MM;ctx.setLineDash([]);
      ctx.strokeRect(frame.x,frame.y,frame.width,frame.height);ctx.restore();
    }
    if (bounds) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(area.x,area.y,area.width,area.height);
      ctx.clip();
      if(options.area === "window") {
        ctx.beginPath();ctx.rect(bounds.minX*view.scale+view.panX,bounds.minY*view.scale+view.panY,(bounds.maxX-bounds.minX)*view.scale,(bounds.maxY-bounds.minY)*view.scale);ctx.clip();
      }
      const world = layout.world || (options.area === "window" ? bounds : null);
      const visible = world ? extents.filter(({entity,bounds}) => entity.type === "area" || entity.type === "elevation" || !bounds ||
        bounds.maxX >= world.minX && bounds.minX <= world.maxX && bounds.maxY >= world.minY && bounds.minY <= world.maxY).map(({entity})=>entity) : entities;
      renderPlot(ctx, view, visible, project.annotationScale, measurementSettings);
      ctx.restore();
    } else {
      ctx.textAlign = "center";
      ctx.fillText("На листе нет геометрии", page.width / 2, area.y + area.height / 2);
      ctx.textAlign = "left";
    }
    if (layout.world) {
      const left = area.x + PLOT_INSET, right = area.x + area.width - PLOT_INSET;
      const top = area.y + PLOT_INSET, bottom = area.y + area.height - PLOT_INSET;
      ctx.strokeStyle = muted; ctx.lineWidth = .5;
      for (const [x, y, dx, dy] of [[left, top, -1, -1], [right, top, 1, -1], [left, bottom, -1, 1], [right, bottom, 1, 1]]) {
        ctx.beginPath(); ctx.moveTo(x + dx * 2, y); ctx.lineTo(x + dx * 10, y); ctx.moveTo(x, y + dy * 2); ctx.lineTo(x, y + dy * 10); ctx.stroke();
      }
    }
    paintPdfStamp(ctx,page,project,options,pages.length,total,ratio);
    pages.push(await capturePage(image.canvas, page));
  }
  for (const lines of readings) {
    const sheet = newPage(A4, vector);
    drawTablePage(sheet.ctx, A4, title, lines);
    pageFooter(sheet.ctx, A4, pages.length + 1, total, revision, generatedAt, unit);
    pages.push(await capturePage(sheet.canvas, A4));
  }
  for (let index = 0; index < photos.length; index += 2) {
    const sheet = newPage(A4, vector);
    await drawPhotoPage(sheet.ctx, A4, title, photos.slice(index, index + 2));
    pageFooter(sheet.ctx, A4, pages.length + 1, total, revision, generatedAt, unit);
    pages.push(await capturePage(sheet.canvas, A4));
  }
  return vector.save();
}
