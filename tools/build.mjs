// Genera dist/, la carpeta que se publica. La versión sale del contenido de los archivos.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const sources = ['index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png', 'css', 'js', 'vendor'];

await rm(dist, { recursive: true, force: true });
await mkdir(dist);
for (const s of sources) await cp(path.join(root, s), path.join(dist, s), { recursive: true });

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else out.push(path.relative(dist, full).replaceAll('\\', '/'));
  }
  return out.sort();
}

async function hash(files, extra = '') {
  const h = createHash('sha256').update(extra);
  for (const f of files) h.update(f).update(await readFile(path.join(dist, f)));
  return h.digest('hex').slice(0, 10);
}

const files = await walk(dist);
const vendor = files.filter((f) => f.startsWith('vendor/'));
const app = files.filter((f) => !f.startsWith('vendor/'));
const sw = await readFile(path.join(root, 'sw.js'), 'utf8');
const version = await hash(app, sw);

await writeFile(path.join(dist, 'sw.js'), sw
  .replace("'__VERSION__'", JSON.stringify(version))
  .replace("'__VENDOR_VERSION__'", JSON.stringify(await hash(vendor)))
  .replace('/*__APP_FILES__*/', ['./', ...app].map((f) => JSON.stringify(f)).join(','))
  .replace('/*__VENDOR_FILES__*/', vendor.map((f) => JSON.stringify(f)).join(',')));
await writeFile(path.join(dist, '.nojekyll'), '');

console.log(`dist/ listo · versión ${version} · ${files.length} archivos`);
