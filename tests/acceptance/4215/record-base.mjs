import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { showBinary } from './core.mjs';

const base = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
showBinary();
const server = await createServer({ configFile: false, root: fileURLToPath(new URL('../../../', import.meta.url)), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const { playAll } = await server.ssrLoadModule(fileURLToPath(new URL('./replies.mjs', import.meta.url)));
  const scenarios = await playAll();
  writeFileSync(new URL('./fixtures/base-replies.json', import.meta.url), `${JSON.stringify({ base, scenarios }, null, 1)}\n`);
  console.log(`recorded ${scenarios.reduce((n, s) => n + s.replies.length, 0)} replies over ${scenarios.length} scenarios at ${base}`);
} finally {
  await server.close();
}
