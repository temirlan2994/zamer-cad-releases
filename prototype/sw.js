// Service worker: makes the app installable and usable offline.
// Strategy: network-first (always fresh when online, updates the cache),
// falling back to cache when offline. Saves (/api/*) always go to the network.
// Bump CACHE when you want to force-clear old cached files.
const CACHE = "zamer-v356";
const ASSETS = [
  "./core/hatch-boundaries.js",
  "./core/pdf-settings.js",
  "./core/pdf-preview.js",
  "./core/pdf-composer-ui.js",
  "./core/hatching.js",
  "./core/dxf-hatch.js",
  "./core/hatch-ui.js",
  "./core/layer-appearance-ui.js",
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./app.js?v=354",
  "./core/cad-source.js",
  "./core/cad-document.js",
  "./core/cad-text.js",
  "./core/dwg-compat.js",
  "./core/project-storage.js",
  "./core/native-file-import.js",
  "./styles.css?v=336",
  "./core/geometry.js?v=225",
  "./core/geometry.js",
  "./core/interaction.js?v=235",
  "./core/spen.js?v=2",
  "./core/line-input.js",
  "./core/numeric-stepper.js",
  "./core/line-layers.js",
  "./core/polyline.js",
  "./core/revision-cloud.js",
  "./core/line-edits.js",
  "./core/google-drive-projects.js",
  "./core/line-fillet.js",
  "./core/circle-tools.js",
  "./core/figure-edits.js",
  "./core/blocks.js",
  "./core/block-preview.js",
  "./core/dxf.js",
  "./core/dxf-import.js",
  "./core/reusable-blocks.js",
  "./core/dwg.js",
  "./core/dwg-worker.js",
  "./core/vendor/acad-ts-3.9.0/index.js",
  "./core/dxf-modern.js",
  "./core/dimensions.js",
  "./core/dimension-artwork.js",
  "./core/entity-transform.js",
  "./core/plan-annotations.js",
  "./core/plan-region.js",
  "./core/annotation-text.js",
  "./core/survey.js",
  "./core/survey-panel.js",
  "./core/survey-laser.js",
  "./core/pdf.js",
  "./core/vector-pdf.js",
  "./core/action-history.js",
  "./core/cad-import-report.js",
  "./core/cad-import-report-ui.js",
  "./core/dimension-style.js",
  "./core/workflow-ui.js",
  "./core/fonts/DejaVuSans.ttf",
  "./core/fonts/DejaVuSans-Bold.ttf",
  "./core/fonts/DejaVuSansMono.ttf",
  "./core/drawing-check.js",
  "./core/project-toolkit.js",
  "./core/project-toolkit-ui.js",
  "./core/project-format.js",
  "./core/project-import.js",
  "./core/project-preview.js",
  "./core/project-settings.js",
  "./core/zip.js",
  "./core/dxf-writer.js",
  "./core/sync.js",
  "./icons/icon-192.png?v=2",
  "./icons/icon-512.png?v=2",
  "./icons/icon-180.png?v=2",
  "./icons/logo.svg",
  "./icons/logo-dark.svg",
  "./icons/favicon.svg",
  "./icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && url.origin === self.location.origin) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match("./index.html")),
      ),
  );
});
