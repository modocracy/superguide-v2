// Run after changing searchable data, list images, store links or English translations.
import { writeFile } from 'node:fs/promises';
import { searchDataSource, searchMoreSource } from './search-data.mjs';
import { viewDataSources } from './view-data.mjs';

for (const [name, text] of [
  ['search-data.js', searchDataSource()],
  ['search-more.js', searchMoreSource()],
  ['search-more-en.js', searchMoreSource('en')],
  ...viewDataSources(),
]) {
  await writeFile(new URL(`../dist/data/${name}`, import.meta.url), text, 'utf8');
  console.log(`${name}: ${(Buffer.byteLength(text) / 1024).toFixed(1)} KiB`);
}
