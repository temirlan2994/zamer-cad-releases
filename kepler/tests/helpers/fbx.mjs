// Independent, bounds-checking reader for the uncompressed FBX 7.4 records.
// Also used to inspect real browser downloads, not just exporter return values.
import assert from 'node:assert/strict';

export function readFbx(data) {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (start, length) => new TextDecoder().decode(bytes.subarray(start, start + length));
  assert.equal(text(0, 23), 'Kaydara FBX Binary  \x00\x1a\x00');
  assert.equal(view.getUint32(23, true), 7400);
  function record(start, limit) {
    assert.ok(start + 13 <= limit);
    const end = view.getUint32(start, true);
    if (!end) return null;
    assert.ok(end > start && end <= limit, 'node end offset');
    const count = view.getUint32(start + 4, true), size = view.getUint32(start + 8, true);
    const nameLength = bytes[start + 12];
    let at = start + 13;
    const name = text(at, nameLength); at += nameLength;
    const propertyEnd = at + size, props = [], children = [];
    assert.ok(propertyEnd <= end);
    for (let i = 0; i < count; i += 1) {
      const type = String.fromCharCode(bytes[at++]);
      if (type === 'S') { const n = view.getUint32(at, true); at += 4; props.push(text(at, n)); at += n; }
      else if (type === 'I') { props.push(view.getInt32(at, true)); at += 4; }
      else if (type === 'L') { props.push(Number(view.getBigInt64(at, true))); at += 8; }
      else if (type === 'D') { props.push(view.getFloat64(at, true)); at += 8; }
      else if (type === 'C') { props.push(Boolean(bytes[at++])); }
      else if (type === 'd' || type === 'i') {
        const n = view.getUint32(at, true), encoding = view.getUint32(at + 4, true), length = view.getUint32(at + 8, true);
        at += 12;
        assert.equal(encoding, 0); assert.equal(length, n * (type === 'd' ? 8 : 4));
        const values = Array.from({ length: n }, (_, j) => type === 'd' ? view.getFloat64(at + j * 8, true) : view.getInt32(at + j * 4, true));
        props.push(values); at += length;
      } else assert.fail(`Unexpected property type ${type}`);
      assert.ok(at <= propertyEnd);
    }
    assert.equal(at, propertyEnd, 'property byte length');
    while (at < end) {
      const child = record(at, end);
      if (!child) { assert.equal(at + 13, end, 'child-list terminator'); break; }
      children.push(child); at = child.end;
    }
    return { name, props, children, end };
  }
  const nodes = []; let at = 27;
  while (true) {
    const n = record(at, bytes.length);
    if (!n) break;
    nodes.push(n); at = n.end;
  }
  return nodes;
}

export const child = (node, name) => node.children.find((n) => n.name === name);
export const properties = (node) => new Map(child(node, 'Properties70').children.map((p) => [p.props[0], p.props.slice(4)]));
