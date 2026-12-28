import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const ELSEWHERE = '/opt/deepbuild-3596/bin/deep';
const made: string[] = [];
afterAll(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

interface Item { item: string; level: string; code: string; evidence: string; fix: string }

function homeWithService(program: string, promoted: boolean): { home: string; tmp: string } {
  const tmp = mkdtempSync(join(tmpdir(), 'service-item-'));
  made.push(tmp);
  const home = join(tmp, 'home');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'setup-finished.json'), '{}\n');
  if (promoted) {
    mkdirSync(join(root, 'versions', 'build-3596', 'bin'), { recursive: true });
    symlinkSync('build-3596', join(root, 'versions', 'current'));
  }
  const file = process.platform === 'darwin' ? join(home, 'Library', 'LaunchAgents', 'com.deepbuild.hub.plist') : join(home, '.config', 'systemd', 'user', 'deepbuild-hub.service');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, process.platform === 'darwin'
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n  <key>Label</key>\n  <string>com.deepbuild.hub</string>\n  <key>ProgramArguments</key>\n  <array>\n    <string>${program}</string>\n    <string>hub</string>\n    <string>run</string>\n  </array>\n</dict>\n</plist>\n`
    : `[Unit]\nDescription=DeepBuild hub\n\n[Service]\nExecStart="${program}" "hub" "run"\n\n[Install]\nWantedBy=default.target\n`);
  return { home, tmp };
}

function serviceItemOf(home: string, tmp: string): Item {
  const canvas = mkdtempSync(join(tmp, 'target-'));
  const ran = spawnSync(process.execPath, ['--no-warnings', CLI, 'doctor', '--json'], {
    cwd: tmp,
    encoding: 'utf8',
    timeout: 300_000,
    env: { HOME: home, PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', XDG_CONFIG_HOME: join(home, '.config'), DEEP_DOCTOR_CANVAS_TARGET: canvas },
  });
  const items = ran.stdout.split('\n').flatMap((line) => { try { return [JSON.parse(line) as Item]; } catch { return []; } });
  const found = items.filter((i) => i.item === 'hub.service');
  expect(found, `deep doctor --json lists hub.service once: exit ${ran.status}, stderr ${ran.stderr.slice(0, 1500)}`).toHaveLength(1);
  return found[0]!;
}

it('with a promoted build, a login service that runs a program outside it, a checkout and a temp folder fails hub.service, and its fix is deep setup', () => {
  const { home, tmp } = homeWithService(ELSEWHERE, true);
  const item = serviceItemOf(home, tmp);
  expect(item.level, `${item.code}: ${item.evidence}`).toBe('fail');
  expect(item.evidence).toContain(ELSEWHERE);
  expect(item.fix).toContain('`deep setup`');
  expect(item.fix).not.toContain('deep hub promote');
}, 300_000);

it('with no build promoted, that login service warns, and its fix names no deep hub promote', () => {
  const { home, tmp } = homeWithService(ELSEWHERE, false);
  const item = serviceItemOf(home, tmp);
  expect(item.level, `${item.code}: ${item.evidence}`).toBe('warn');
  expect(item.fix).toContain('`deep setup`');
  expect(item.fix).not.toContain('deep hub promote');
}, 300_000);
