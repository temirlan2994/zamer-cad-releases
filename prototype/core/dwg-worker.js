// Unmodified npm @node-projects/acad-ts@3.9.0 ESM bundle (MIT).
// Source: https://github.com/node-projects/acad-ts
// SHA-256: a4356a398d3b8a90cbfc84aa6a513266507dd6896e567ba7652a6e8a3de74c54
import { ACadVersion, DwgReader, DxfReader, DxfWriter, Layer, LineType, TextStyle, DimensionStyle, DwgReaderConfiguration, DxfWriterConfiguration } from "./vendor/acad-ts-3.9.0/index.js";
import { writeDwgDocument } from "./dwg-compat.js";
import { saveCadDocument } from "./cad-document.js";

function repairCurrentTableEntries(document) {
  const { header, layers, lineTypes, textStyles, dimensionStyles } = document;
  for (const name of ["ByLayer", "ByBlock", "Continuous"]) if (!lineTypes.contains(name)) lineTypes.add(new LineType(name));
  for (const [field, table, fallback, Type] of [
    ["currentLayerName", layers, "0", Layer],
    ["currentLineTypeName", lineTypes, "ByLayer", LineType],
    ["currentTextStyleName", textStyles, "Standard", TextStyle],
    ["currentDimensionStyleName", dimensionStyles, "Standard", DimensionStyle],
  ]) {
    if (table.contains(header[field])) continue;
    const existing = table.tryGetValue(fallback) || table[Symbol.iterator]().next().value;
    if (existing) header[field] = existing.name;
    else { const entry = new Type(fallback); table.add(entry); header[field] = fallback; }
  }
}

export function convertDwg(operation, bytes, options) {
  if (operation === "save-source-dwg") return saveCadDocument(bytes, options);
  if (operation === "dxf-to-dwg") {
    const document = DxfReader.readFromStream(bytes);
    document.header.version = ACadVersion.AC1032;
    repairCurrentTableEntries(document);
    return writeDwgDocument(document);
  }

  if (!["dwg-to-dxf", "inspect-dwg"].includes(operation)) throw new Error("Неизвестная операция DWG");
  if (!/^AC10\d{2}$/.test(new TextDecoder().decode(bytes.subarray(0, 6)))) {
    throw new Error("Файл DWG повреждён или имеет неизвестный формат");
  }
  const { buffer, byteOffset, byteLength } = bytes;
  const input = byteOffset === 0 && byteLength === buffer.byteLength ? buffer : buffer.slice(byteOffset, byteOffset + byteLength);
  const notices = [];
  const notify = (_, event) => { if (event.notificationType !== 0 && notices.length < 12) notices.push(String(event.message).slice(0, 300)); };
  const config = new DwgReaderConfiguration();
  config.keepUnknownEntities = true; config.keepUnknownNonGraphicalObjects = true;
  const document = operation === "inspect-dwg" ? DwgReader.readFromStreamWithConfig(input, config, notify) : DwgReader.readFromStream(input);
  const collect = entities => {
    const counts = new Map(); for (const entity of entities) { const type = entity.objectName || "UNKNOWN"; counts.set(type, (counts.get(type) || 0) + 1); }
    return [...counts].map(([type, count]) => ({ type, count }));
  };
  const paperEntities = [...document.blockRecords].filter(block => block.layout && block.layout.name.toUpperCase() !== "MODEL").flatMap(block => [...block.entities]);
  const summary = { model: collect(document.entities), layouts: collect(paperEntities), notices };
  document.header.version = ACadVersion.AC1032;
  repairCurrentTableEntries(document);
  const parts = [];
  DxfWriter.writeToStream({ write: (part) => parts.push(part) }, document, false, new DxfWriterConfiguration(), operation === "inspect-dwg" ? notify : null);
  const result = new TextEncoder().encode(parts.join(""));
  return operation === "inspect-dwg" ? { bytes: result, summary } : result;
}

if (typeof WorkerGlobalScope !== "undefined" && globalThis instanceof WorkerGlobalScope) {
  globalThis.onmessage = ({ data: { operation, bytes, options } }) => {
    try {
      const result = convertDwg(operation, bytes, options);
      if (result instanceof Uint8Array) globalThis.postMessage({ bytes: result }, [result.buffer]);
      else globalThis.postMessage({ result }, [result.bytes.buffer]);
    } catch (error) {
      globalThis.postMessage({ error: error?.message || "Не удалось преобразовать файл чертежа" });
    }
  };
}
