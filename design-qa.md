# Architectural drawing style — QA

final result: passed

## Scope and selected reference

The selected second Image Gen screen, “Архитектурный лист”, is the visual target
for the **drawing graphics** of Zamer CAD. The user explicitly kept both themes.
Existing tool positions, compact numeric entry and project controls are retained;
this is not a recreation of the illustrative mock's navigation.

Source: `/workspace/generated_images/exec-1738d439-5779-45d6-b834-339cfd7482eb.png`
(852 × 1846 px). Normalized source: `/tmp/zamer-architectural-artifacts/reference-390x844.png`.
Browser captures: `docs/design/architectural-light.png` and
`docs/design/architectural-dark.png`, both 390 × 844 px, viewport 390 × 844 CSS px,
deviceScaleFactor 1. Source was downsampled to that density for comparison.

State: the same rectangular kitchen, 3600 × 4800, window, door swing,
900/2700 dimension chain, room name and 17,28 м² area, and wall leader.
The fixture uses the application's existing annotation-scale preset (1:250);
the mock's illustrative 1:50 header is not used to change measurement settings.
The drawings are live editable model entities, not decorative raster assets.

## Paired visual comparison

Opened and inspected source and implementation together in the same images:

- Full views: `/tmp/zamer-architectural-artifacts/comparison-full.png`.
- Focused drawing comparison: `/tmp/zamer-architectural-artifacts/comparison-drawing.png`.
  The source crop (0,180)-(390,620) and implementation crops (0,231)-(390,671)
  align the plan region below the different retained app controls.
- Export: `/tmp/zamer-architectural-artifacts/architectural-pdf.png`, rendered
  from the actual downloaded `architectural.pdf` and visually inspected.

## Comparison history and resolved findings

1. Initial paired captures are retained as `comparison-full-initial.png` and
   `comparison-drawing-initial.png` in the same artifacts directory.
   [P2] The completed area contour was a prominent dashed outline across the
   door/window openings, competing with wall edges. It is now a thin, subdued
   continuous boundary; geometry, selection and snaps are retained.
2. The fixture initially encoded its door bulge on a vertex rather than in the
   supported polyline bulges array. Fixed the fixture and recaptured the actual
   quarter-circle opening. This did not require changing production geometry.
3. Post-fix browser run recaptured both themes and PDF. The final paired images
   above show clean wall edges, vector hatch, thin ticks, regular-weight numbers,
   and unframed room/area text. No actionable P0/P1/P2 remains in the scoped graphics.

## Required fidelity surfaces

- Typography: regular sans-serif dimension numbers, restrained leader text,
  room name above the lighter area value. Existing physical annotation sizes and
  zoom behavior are retained. Normal screen font fallback and fixture scale
  account for modest differences from the generated mock's lettering.
- Layout and spacing: dimensions outside the plan, clear extensions and labels,
  visible door/window openings, no label frames. Existing app navigation and
  compact inputs remain in their established places by scope.
- Colors: light paper #f7f6f2 / graphite #282c30; dark #171b1f / light #e5e8e9.
  Dimensions use neutral colors. Active geometry, selection, and snaps stay blue.
- Assets and sharpness: walls, hatch, door arc, furniture strokes and text are
  actual editable CAD geometry, sharply browser-rendered; no decorative imagery
  or substitute raster artwork was introduced. PDF remains vector.
- Content: same numerical dimensions and area. Repeated length-unit suffixes
  omitted from dimensions; project unit remains visible in the header. Area
  units and height-mark units remain explicit.

## Verification

- 311 Node tests passed, including automatic tick precedence and native
  linear/radial/custom-radius DIMSTYLE behavior; encoding check passed.
- Full browser suite passed without console errors. Both themes were visually
  captured and their background pixels checked; theme changes did not rewrite
  any entity properties. Existing pen/finger, selection, exact 400 mm entry,
  keyboard overlay and responsive 360/768/1280 scenarios passed.
- Real PDF export with wall clipping/hatch/text passed; no raster image objects
  in the kitchen PDF. Its rendered page was inspected.
- Android assembleDebug/lintDebug passed locally. Physical Samsung and AutoCAD
  are not available here; no physical-device or AutoCAD certification is claimed.

## Follow-up polish

[P3] Further changing toolbar density would be a separate interaction-design task.
The selected drawing style is implemented without moving familiar controls.

Release packaging follow-up: the web server and APK use the shared legacy DXF
writer. The architectural palette is applied in Zamer’s modern exporter, with
legacy shared colors retained for Kepler. The local legacy copy matches that
shared file. Browser regression now verifies neutral dimension-layer color in
the actual downloaded DXF, in addition to the rendered graphics.
