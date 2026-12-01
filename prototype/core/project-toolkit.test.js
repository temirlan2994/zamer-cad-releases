import test from "node:test";
import assert from "node:assert/strict";
import { PROJECT_TEMPLATES, projectFromTemplate, normalizeOrganization, normalizePlotSettings, filterOrganizedProjects } from "./project-toolkit.js";
import { normalizeMeasurementSettings } from "./project-settings.js";
import { normalizeLineLayerSettings } from "./line-layers.js";
import { validateZamerProject } from "./project-format.js";

test("templates retain their units, print scales and editable layers across normalization and backup", () => {
  for (const template of PROJECT_TEMPLATES) {
    const source = projectFromTemplate(template.id);
    const project = JSON.parse(JSON.stringify({ ...source, ...normalizeLineLayerSettings(source), measurementSettings: normalizeMeasurementSettings(source.measurementSettings) }));
    validateZamerProject(project);
    assert.equal(project.measurementSettings.unit, template.unit);
    assert.equal(project.measurementSettings.printScale, String(template.scale));
    assert.equal(project.customLineLayers.length, template.layers?.length || 0);
    assert.ok(project.visibleLayers.includes(project.activeLineLayer));
    source.entities.push({});
    assert.equal(projectFromTemplate(template.id).entities.length, 0);
  }
});

test("project search combines folder, favorites, client, site and floor", () => {
  const projects = [
    { name: "Кухня", site: "Садовая", organization: { folder: "Мебель", client: "Иванов", floor: "Цоколь", favorite: true } },
    { name: "План", organization: { folder: "Обмеры", client: "Иванов" } },
    { name: "Старый файл" },
  ];
  assert.deepEqual(filterOrganizedProjects(projects, { query: "иванов цоколь", folder: "Мебель", favorites: true }), [projects[0]]);
  assert.equal(filterOrganizedProjects(projects, { folder: "Обмеры", favorites: true }).length, 0);
  assert.equal(filterOrganizedProjects(projects, { query: "старый" }).length, 1);
  assert.deepEqual(normalizeOrganization(null), { folder: "", client: "", floor: "", favorite: false });
  assert.equal(normalizeOrganization({ folder: "x".repeat(200) }).folder.length, 80);
  assert.deepEqual(normalizePlotSettings({ paper: "A6", orientation: "other", tiled: "true" }), normalizePlotSettings());
});
