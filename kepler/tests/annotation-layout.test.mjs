import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnnotationLayout, boxesOverlap, dimensionLabelOffsets, textBounds } from '../core/annotation-layout.js';

test('annotation placement avoids authored callouts, room labels and other dimension text, without changing inputs', () => {
  const layout = new AnnotationLayout(800, 600);
  const authored = {x:200,y:200,w:100,h:35};
  const saved = structuredClone(authored);
  layout.reserve(authored, 'callout');
  for (let i=0;i<12;i++) layout.place({x:240,y:210,w:45,h:14}, {id:`dim:${i}`,offsets:dimensionLabelOffsets({x:0,y:1},{x:1,y:0})});
  assert.deepEqual(authored,saved);
  assert.ok(layout.moved>0);
  for (let i=0;i<layout.boxes.length;i++) for(let j=i+1;j<layout.boxes.length;j++) assert.equal(boxesOverlap(layout.boxes[i],layout.boxes[j]),false);
});
test('rotated labels use their screen bounds; crowded labels are hidden instead of overwriting text', () => {
  const rotated=textBounds({x:100,y:100},80,14,Math.PI/2);
  assert.ok(Math.abs(rotated.w-14)<1e-8);assert.ok(Math.abs(rotated.h-80)<1e-8);
  const layout=new AnnotationLayout(200,200);
  assert.ok(layout.place(rotated,{id:'first'}));
  assert.equal(layout.place(rotated,{id:'second'}),null);
  assert.equal(layout.hidden,1);
  assert.equal(layout.place({x:-10,y:2,w:30,h:10}),null);
});
