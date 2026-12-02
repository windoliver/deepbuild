import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const repo = process.argv[2];
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'smoke-3340-')));
const home = join(tmp, 'h'), bin = join(tmp, 'bin');
mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
mkdirSync(join(home, '.claude'), { recursive: true });
mkdirSync(bin);
writeFileSync(join(home, '.deepbuild', 'rules.json'), readFileSync(join(repo, 'crates/deep-hook/default-rules.json')));
for (const n of ['launchctl', 'systemctl', 'claude']) { writeFileSync(join(bin, n), '#!/bin/sh\nexit 0\n'); chmodSync(join(bin, n), 0o755); }
const env = { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C', SHELL: '/bin/sh', PATH: `${bin}:${join(process.execPath, '..')}:/usr/bin:/bin:/usr/sbin:/sbin`, DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') };
writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
const hub = spawn(process.execPath, [join(repo, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let err = '';
hub.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
const ready = await new Promise((done) => {
  let first = '';
  const timer = setTimeout(() => done(undefined), 120_000);
  hub.stdout.setEncoding('utf8').on('data', (d) => { first += d; if (first.includes('\n')) { clearTimeout(timer); try { done(JSON.parse(first.split('\n')[0])); } catch { done(undefined); } } });
  hub.on('exit', () => { clearTimeout(timer); done(undefined); });
});
try { process.kill(-hub.pid, 'SIGTERM'); } catch {}
await new Promise((r) => setTimeout(r, 500));
rmSync(tmp, { recursive: true, force: true });
console.log(ready?.ready === true ? 'SMOKE PASS: a hub started' : `SMOKE FAIL: no ready line from the hub: ${err.split('\n').slice(0, 3).join(' | ').slice(0, 300)}`);
process.exit(ready?.ready === true ? 0 : 1);
