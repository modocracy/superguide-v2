// Run after changing searchable data, icon paths or English translations.
import { writeFile } from 'node:fs/promises';
import { searchDataSource, searchMoreSource } from './search-data.mjs';

for (const [name, text] of [
  ['search-data.js', searchDataSource()],
  ['search-more.js', searchMoreSource()],
  ['search-more-en.js', searchMoreSource('en')],
]) {
  await writeFile(new URL(`../dist/data/${name}`, import.meta.url), text, 'utf8');
  console.log(`${name}: ${Math.round(Buffer.byteLength(text) / 1024)} KiB`);
}
