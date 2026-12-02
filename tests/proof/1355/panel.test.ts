import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, REPO, blocked, cleanup, makeWorld, requireWindows, tilde } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const PANEL = join(REPO, 'tests', 'acceptance', '1172', 'fixtures', 'panel');

describe('#1355 an agent-built panel on Windows', () => {
  it("#1355 the app finds its panel host beside it on Windows, starts it in the environment Windows gives a program, and the panel's tree reaches it", () => {
    requireWindows();
    try {
      execFileSync('cargo', ['build', '--locked', '-q', '-p', 'deep-panel-host', '-p', 'deep-app', '--features', 'deep-app/panel-check'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 20 * MINUTE });
    } catch (error) {
      blocked(`cargo could not build deep-app with panel-check and deep-panel-host: ${tilde(String((error as { stderr?: unknown }).stderr ?? error)).slice(-600)}`);
    }
    const w = makeWorld();
    const panel = join(w.dir, 'panel');
    cpSync(PANEL, panel, { recursive: true });
    const out = join(w.dir, 'report.json');
    const { HOME: _unsetOnWindows, ...env } = w.env;
    const checked = spawnSync(join(REPO, 'target', 'debug', 'deep-app.exe'), ['panel-check', '--origin', 'agent_built', '--host', join(REPO, 'target', 'debug', 'deep-panel-host.exe'), '--panel', panel, '--window', '1512x982', '--scale', '2', '--panel-area', '0,0,600,400', '--updates', '1', '--out', out], { cwd: w.dir, env, encoding: 'utf8', windowsHide: true, timeout: 5 * MINUTE });
    expect(checked.status, `deep-app panel-check exits 0: ${tilde(checked.stderr).slice(-600)}`).toBe(0);
    const report = JSON.parse(readFileSync(out, 'utf8')) as { result: string; hostPid: number | null; trees: unknown[] };
    expect([report.result, report.hostPid !== null, JSON.stringify(report.trees).includes('Quotes panel')], 'the check passes, with a host that ran and the panel\'s own text in the tree it drew').toEqual(['pass', true, true]);
  }, 25 * MINUTE);
});
