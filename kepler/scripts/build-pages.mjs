import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, applicationPages, assetSource } from './build-artifact.mjs';
import { pwaAssetData, writePwaAssetData } from './build-pwa-assets.mjs';

const developmentFiles = new Set(['node_modules', 'dist', 'tests']);
const shellFiles = new Set(['index.html', 'sw.js', 'manifest.webmanifest']);

export function buildPages(output = resolve(ROOT, '../dist/kepler-pages'), requestedVersion = null) {
  const { version, assets } = pwaAssetData(ROOT, requestedVersion);
  const prefix = `builds/${version}`;
  const files = assets.slice(1).map((url) => url.slice(2));
  const versioned = files.filter((file) => !shellFiles.has(file));
  rmSync(output, { recursive: true, force: true });
  cpSync(ROOT, output, {
    recursive: true,
    filter: (source) => {
      const parts = relative(ROOT, source).split(sep);
      return !developmentFiles.has(parts[0]) && !(parts[0] === 'revit' && ['bin', 'obj'].includes(parts[1]));
    },
  });

  // Код одного выпуска загружается из одной папки. Относительные импорты,
  // воркеры и ресурсы import.meta.url сохраняют свои пути внутри неё.
  for (const file of versioned) {
    const source = assetSource(ROOT, file);
    if (source !== join(ROOT, file)) copyFileSync(source, join(output, file));
    const target = join(output, prefix, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }

  const pageCode = new Set(versioned.filter((file) => /\.(?:css|js)$/.test(file)));
  for (const page of applicationPages(ROOT)) {
    const path = join(output, page);
    const html = readFileSync(path, 'utf8').replace(/(\s(?:src|href)=")\.\/([^"]+)(")/g,
      (match, start, file, end) => pageCode.has(file) ? `${start}./${prefix}/${file}${end}` : match);
    writeFileSync(path, html);
  }

  const rootAssets = assets.filter((url) => !pageCode.has(url.slice(2)) || url === './pwa-assets.js');
  const data = { version, versioned: true, assets: [...rootAssets, ...versioned.map((file) => `./${prefix}/${file}`)] };
  writePwaAssetData(join(output, 'pwa-assets.js'), data);
  writePwaAssetData(join(output, prefix, 'pwa-assets.js'), data);
  return data;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = resolve(ROOT, '../dist/kepler-pages');
  const { version, assets } = buildPages(output, process.argv[2]);
  console.log(`Kepler PWA ${version}: ${assets.length} файлов для офлайн-кэша → ${output}`);
}
