import { spawn } from 'node:child_process';
import { copyFileSync, renameSync, writeFileSync, chmodSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const [bin, base, mode, n] = process.argv.slice(2);
const one = (k) => new Promise((done) => {
  const dir = join(base, `${mode}-${k}`); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const exe = join(dir, 'deep-canvas-render'), real = join(dir, 'real');
  copyFileSync(bin, exe);
  const t0 = Date.now();
  const p = spawn(exe, ['nope'], { stdio: ['pipe', 'pipe', 'pipe'] });
  if (mode !== 'plain') renameSync(exe, real);
  if (mode === 'full') { writeFileSync(exe, '#!/bin/sh\nexec true\n'); chmodSync(exe, 0o755); }
  const timer = setTimeout(() => { p.kill('SIGKILL'); done(`HANG`); }, 20000);
  p.on('exit', (c, s) => { clearTimeout(timer); done(`${Date.now() - t0}ms:${c ?? s}`); });
});
const out = [];
for (let k = 0; k < Number(n); k++) out.push(await one(k));
console.log(mode, out.join(' '));
rmSync(base, { recursive: true, force: true });
