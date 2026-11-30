import test from "node:test";
import assert from "node:assert/strict";
import { historyTimeline } from "./action-history.js";
test("timeline keeps redo chronological and identifies geometry and dimension-style operations", () => {
  const a = { type: "add", entity: { type: "line", layer: "measure" } },
    b = { type: "line-edit", reason: "trim" },
    c = { type: "dimension-style", before: {}, after: { textHeight: 250 } };
  const undo = [a],
    redo = [c, b];
  const snapshot = structuredClone({ undo, redo });
  assert.deepEqual(
    historyTimeline(undo, redo).map((item) => item.label),
    ["Начало сеанса", "Добавление · линия", "Обрезка", "Общий стиль размеров"],
  );
  assert.deepEqual({ undo, redo }, snapshot);
  assert.deepEqual(historyTimeline([], []), [
    { depth: 0, label: "Начало сеанса" },
  ]);
});
