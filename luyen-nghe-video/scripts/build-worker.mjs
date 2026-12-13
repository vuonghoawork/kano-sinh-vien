import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const files = {
  'index.html': 'text/html; charset=utf-8',
  'app.js': 'application/javascript; charset=utf-8',
  'media-links.js': 'application/javascript; charset=utf-8',
  'style.css': 'text/css; charset=utf-8',
  'transcribe.js': 'application/javascript; charset=utf-8',
  'translate.js': 'application/javascript; charset=utf-8',
  'sample.json': 'application/json; charset=utf-8',
  'sample.mp4': 'video/mp4',
};

const assets = await Promise.all(Object.entries(files).map(async ([name, mime]) => {
  const contents = await readFile(new URL(`dist/${name}`, root));
  return [`/${name}`, [mime, contents.toString(mime === 'video/mp4' ? 'base64' : 'utf8')]];
}));
const worker = await readFile(new URL('worker/index.js', root), 'utf8');
await mkdir(new URL('dist/server/', root), { recursive: true });
await writeFile(new URL('dist/server/index.js', root), `${worker}\nconst assets = new Map(${JSON.stringify(assets)});\n`);
