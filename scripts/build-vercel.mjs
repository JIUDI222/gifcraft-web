import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const item of [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'src',
  'public'
]) {
  const source = join(root, item);
  if (existsSync(source)) cpSync(source, join(dist, item), { recursive: true });
}

console.log('Built static site into dist/');
