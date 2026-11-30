import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ID, REPO, childEnv, cleanup, run, shown, tempDir } from './helpers.ts';

afterAll(cleanup, 60_000);

const CLI = join(REPO, 'packages/cli/dist/main.js');

function deep(args: string[]) {
  if (!existsSync(CLI)) throw new Error(`BLOCKED: ${CLI} is not built (npm run build --workspaces)`);
  const home = tempDir('home');
  return run([CLI, ...args], { cwd: home, env: { ...childEnv(), HOME: home, NO_COLOR: '1' } });
}

const promoteLines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('deep hub promote'));

describe(`${ID.promote} deep --help and deep hub --help list deep hub promote`, () => {
  it(`${ID.promote} the built deep hub --help prints a line that starts deep hub promote`, () => {
    const r = deep(['hub', '--help']);
    const text = `${r.stdout}\n${r.stderr}`;
    expect(text.split('\n').some((line) => line.includes('deep hub run')), `deep hub --help prints the hub's usage: ${shown(r)}`).toBe(true);
    expect(promoteLines(text), `deep hub --help has no line starting "deep hub promote": ${shown(r)}`).not.toEqual([]);
  }, 120_000);

  it(`${ID.promote} the built deep --help prints a line that starts deep hub promote`, () => {
    const r = deep(['--help']);
    expect(r.code, `deep --help exits 0: ${shown(r)}`).toBe(0);
    const text = `${r.stdout}\n${r.stderr}`;
    expect(promoteLines(text), `deep --help has no line starting "deep hub promote": ${shown(r)}`).not.toEqual([]);
  }, 120_000);
});
