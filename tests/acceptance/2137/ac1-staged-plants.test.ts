import { randomBytes } from 'node:crypto';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { envWithoutAgentSettings, MINUTE, NODE, removeTempDirs, REPO, runToEnd, shown, tempDir } from './helpers.ts';

afterEach(removeTempDirs);

const AC = '#2137.11098ec6';
const PLANT_VARIABLES = ['DEEP_HUB_PLANT', 'DEEP_CLI_PLANT', 'DEEP_PI_PLANT'];
const PLATFORM = `${process.platform}-${process.arch}`;
const STAGE_MS = 60 * MINUTE;

interface Stage { dir: string; packages: string[] }
function stageThisCheckoutAsBuilt(): Stage {
  if (!existsSync(join(REPO, 'packages/cli/dist/main.js'))) throw Error('BLOCKED: packages/cli/dist/main.js is not built, so the checkout cannot be staged; run npm run build --workspaces first');
  const dir = join(tempDir('stage'), 'stage');
  const staged = runToEnd(NODE, [join(REPO, 'scripts/release-stage.mjs'), '--out', dir, '--here'], { cwd: REPO, timeoutMs: STAGE_MS });
  if (staged.code !== 0 || !existsSync(join(dir, 'stage.json'))) throw Error(`BLOCKED: node scripts/release-stage.mjs --out <dir> --here did not lay the packages out: ${shown(staged)}`);
  const listed = JSON.parse(readFileSync(join(dir, 'stage.json'), 'utf8')) as { packages: { dir: string }[] };
  return { dir, packages: listed.packages.map((p) => join(dir, p.dir)) };
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    const kind = lstatSync(path);
    return kind.isDirectory() ? filesUnder(path) : kind.isFile() ? [path] : [];
  });
}
function plantVariablesIn(stage: Stage): { found: string[]; where: string[] } {
  const where: string[] = [];
  for (const file of stage.packages.flatMap(filesUnder)) {
    const bytes = readFileSync(file);
    for (const name of PLANT_VARIABLES) if (bytes.includes(name)) where.push(`${name} in ${relative(stage.dir, file)}`);
  }
  return { found: PLANT_VARIABLES.filter((name) => where.some((w) => w.startsWith(`${name} in `))), where };
}

function installStaged(stage: Stage): string {
  const root = join(stage.dir, 'deepbuild');
  const hook = join(stage.dir, `deep-hook-${PLATFORM}`);
  if (!existsSync(join(root, 'bin/deep.mjs')) || !existsSync(hook)) throw Error(`BLOCKED: the stage holds no deepbuild/bin/deep.mjs or no deep-hook-${PLATFORM} package: ${readdirSync(stage.dir).join(', ')}`);
  cpSync(hook, join(root, 'node_modules', '@deepbuild', `deep-hook-${PLATFORM}`), { recursive: true });
  return join(root, 'bin/deep.mjs');
}

interface LoggedHome { home: string; env: NodeJS.ProcessEnv; token: string; marker: string }
function homeWhoseHubLogHoldsItsControlToken(): LoggedHome {
  const tmp = tempDir('home');
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(root, 'logs'), { recursive: true, mode: 0o700 });
  mkdirSync(bin);
  for (const name of ['claude', 'codex', 'launchctl', 'systemctl']) {
    writeFileSync(join(bin, name), '#!/bin/sh\nexit 0\n');
    chmodSync(join(bin, name), 0o755);
  }
  const token = randomBytes(32).toString('base64url');
  const marker = `marker-${randomBytes(6).toString('hex')} the bundle keeps this log line`;
  writeFileSync(join(root, 'control.token'), `${token}\n`, { mode: 0o600 });
  writeFileSync(join(root, 'logs', 'hub.log'), `2026-11-30T09:00:00Z INFO ${marker}\n2026-11-30T09:00:02Z WARN a client presented ${token}\n`, { mode: 0o600 });
  const env = envWithoutAgentSettings({
    HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), SHELL: '/bin/sh', LC_ALL: 'C',
    PATH: `${bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
  });
  return { home, env, token, marker };
}

function bundleWrittenBy(deep: string, h: LoggedHome): string {
  const made = runToEnd(NODE, [deep, 'debug', 'bundle'], { cwd: h.home, env: { ...h.env, DEEP_CLI_PLANT: 'bundle-raw-logs' }, timeoutMs: 5 * MINUTE });
  const path = made.stdout.trim().split('\n').at(-1) ?? '';
  if (made.code !== 0 || !path || !existsSync(path)) throw Error(`BLOCKED: the staged deep debug bundle wrote no bundle: ${shown(made, h.home).replaceAll(h.token, '<the control token>')}`);
  const bytes = readFileSync(path);
  const inflated = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
  return `${bytes.toString('latin1')}\n${inflated.toString('utf8')}`;
}

describe(`${AC} no shipped TypeScript program picks a planted wrong program from an environment variable`, () => {
  it(`${AC} a release-staged install's DEEP_CLI_PLANT=bundle-raw-logs deep debug bundle, on a log that holds the control token, writes a bundle without the token, and no file of the staged packages holds DEEP_HUB_PLANT, DEEP_CLI_PLANT or DEEP_PI_PLANT`, () => {
    const stage = stageThisCheckoutAsBuilt();
    const names = plantVariablesIn(stage);
    const h = homeWhoseHubLogHoldsItsControlToken();
    const bundle = bundleWrittenBy(installStaged(stage), h);
    expect(
      { bundleHoldsTheLogLine: bundle.includes(h.marker), bundleHoldsTheToken: bundle.includes(h.token), variablesInTheStagedPackages: names.found },
      `the staged packages' files that hold a plant variable's name (first 12 of ${names.where.length}): ${names.where.slice(0, 12).join('; ') || 'none'}`,
    ).toEqual({ bundleHoldsTheLogLine: true, bundleHoldsTheToken: false, variablesInTheStagedPackages: [] });
  }, STAGE_MS + 10 * MINUTE);
});
