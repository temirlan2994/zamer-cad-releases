import { planAnnotationGeometry } from "./plan-annotations.js";
import { createVectorPdf } from "./vector-pdf.js";

export function areaSchedule(entities) {
  const rows = [];
  for (const entity of entities || []) {
    if (entity.type !== "area") continue;
    const geometry = planAnnotationGeometry(entity);
    if (!geometry) continue;
    let perimeter = 0;
    for (const ring of geometry.rings) for (let i = 0; i < ring.points.length; i++) {
      const a = ring.points[i], b = ring.points[(i + 1) % ring.points.length];
      perimeter += Math.hypot(b.x - a.x, b.y - a.y) / 1000;
    }
    rows.push({ id: entity.id, number: rows.length + 1, label: entity.label || `Помещение ${rows.length + 1}`, area: geometry.areaM2, perimeter });
  }
  return { rows, area: rows.reduce((sum, row) => sum + row.area, 0), perimeter: rows.reduce((sum, row) => sum + row.perimeter, 0) };
}
const decimal = value => value.toFixed(2).replace(".", ",");
const csvCell = value => `"${String(value).replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
export function areaScheduleCsv(schedule) {
  return "\uFEFF" + [["№", "Помещение", "Площадь, м²", "Периметр, м"],
    ...schedule.rows.map(row => [row.number, row.label, decimal(row.area), decimal(row.perimeter)]),
    ["", "Итого", decimal(schedule.area), decimal(schedule.perimeter)]].map(row => row.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
export async function areaSchedulePdf(schedule, name = "Ведомость площадей", vectorDocument = null) {
  const vector = vectorDocument || await createVectorPdf(), mm = 72 / 25.4;
  const count = Math.max(1, Math.ceil((schedule.rows.length + 1) / 30));
  for (let page = 0; page < count; page++) {
    const { ctx } = vector.addPage({ width: 210 * mm, height: 297 * mm });
    ctx.fillStyle = "#252b30"; ctx.strokeStyle = "#969da3"; ctx.lineWidth = .4;
    ctx.font = "bold 14px sans-serif"; ctx.fillText("Ведомость площадей", 42, 45);
    ctx.font = "10px sans-serif"; ctx.fillText(String(name).slice(0, 120), 42, 65, 510);
    const columns = [42, 72, 330, 440, 553];
    const row = (values, index, bold = false) => {
      const y = 95 + index * 21;
      ctx.font = `${bold ? "bold " : ""}9px sans-serif`;
      for (let i = 0; i < values.length; i++) ctx.fillText(String(values[i]), columns[i] + 4, y + 14, columns[i + 1] - columns[i] - 8);
      ctx.strokeRect(42, y, 511, 21);
      for (const x of columns.slice(1, -1)) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 21); ctx.stroke(); }
    };
    row(["№", "Помещение", "Площадь, м²", "Периметр, м"], 0, true);
    const values = [...schedule.rows.map(r => [r.number, r.label, decimal(r.area), decimal(r.perimeter)]), ["", "Итого", decimal(schedule.area), decimal(schedule.perimeter)]];
    values.slice(page * 30, page * 30 + 30).forEach((value, i) => row(value, i + 1, page * 30 + i === schedule.rows.length));
    ctx.font = "8px sans-serif"; ctx.fillText(`Лист ${page + 1} из ${count}`, 470, 805);
  }
  return vector.save();
}
