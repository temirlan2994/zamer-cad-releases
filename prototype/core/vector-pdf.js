// A small Canvas 2D target for PDF paths and embedded Unicode TrueType text.
// Geometry stays vector; only explicit drawImage calls become raster resources.
const encoder = new TextEncoder();
const number = (value) => {
  if (!Number.isFinite(value)) throw new Error("Некорректная координата PDF");
  return String(Number(value.toFixed(6)));
};
const hex = (value) => value.toString(16).toUpperCase().padStart(4, "0");
const multiply = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const transform = (m, x, y) => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
});
const identity = () => [1, 0, 0, 1, 0, 0];
const defaults = () => ({
  matrix: identity(),
  fillStyle: "#000000",
  strokeStyle: "#000000",
  lineWidth: 1,
  lineCap: "butt",
  lineJoin: "miter",
  miterLimit: 10,
  lineDash: [],
  lineDashOffset: 0,
  globalAlpha: 1,
  font: "10px sans-serif",
  textAlign: "start",
  textBaseline: "alphabetic",
});
function color(value) {
  const text = String(value);
  let match = text.match(/^#([a-f\d]{3,8})$/i);
  if (match) {
    let h = match[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    return [0, 2, 4]
      .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1);
  }
  match = text.match(/^rgba?\(([^)]+)\)$/i);
  if (match) {
    const parts = match[1]
      .split(/[,\s/]+/)
      .filter(Boolean)
      .map(Number);
    return parts
      .slice(0, 3)
      .map((v) => v / 255)
      .concat(parts[3] ?? 1);
  }
  return (
    { white: [1, 1, 1, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] }[
      text
    ] || [0, 0, 0, 1]
  );
}

export class TrueTypeFont {
  constructor(input, name) {
    this.bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    this.name = name;
    const view = new DataView(
      this.bytes.buffer,
      this.bytes.byteOffset,
      this.bytes.byteLength,
    );
    this.view = view;
    const tables = new Map();
    for (let i = 0; i < view.getUint16(4); i++) {
      const p = 12 + i * 16;
      const tag = String.fromCharCode(...this.bytes.subarray(p, p + 4));
      tables.set(tag, view.getUint32(p + 8));
    }
    this.tables = tables;
    const head = tables.get("head"),
      hhea = tables.get("hhea");
    this.units = view.getUint16(head + 18);
    this.metrics = view.getUint16(hhea + 34);
    this.ascent = view.getInt16(hhea + 4) / this.units;
    this.descent = view.getInt16(hhea + 6) / this.units;
    this.bbox = [36, 38, 40, 42].map(
      (offset) => (view.getInt16(head + offset) * 1000) / this.units,
    );
    const cmap = tables.get("cmap");
    const subtables = [];
    for (let i = 0; i < view.getUint16(cmap + 2); i++) {
      const p = cmap + 4 + i * 8,
        offset = cmap + view.getUint32(p + 4);
      if ([0, 3].includes(view.getUint16(p)))
        subtables.push({ offset, format: view.getUint16(offset) });
    }
    this.cmap =
      subtables.find((table) => table.format === 12) ||
      subtables.find((table) => table.format === 4);
    if (!this.cmap) throw new Error("Шрифт PDF не содержит Unicode");
    this.used = new Map();
    this.glyphCache = new Map();
    this.widthCache = new Map();
  }
  glyph(code) {
    if (!this.glyphCache.has(code))
      this.glyphCache.set(code, this.lookupGlyph(code));
    return this.glyphCache.get(code);
  }
  lookupGlyph(code) {
    const v = this.view,
      o = this.cmap.offset;
    if (this.cmap.format === 12) {
      let low = 0,
        high = v.getUint32(o + 12) - 1;
      while (low <= high) {
        const mid = (low + high) >> 1,
          p = o + 16 + mid * 12,
          start = v.getUint32(p),
          end = v.getUint32(p + 4);
        if (code < start) high = mid - 1;
        else if (code > end) low = mid + 1;
        else return v.getUint32(p + 8) + code - start;
      }
      return 0;
    }
    if (code > 65535) return 0;
    const count = v.getUint16(o + 6) / 2;
    const end = o + 14,
      start = end + count * 2 + 2,
      delta = start + count * 2,
      range = delta + count * 2;
    for (let i = 0; i < count; i++) {
      if (code > v.getUint16(end + i * 2)) continue;
      if (code < v.getUint16(start + i * 2)) return 0;
      const r = v.getUint16(range + i * 2),
        d = v.getInt16(delta + i * 2);
      if (!r) return (code + d) & 65535;
      const g = v.getUint16(
        range + i * 2 + r + (code - v.getUint16(start + i * 2)) * 2,
      );
      return g ? (g + d) & 65535 : 0;
    }
    return 0;
  }
  width(glyph) {
    return (
      (this.view.getUint16(
        this.tables.get("hmtx") + Math.min(glyph, this.metrics - 1) * 4,
      ) *
        1000) /
      this.units
    );
  }
  measure(text, size) {
    text = String(text);
    if (!this.widthCache.has(text)) {
      if (this.widthCache.size >= 4096) this.widthCache.clear();
      this.widthCache.set(
        text,
        [...text].reduce(
          (sum, char) => sum + this.width(this.glyph(char.codePointAt(0))),
          0,
        ),
      );
    }
    return (this.widthCache.get(text) * size) / 1000;
  }

  encode(text) {
    return [...String(text)]
      .map((char) => {
        let item = this.used.get(char);
        if (!item) {
          item = {
            cid: this.used.size + 1,
            glyph: this.glyph(char.codePointAt(0)),
          };
          if (item.cid > 65535)
            throw new Error("Слишком много разных символов в PDF");
          this.used.set(char, item);
        }
        return hex(item.cid);
      })
      .join("");
  }
}

export class VectorCanvas {
  constructor(document, page) {
    this.document = document;
    this.page = page;
    this.state = defaults();
    this.stack = [];
    this.path = [];
    this.current = null;
    this.canvas = { width: page.width, height: page.height, vectorPage: page };
  }
  emit(command) {
    this.page.commands.push(command);
  }
  save() {
    this.stack.push({
      ...this.state,
      matrix: [...this.state.matrix],
      lineDash: [...this.state.lineDash],
    });
    this.emit("q");
  }
  restore() {
    if (!this.stack.length) return;
    this.state = this.stack.pop();
    this.emit("Q");
  }
  setTransform(...values) {
    const m = typeof values[0] === "object" ? values[0] : null;
    this.state.matrix = m ? [m.a, m.b, m.c, m.d, m.e, m.f] : values;
  }
  transform(...values) {
    this.state.matrix = multiply(this.state.matrix, values);
  }
  translate(x, y) {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x, y) {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(angle) {
    this.transform(
      Math.cos(angle),
      Math.sin(angle),
      -Math.sin(angle),
      Math.cos(angle),
      0,
      0,
    );
  }
  setLineDash(value) {
    this.state.lineDash = [...value];
  }
  getLineDash() {
    return [...this.state.lineDash];
  }
  beginPath() {
    this.path = [];
    this.current = null;
  }
  moveTo(x, y) {
    const p = transform(this.state.matrix, x, y);
    this.path.push(`${number(p.x)} ${number(p.y)} m`);
    this.current = p;
    this.subpath = p;
  }
  lineTo(x, y) {
    if (!this.current) return this.moveTo(x, y);
    const p = transform(this.state.matrix, x, y);
    this.path.push(`${number(p.x)} ${number(p.y)} l`);
    this.current = p;
  }
  bezierCurveTo(a, b, c, d, x, y) {
    const points = [
      transform(this.state.matrix, a, b),
      transform(this.state.matrix, c, d),
      transform(this.state.matrix, x, y),
    ];
    this.path.push(
      points.map((p) => `${number(p.x)} ${number(p.y)}`).join(" ") + " c",
    );
    this.current = points[2];
  }
  closePath() {
    if (this.current) {
      this.path.push("h");
      this.current = this.subpath;
    }
  }
  rect(x, y, w, h) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }
  arc(x, y, r, start, end, ccw = false) {
    if (r < 0) throw new Error("Отрицательный радиус PDF");
    let sweep = end - start;
    const tau = Math.PI * 2;
    if (!ccw && sweep >= tau) sweep = tau;
    else if (ccw && sweep <= -tau) sweep = -tau;
    else if (ccw) {
      while (sweep > 0) sweep -= tau;
    } else {
      while (sweep < 0) sweep += tau;
    }
    const first = { x: x + r * Math.cos(start), y: y + r * Math.sin(start) };
    this.lineTo(first.x, first.y);
    const steps = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
    for (let i = 0; i < steps; i++) {
      const a = start + (sweep * i) / steps,
        b = start + (sweep * (i + 1)) / steps,
        k = (4 / 3) * Math.tan((b - a) / 4);
      this.bezierCurveTo(
        x + r * (Math.cos(a) - k * Math.sin(a)),
        y + r * (Math.sin(a) + k * Math.cos(a)),
        x + r * (Math.cos(b) + k * Math.sin(b)),
        y + r * (Math.sin(b) - k * Math.cos(b)),
        x + r * Math.cos(b),
        y + r * Math.sin(b),
      );
    }
  }
  arcTo(x1, y1, x2, y2, r) {
    if (!this.current) return this.moveTo(x1, y1);
    const m = this.state.matrix,
      det = m[0] * m[3] - m[1] * m[2];
    if (!det || r === 0) return this.lineTo(x1, y1);
    const px = this.current.x - m[4],
      py = this.current.y - m[5],
      x = (m[3] * px - m[2] * py) / det,
      y = (-m[1] * px + m[0] * py) / det;
    const a = Math.hypot(x - x1, y - y1),
      b = Math.hypot(x2 - x1, y2 - y1);
    if (!a || !b) return this.lineTo(x1, y1);
    const u = { x: (x - x1) / a, y: (y - y1) / a },
      v = { x: (x2 - x1) / b, y: (y2 - y1) / b },
      dot = Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y));
    if (Math.abs(dot) > 1 - 1e-10) return this.lineTo(x1, y1);
    const angle = Math.acos(dot),
      length = r / Math.tan(angle / 2),
      bisector = Math.hypot(u.x + v.x, u.y + v.y),
      centerDistance = r / Math.sin(angle / 2);
    const cx = x1 + ((u.x + v.x) / bisector) * centerDistance,
      cy = y1 + ((u.y + v.y) / bisector) * centerDistance;
    const first = { x: x1 + u.x * length, y: y1 + u.y * length },
      last = { x: x1 + v.x * length, y: y1 + v.y * length };
    this.lineTo(first.x, first.y);
    this.arc(
      cx,
      cy,
      r,
      Math.atan2(first.y - cy, first.x - cx),
      Math.atan2(last.y - cy, last.x - cx),
      u.x * v.y - u.y * v.x > 0,
    );
  }
  paint(stroke) {
    const s = this.state,
      c = color(stroke ? s.strokeStyle : s.fillStyle),
      alpha = Math.max(0, Math.min(1, s.globalAlpha * c[3]));
    this.emit(
      `/${this.document.opacity(alpha)} gs\n${c.slice(0, 3).map(number).join(" ")} ${stroke ? "RG" : "rg"}`,
    );
    if (stroke) {
      const scale = Math.sqrt(
        Math.abs(s.matrix[0] * s.matrix[3] - s.matrix[1] * s.matrix[2]),
      );
      this.emit(
        `${number(s.lineWidth * scale)} w\n${{ butt: 0, round: 1, square: 2 }[s.lineCap] || 0} J\n${{ miter: 0, round: 1, bevel: 2 }[s.lineJoin] || 0} j\n${number(s.miterLimit)} M\n[${s.lineDash.map((v) => number(v * scale)).join(" ")}] ${number(s.lineDashOffset * scale)} d`,
      );
    }
  }
  stroke() {
    this.paint(true);
    this.emit(this.path.join("\n") + "\nS");
  }
  fill(rule) {
    this.paint(false);
    this.emit(this.path.join("\n") + (rule === "evenodd" ? "\nf*" : "\nf"));
  }
  clip(rule) {
    this.emit(this.path.join("\n") + (rule === "evenodd" ? "\nW* n" : "\nW n"));
  }
  fillRect(x, y, w, h) {
    const saved = [this.path, this.current, this.subpath];
    this.beginPath();
    this.rect(x, y, w, h);
    this.fill();
    [this.path, this.current, this.subpath] = saved;
  }
  strokeRect(x, y, w, h) {
    const saved = [this.path, this.current, this.subpath];
    this.beginPath();
    this.rect(x, y, w, h);
    this.stroke();
    [this.path, this.current, this.subpath] = saved;
  }
  clearRect(x, y, w, h) {
    const fill = this.fillStyle;
    this.fillStyle = "#ffffff";
    this.fillRect(x, y, w, h);
    this.fillStyle = fill;
  }
  fontInfo() {
    const size = Number(this.font.match(/([\d.]+)px/)?.[1] || 10);
    const bold = /\b(bold|[6-9]00)\b/.test(this.font);
    return {
      font: this.document.fonts[bold ? 1 : 0],
      size,
      name: bold ? "F2" : "F1",
    };
  }
  measureText(text) {
    const { font, size } = this.fontInfo();
    return {
      width: this.document.measure(text, font, size),
      actualBoundingBoxAscent: font.ascent * size,
      actualBoundingBoxDescent: -font.descent * size,
    };
  }
  text(text, x, y, maxWidth, stroke) {
    text = String(text).replace(/[\r\n\t]/g, " ");
    const { font, size, name } = this.fontInfo();
    if (size <= 0) return;
    const width = this.document.measure(text, font, size);
    const factor =
      Number.isFinite(maxWidth) && maxWidth > 0 && width > maxWidth
        ? maxWidth / width
        : 1;
    if (["center"].includes(this.textAlign)) x -= (width * factor) / 2;
    else if (["right", "end"].includes(this.textAlign)) x -= width * factor;
    if (this.textBaseline === "top") y += font.ascent * size;
    else if (this.textBaseline === "hanging") y += font.ascent * size * 0.8;
    else if (this.textBaseline === "middle")
      y += ((font.ascent + font.descent) * size) / 2;
    else if (["bottom", "ideographic"].includes(this.textBaseline))
      y += font.descent * size;
    const m = this.state.matrix,
      p = transform(m, x, y);
    this.paint(stroke);
    let advance = 0;
    for (const run of this.document.runs(text, font)) {
      const origin = transform(m, x + advance * factor, y);
      this.emit(
        `BT /${run.name} ${number(size)} Tf ${stroke ? 1 : 0} Tr\n${[m[0] * factor, m[1] * factor, -m[2], -m[3], origin.x, origin.y].map(number).join(" ")} Tm\n<${run.font.encode(run.text)}> Tj ET`,
      );
      advance += run.font.measure(run.text, size);
    }
  }
  fillText(text, x, y, maxWidth) {
    this.text(text, x, y, maxWidth, false);
  }
  strokeText(text, x, y, maxWidth) {
    this.text(text, x, y, maxWidth, true);
  }
  drawImage(image, x, y, w, h) {
    const index = this.page.images.length;
    this.page.images.push(image);
    const matrix = multiply(this.state.matrix, [w, 0, 0, -h, x, y + h]);
    this.paint(false);
    this.emit(`q ${matrix.map(number).join(" ")} cm /Im${index} Do Q`);
  }
}
for (const property of Object.keys(defaults()).filter(
  (key) => key !== "matrix",
))
  Object.defineProperty(VectorCanvas.prototype, property, {
    get() {
      return this.state[property];
    },
    set(value) {
      this.state[property] = value;
    },
  });

async function compress(bytes) {
  if (typeof CompressionStream === "undefined") return { bytes, filter: "" };
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  return {
    bytes: new Uint8Array(await new Response(stream).arrayBuffer()),
    filter: "/Filter /FlateDecode ",
  };
}
class PdfObjects {
  constructor() {
    this.values = [];
  }
  reserve() {
    this.values.push(null);
    return this.values.length;
  }
  add(value, bytes) {
    const id = this.reserve();
    this.set(id, value, bytes);
    return id;
  }
  set(id, value, bytes) {
    this.values[id - 1] = { value, bytes };
  }
  async stream(bytes, extra = "") {
    const compressed = await compress(bytes);
    return this.add(
      `<< ${extra} ${compressed.filter}/Length ${compressed.bytes.length} >>`,
      compressed.bytes,
    );
  }
  blob(root) {
    const chunks = [],
      offsets = [0];
    let count = 0;
    const write = (data) => {
      const bytes = typeof data === "string" ? encoder.encode(data) : data;
      chunks.push(bytes);
      count += bytes.length;
    };
    write("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n");
    this.values.forEach(({ value, bytes }, index) => {
      offsets.push(count);
      write(`${index + 1} 0 obj\n${value}`);
      if (bytes) {
        write("\nstream\n");
        write(bytes);
        write("\nendstream");
      }
      write("\nendobj\n");
    });
    const start = count;
    write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    offsets
      .slice(1)
      .forEach((offset) =>
        write(`${String(offset).padStart(10, "0")} 00000 n \n`),
      );
    write(
      `trailer\n<< /Size ${offsets.length} /Root ${root} 0 R >>\nstartxref\n${start}\n%%EOF\n`,
    );
    return new Blob(chunks, { type: "application/pdf" });
  }
}
async function writeFont(objects, font) {
  const file = await objects.stream(
    font.bytes,
    `/Length1 ${font.bytes.length}`,
  );
  const descriptor = objects.add(
    `<< /Type /FontDescriptor /FontName /${font.name} /Flags 32 /FontBBox [${font.bbox.map(number).join(" ")}] /ItalicAngle 0 /Ascent ${number(font.ascent * 1000)} /Descent ${number(font.descent * 1000)} /CapHeight ${number(font.ascent * 1000)} /StemV 80 /FontFile2 ${file} 0 R >>`,
  );
  const map = new Uint8Array((font.used.size + 1) * 2),
    view = new DataView(map.buffer);
  const widths = [],
    unicode = [];
  for (const [char, { cid, glyph }] of font.used) {
    view.setUint16(cid * 2, glyph);
    widths.push(number(font.width(glyph)));
    let text = "";
    for (let i = 0; i < char.length; i++) text += hex(char.charCodeAt(i));
    unicode.push(`<${hex(cid)}> <${text}>`);
  }
  const gid = await objects.stream(map);
  const descendant = objects.add(
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /CIDToGIDMap ${gid} 0 R /DW 1000 /W [1 [${widths.join(" ")}]] >>`,
  );
  let mapping =
    "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n";
  for (let i = 0; i < unicode.length; i += 100) {
    const group = unicode.slice(i, i + 100);
    mapping += `${group.length} beginbfchar\n${group.join("\n")}\nendbfchar\n`;
  }
  mapping +=
    "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n";
  const cmap = await objects.stream(encoder.encode(mapping));
  return objects.add(
    `<< /Type /Font /Subtype /Type0 /BaseFont /${font.name} /Encoding /Identity-H /DescendantFonts [${descendant} 0 R] /ToUnicode ${cmap} 0 R >>`,
  );
}

export class VectorPdf {
  constructor(regular, bold, fallback = regular) {
    this.fonts = [
      new TrueTypeFont(regular, "DejaVuSans"),
      new TrueTypeFont(bold, "DejaVuSans-Bold"),
      new TrueTypeFont(fallback, "DejaVuSansMono"),
    ];
    this.pages = [];
    this.alphas = new Map();
  }
  runs(text, preferred) {
    const runs = [];
    for (const char of String(text).replace(/[\r\n\t]/g, " ")) {
      const font = preferred.glyph(char.codePointAt(0))
        ? preferred
        : this.fonts.find((font) => font.glyph(char.codePointAt(0)));
      if (!font) throw new Error(`Шрифт PDF не поддерживает символ «${char}»`);
      const last = runs.at(-1);
      if (last?.font === font) last.text += char;
      else
        runs.push({
          font,
          name: `F${this.fonts.indexOf(font) + 1}`,
          text: char,
        });
    }
    return runs;
  }
  measure(text, font, size) {
    return this.runs(text, font).reduce(
      (sum, run) => sum + run.font.measure(run.text, size),
      0,
    );
  }
  opacity(alpha) {
    const key = number(alpha);
    if (!this.alphas.has(key)) this.alphas.set(key, `G${this.alphas.size}`);
    return this.alphas.get(key);
  }
  addPage(page) {
    const record = {
      ...page,
      commands: [`1 0 0 -1 0 ${number(page.height)} cm`],
      images: [],
    };
    this.pages.push(record);
    const ctx = new VectorCanvas(this, record);
    return { ctx, canvas: ctx.canvas };
  }
  measureContext() {
    return new VectorCanvas(this, {
      width: 1,
      height: 1,
      commands: [],
      images: [],
    });
  }
  async save() {
    if (!this.pages.length) throw new Error("Нет листов PDF");
    const objects = new PdfObjects(),
      root = objects.reserve(),
      pagesId = objects.reserve();
    const fonts = [];
    for (const font of this.fonts)
      fonts.push(font.used.size ? await writeFont(objects, font) : null);
    const gs = [];
    for (const [alpha, name] of this.alphas)
      gs.push(
        `/${name} ${objects.add(`<< /Type /ExtGState /ca ${alpha} /CA ${alpha} >>`)} 0 R`,
      );
    const pages = [];
    for (const page of this.pages) {
      const images = [];
      for (const [index, image] of page.images.entries()) {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        const ctx = canvas.getContext("2d", { alpha: false });
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0);
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.9),
        );
        if (!blob) throw new Error("Не удалось встроить фотографию PDF");
        const data = new Uint8Array(await blob.arrayBuffer());
        const id = objects.add(
          `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>`,
          data,
        );
        images.push(`/Im${index} ${id} 0 R`);
        canvas.width = canvas.height = 1;
      }
      const content = await objects.stream(
        encoder.encode(page.commands.join("\n")),
      );
      pages.push(
        objects.add(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${number(page.width)} ${number(page.height)}] /Resources << /Font << ${fonts.flatMap((id, index) => (id ? [`/F${index + 1} ${id} 0 R`] : [])).join(" ")} >> /ExtGState << ${gs.join(" ")} >> /XObject << ${images.join(" ")} >> >> /Contents ${content} 0 R >>`,
        ),
      );
    }
    objects.set(root, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    objects.set(
      pagesId,
      `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((id) => `${id} 0 R`).join(" ")}] >>`,
    );
    return objects.blob(root);
  }
}
let fontFiles;
export async function createVectorPdf() {
  fontFiles ??= Promise.all(
    ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSansMono.ttf"].map(
      async (name) => {
        const response = await fetch(
          new URL(`./fonts/${name}`, import.meta.url),
        );
        if (!response.ok) throw new Error("Не удалось загрузить шрифт PDF");
        return new Uint8Array(await response.arrayBuffer());
      },
    ),
  ).catch((error) => {
    fontFiles = null;
    throw error;
  });
  const [regular, bold, fallback] = await fontFiles;
  return new VectorPdf(regular, bold, fallback);
}
