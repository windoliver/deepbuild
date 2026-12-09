import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { showBinary } from '../4215/core.mjs';

const base = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
showBinary();
const server = await createServer({ configFile: false, root: fileURLToPath(new URL('../../../', import.meta.url)), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const { playAll, packed } = await server.ssrLoadModule(fileURLToPath(new URL('./pictures.mjs', import.meta.url)));
  const scenarios = await playAll();
  mkdirSync(new URL('./fixtures/', import.meta.url), { recursive: true });
  writeFileSync(new URL('./fixtures/base-pictures.json', import.meta.url), `${JSON.stringify(packed(base, scenarios))}\n`);
  console.log(`recorded ${scenarios.reduce((n, s) => n + s.presented.length, 0)} presented revisions over ${scenarios.length} scenarios at ${base}`);
} finally {
  await server.close();
}
