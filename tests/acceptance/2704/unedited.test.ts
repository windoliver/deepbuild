import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, git, mergeBase, none, requireReferenceGpu, unjudged, unpassed, type Expected, type Outcome } from './helpers.ts';

const AO_2516 = 'tests/acceptance/2516';
const AO_418 = 'tests/acceptance/418';
const RUN_AS_THEY_ARE = [
  `${AO_2516}/wall.test.ts`, `${AO_2516}/slab.test.ts`, `${AO_2516}/cube.test.ts`, `${AO_2516}/helpers.ts`, `${AO_2516}/tsconfig.json`,
  `${AO_2516}/redraft-ac4/cube.test.ts`, `${AO_2516}/redraft-ac4/fixtures.ts`, `${AO_2516}/redraft-ac4/reference.ts`, `${AO_2516}/redraft-ac4/tsconfig.json`,
  `${AO_418}/ao.test.ts`, `${AO_418}/helpers.ts`, `${AO_418}/tsconfig.json`,
  'tests/acceptance/1637/helpers.ts', 'tests/acceptance/379/helpers.ts',
];
const WALL_SLAB_CUBE: Expected[] = [
  { file: 'wall.test.ts', tests: 4, tags: ['AC1', 'AC2'] },
  { file: 'slab.test.ts', tests: 3, tags: ['AC3'] },
  { file: 'cube.test.ts', tests: 2, tags: ['AC4'] },
  { file: 'redraft-ac4/cube.test.ts', tests: 3, tags: ['AC4'] },
];
const OCCLUSION_418: Expected[] = [{ file: 'ao.test.ts', tests: 3, tags: ['#418.4d39a1c0', '#418.fdc46ec6', '#418.9a0b4a91'] }];

interface Report { testResults: { name: string; assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }

function runAsItIs(root: string, files: string[]): Outcome[] {
  const vitest = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
  expect(existsSync(vitest), 'vitest is installed (npm ci)').toBe(true);
  const dir = mkdtempSync(join(tmpdir(), 'deep-2704-unedited-'));
  const cache = join(REPO, root, 'node_modules');
  const hadCache = existsSync(cache);
  try {
    const report = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'NODE_ENV' && k !== 'TEST'));
    const r = spawnSync(process.execPath, [vitest, 'run', '--root', root, ...files, '--no-file-parallelism', '--reporter=json', '--outputFile', report],
      { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT - 120_000, killSignal: 'SIGKILL', env: { ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
    expect(existsSync(report), `vitest wrote its report for ${root} (exit ${String(r.status)}); stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(true);
    const at = realpathSync(join(REPO, root));
    return (JSON.parse(readFileSync(report, 'utf8')) as Report).testResults.flatMap((t) =>
      t.assertionResults.map((a): Outcome => ({ file: relative(at, existsSync(t.name) ? realpathSync(t.name) : t.name), title: a.title, status: a.status, messages: a.failureMessages })));
  } finally {
    rmSync(dir, { recursive: true, force: true });
    if (!hadCache) rmSync(cache, { recursive: true, force: true });
  }
}
function passesAsItIs(root: string, files: string[], expected: Expected[], what: string): void {
  const outcomes = runAsItIs(root, files);
  for (const o of outcomes) console.log(`#2704 ${root}/${o.file}: ${o.status}: ${o.title}`);
  const open = unpassed(outcomes, expected);
  const state = unjudged(outcomes);
  if (state) expect.fail(`${state}: ${what} could not be judged here:\n  ${open.join('\n  ')}\nthis is not a pass`);
  none(open, `${what} pass as they are, every test of them, none skipped`);
}

describe(`${AC[4]} #2516's and #418's occlusion tests pass with no edit`, () => {
  it(`${AC[4]} #2516's wall, slab and cube suites, #418's occlusion tests and the helpers they import hold no edit since the merge base`, () => {
    const base = mergeBase();
    for (const f of RUN_AS_THEY_ARE) expect(existsSync(join(REPO, f)), `${f} is present`).toBe(true);
    const changed = git(['diff', '--stat', '--exit-code', base, '--', ...RUN_AS_THEY_ARE]);
    expect(changed.status, `the files hold no edit since ${base.slice(0, 8)}, the working tree included:\n${changed.stdout}${changed.stderr}`).toBe(0);
    const configured = [AO_2516, `${AO_2516}/redraft-ac4`, AO_418].flatMap((folder) => ['vitest.config', 'vite.config', 'vitest.workspace'].flatMap((name) => ['ts', 'mts', 'js', 'mjs'].map((ext) => `${folder}/${name}.${ext}`))).filter((f) => existsSync(join(REPO, f)));
    expect(configured, 'no configuration was added beside them to change how they run').toEqual([]);
  });

  it(`${AC[4]} #2516's wall, slab and cube suites pass with no edit at every setting`, async () => {
    await requireReferenceGpu();
    passesAsItIs(AO_2516, ['wall.test.ts', 'slab.test.ts', 'cube.test.ts'], WALL_SLAB_CUBE, '#2516\'s wall, slab and cube suites');
  }, TIMEOUT);

  it(`${AC[4]} #418's three occlusion tests pass with no edit: direct light within 0.5%, no occlusion depth from a see-through item, and one pixel hash for a still frame however it was reached`, async () => {
    await requireReferenceGpu();
    passesAsItIs(AO_418, ['ao.test.ts'], OCCLUSION_418, '#418\'s three occlusion tests');
  }, TIMEOUT);
});
