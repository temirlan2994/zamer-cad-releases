import { buildPlotPdf } from "./pdf.js";
import { createVectorPdf } from "./vector-pdf.js";
let fontsReady;
function previewFonts() {
  return (fontsReady ||= Promise.all(
    [
      ["DejaVuSans.ttf", "400"],
      ["DejaVuSans-Bold.ttf", "700"],
    ].map(async ([file, weight]) => {
      const font = new FontFace(
        "ZamerPdfPreview",
        `url("${new URL("./fonts/" + file, import.meta.url)}")`,
        { weight },
      );
      await font.load();
      document.fonts.add(font);
    }),
  ));
}
function canvasProxy(context, page) {
  const canvas = { width: page.width, height: page.height, vectorPage: page };
  return new Proxy(context, {
    get(target, key) {
      if (key === "canvas") return canvas;
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    },
    set(target, key, value) {
      target[key] =
        key === "font"
          ? String(value).replace(/(px)\s+.+$/, "$1 ZamerPdfPreview")
          : value;
      return true;
    },
  });
}
export async function buildPdfPreview({
  project,
  entities,
  details,
  options,
  renderPlot,
  pageIndex = 0,
  width = 600,
  height = 600,
  signal,
}) {
  await previewFonts();
  const vector = await createVectorPdf();
  const pages = [],
    selectedContexts = new WeakSet();
  let bitmap = null;
  const adapter = {
    measureContext: () => vector.measureContext(),
    addPage(page) {
      if (signal?.aborted)
        throw new DOMException("Предпросмотр отменён", "AbortError");
      const index = pages.push(page) - 1;
      if (index !== pageIndex) return vector.addPage(page);
      const scale = Math.min(
          Math.max(80, width - 24) / page.width,
          Math.max(80, height - 24) / page.height,
        ),
        dpr = Math.min(devicePixelRatio || 1, 2);
      bitmap = document.createElement("canvas");
      bitmap.width = Math.ceil(page.width * scale * dpr);
      bitmap.height = Math.ceil(page.height * scale * dpr);
      const context = bitmap.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, bitmap.width, bitmap.height);
      context.scale(scale * dpr, scale * dpr);
      const ctx = canvasProxy(context, page);
      selectedContexts.add(ctx);
      return { ctx, canvas: ctx.canvas };
    },
    save: () => ({ pages, canvas: bitmap, index: pageIndex }),
  };
  const result = await buildPlotPdf(
    project,
    entities,
    details,
    { ...options, vectorDocument: adapter },
    (...args) => {
      if (selectedContexts.has(args[0])) renderPlot(...args);
    },
  );
  if (!bitmap && pageIndex > 0)
    return buildPdfPreview({
      project,
      entities,
      details,
      options,
      renderPlot,
      width,
      height,
      signal,
      pageIndex: 0,
    });
  return result;
}
