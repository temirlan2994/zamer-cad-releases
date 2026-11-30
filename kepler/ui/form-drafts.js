// Drafts are scoped to the signed-in account, document, variant and form.
// Only field values are stored: never persisted markup or executable HTML.
import { getScopedItem, setScopedItem, getStorageScope } from './storage-scope.js';

const KEY = 'kepler-form-drafts-v1';
let cache, scopeValue;
function drafts() {
  let raw = null;
  try { raw = getScopedItem(KEY); } catch { /* unavailable storage */ }
  if (!cache || scopeValue !== getStorageScope()) {
    try { cache = JSON.parse(raw || '{}'); } catch { cache = {}; }
    if (!cache || Array.isArray(cache) || typeof cache !== 'object') cache = {};
    scopeValue = getStorageScope();
  }
  return cache;
}
function persist() {
  const entries = Object.entries(cache).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, 60);
  cache = Object.fromEntries(entries);
  try { setScopedItem(KEY, JSON.stringify(cache)); return true; }
  catch { return false; }
}
export function formDraftKey(project, form, tab) {
  const doc = project?.concept?.projectId;
  if (!doc) return null;
  const snapshot = form.elements.namedItem('snapshotId')?.value || '';
  return [doc, project.concept.activeVariantId || 'original', tab, form.dataset.conceptForm, snapshot].join('/');
}
export function rememberFormDraft(key, form) {
  if (!key) return false;
  const fields = [...form.elements].filter((e) => e.name && !['submit', 'button', 'file'].includes(e.type));
  const values = fields.slice(0, 300).map((e) => ({ name: e.name, type: e.type, value: String(e.value).slice(0, 20000), checked: Boolean(e.checked) }));
  drafts()[key] = { at: Date.now(), values, layerCount: form.querySelector('#conceptLayers')?.children.length || 0 };
  return persist();
}
export function readFormDraft(key) {
  const draft = key && drafts()[key];
  return draft && Array.isArray(draft.values) ? draft : null;
}
export function restoreFormDraft(draft, form) {
  for (const field of draft?.values || []) {
    if (!field || typeof field.name !== 'string') continue;
    const input = [...form.elements].find((e) => e.name === field.name && e.type === field.type && (e.type !== 'radio' || e.value === field.value));
    if (!input || input.type === 'file') continue;
    if (['checkbox', 'radio'].includes(input.type)) input.checked = Boolean(field.checked);
    else input.value = String(field.value ?? '');
  }
}
export function forgetFormDraft(key) {
  if (!key) return;
  delete drafts()[key]; persist();
}
