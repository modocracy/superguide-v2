// First-load JS listed by the deploy, without modifying either checkout.
// Optional argument: the dist directory of another revision of this guide.
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readSources, versionFiles, viewModules } from './version-assets.mjs';

const directory = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + sep) : undefined;
const sources = await readSources(directory);
const { files } = versionFiles(sources);
const cache = new Map();
function sizeOf(path) {
  if (!cache.has(path)) {
    const js = files.get(path).replaceAll('\r\n', '\n');
    cache.set(path, { raw: Buffer.byteLength(js), gzip: gzipSync(js).length });
  }
  return cache.get(path);
}

console.log('view\tlang\tmodules\tbytes\tgzip_bytes');
for (const [view, { all, en }] of Object.entries(viewModules(sources))) {
  for (const [lang, modules] of [['ko', all], ['en', [...all, ...en]]]) {
    const sizes = modules.map(sizeOf);
    const total = key => sizes.reduce((sum, item) => sum + item[key], 0);
    console.log([view, lang, modules.length, total('raw'), total('gzip')].join('\t'));
  }
}
