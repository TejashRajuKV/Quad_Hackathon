import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../frontend/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
await mkdir(output, { recursive: true });

const html = await readFile(new URL('index.html', source), 'utf8');
await writeFile(new URL('index.html', output), html.replace(
  '<meta name="upload-limit-mib" content="14">', '<meta name="upload-limit-mib" content="4">')
  .replace('10 MB each, 14 MB combined', '4 MB combined'));

for (const [directory, pattern] of [
  ['', /^[a-z-]+\.css$/], ['assets/', /^[a-z0-9-]+\.(?:webp|png|jpe?g|svg)$/],
  ['js/', /^[a-z-]+\.js$/], ['fixtures/', /^examples\.js$/]
]) {
  const from = new URL(directory || './', source);
  const to = new URL(directory || './', output);
  await mkdir(to, { recursive: true });
  for (const file of await readdir(from, { withFileTypes: true })) {
    if (file.isFile() && pattern.test(file.name)) await copyFile(new URL(file.name, from), new URL(file.name, to));
  }
}
console.log('Vercel frontend ready at ' + fileURLToPath(output));
