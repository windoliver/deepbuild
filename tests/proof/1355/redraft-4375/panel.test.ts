import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, REPO, blocked, cleanup, makeWorld, requireWindows, tilde } from '../../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const PANEL = join(REPO, 'tests', 'acceptance', '1172', 'fixtures', 'panel');
const FLAGS = ['--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', '0,0,600,400', '--updates', '1'];

function builtApp(): string {
  try {
    execFileSync('cargo', ['build', '--locked', '-q', '-p', 'deep-app', '--features', 'deep-app/panel-check'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 20 * MINUTE });
  } catch (error) {
    blocked(`cargo could not build deep-app with panel-check: ${tilde(String((error as { stderr?: unknown }).stderr ?? error)).slice(-600)}`);
  }
  return join(REPO, 'target', 'debug', 'deep-app.exe');
}

describe('#1355 an agent-built panel on Windows', () => {
  it("#1355 the app runs an agent-built panel in its own process on Windows, in the environment Windows gives a program, and the panel's tree reaches it", () => {
    requireWindows();
    const app = builtApp();
    const w = makeWorld();
    const panel = join(w.dir, 'panel');
    cpSync(PANEL, panel, { recursive: true });
    const out = join(w.dir, 'report.json');
    const { HOME: _unsetOnWindows, ...env } = w.env;
    const checked = spawnSync(app, ['panel-check', '--panel', panel, ...FLAGS, '--out', out], { cwd: w.dir, env, encoding: 'utf8', windowsHide: true, timeout: 5 * MINUTE });
    expect(checked.status, `deep-app panel-check exits 0: ${tilde(checked.stderr).slice(-600)}`).toBe(0);
    const report = JSON.parse(readFileSync(out, 'utf8')) as { result: string; hostPid?: number | null; trees: unknown[] };
    expect([report.result, report.hostPid ?? null, JSON.stringify(report.trees).includes('Quotes panel')], "the check passes in the app's own process, with the panel's own text in the tree it drew").toEqual(['pass', null, true]);
  }, 25 * MINUTE);

  it('#1355 planted: a panel whose script draws other text is not taken for the fixture panel on Windows', () => {
    requireWindows();
    const app = builtApp();
    const w = makeWorld();
    const panel = join(w.dir, 'panel');
    cpSync(PANEL, panel, { recursive: true });
    const main = join(panel, 'main.js');
    writeFileSync(main, readFileSync(main, 'utf8').replace('"Quotes panel"', '"Planted panel"'));
    const out = join(w.dir, 'report.json');
    const { HOME: _unsetOnWindows, ...env } = w.env;
    const checked = spawnSync(app, ['panel-check', '--panel', panel, ...FLAGS, '--out', out], { cwd: w.dir, env, encoding: 'utf8', windowsHide: true, timeout: 5 * MINUTE });
    expect(checked.status, `deep-app panel-check exits 0: ${tilde(checked.stderr).slice(-600)}`).toBe(0);
    const trees = JSON.stringify((JSON.parse(readFileSync(out, 'utf8')) as { trees: unknown[] }).trees);
    expect([trees.includes('Quotes panel'), trees.includes('Planted panel')], "the tree is the planted script's, not a fixed one").toEqual([false, true]);
  }, 25 * MINUTE);
});
