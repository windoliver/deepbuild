import { execFile } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { MIN, REPO } from '../1462/helpers.ts';

const ID = '#5094.db7251b1';

const cargoTest = (pkg: string, test: string): Promise<{ code: number; tail: string }> => new Promise((resolve) => {
  execFile('cargo', ['test', '--locked', '-q', '-p', pkg, '--test', test], { cwd: REPO, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => {
    const code = error ? (typeof error.code === 'number' ? error.code : -1) : 0;
    resolve({ code, tail: `${String(stdout)}\n${String(stderr)}`.slice(-3000) });
  });
});

describe(`${ID} the test that reads line-status's label still passes`, () => {
  it(`${ID} the app's line-status label test passes`, async () => {
    const r = await cargoTest('deep-app', 'acceptance_1738');
    expect(r.code, r.tail).toBe(0);
  }, 15 * MIN);
});
