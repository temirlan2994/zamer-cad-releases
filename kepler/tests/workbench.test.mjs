import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, WORKSPACES, commandUnavailable, searchCommands, initialWorkbenchState } from '../core/workbench.js';
import { openingTypeGroups } from '../core/opening-type-groups.js';
import { WINDOW_TYPES } from '../core/walls.js';

test('workbench: every workspace has commands; IDs are unique and all actions have adapters', () => {
  assert.equal(new Set(COMMANDS.map((c) => c.id)).size, COMMANDS.length);
  for (const workspace of WORKSPACES) assert.ok(COMMANDS.some((c) => c.workspace === workspace.id));
  const actions = new Set(['concept', 'mission', 'button', 'inspect', 'level', 'view', 'site', 'landscape', 'quick', 'porch', 'landscape-tool', 'analysis', 'issues', 'props', 'export', 'export-panel', 'open-file', 'facade', 'walk', 'fit', 'stair-part', 'display-preset', 'selection']);
  for (const command of COMMANDS) assert.ok(actions.has(command.action), command.id);
});
test('workbench: search finds concepts across workspaces and explains missing selection', () => {
  assert.ok(searchCommands('FBX').some((c) => c.id === 'export.fbx'));
  assert.ok(searchCommands('калитки').some((c) => c.id === 'site.entry'));
  const step = searchCommands('толщина ступени').find((c) => c.id === 'site.edit-step');
  assert.ok(step);
  const project = { site: { landscape: { objects: [{ id: 's', kind: 'stairs-out' }] } } };
  assert.match(commandUnavailable(step, { project }), /Выберите/);
  assert.equal(commandUnavailable(step, { project, selection: { type: 'landscape', ids: ['s'] } }), null);
  assert.match(commandUnavailable(COMMANDS.find((c) => c.id === 'site.calibrate'), { project }), /подложку/);
});
test('workbench: corrupt preferences cannot create an unknown workspace', () => {
  assert.equal(initialWorkbenchState({ workspace: '<bad>' }).workspace, 'house');
  assert.equal(initialWorkbenchState({ workspace: 'site', leftOpen: false }).leftOpen, false);
});
test('window categories preserve every stored ID, without legacy labels or ambiguous assembly names', () => {
  const groups = openingTypeGroups(WINDOW_TYPES);
  const entries = groups.flatMap((g) => g.entries);
  assert.deepEqual(entries.map((e) => e.id).sort(), Object.keys(WINDOW_TYPES).sort());
  assert.ok(entries.every((entry) => !entry.title.includes('старое')));
  assert.equal(new Set(entries.map((entry) => entry.title)).size, entries.length);
});
