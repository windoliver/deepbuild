import { spawnSync } from 'node:child_process';
import { constants, cpSync, existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const FILE = 'packages/evidence/test/evidence.test.ts';
const SUITE = 'the scrub by field name';
const TEST = 'keeps JSON parseable, plain and escaped once, with every secret-named value masked and the rest unchanged';
const LANE_LIMIT_MS = 40 * 60_000;
const UNIT_LANE_ON_THE_TEST = `import { checks, runLanes } from './scripts/lanes.mjs';
const unit = checks.find(({ name }) => name === 'unit');
process.exitCode = runLanes([{ ...unit, commands: [[...unit.commands[0], ${JSON.stringify(FILE)}, '-t', ${JSON.stringify(`${SUITE} > ${TEST}`)}]] }]);
`;

const scratch: string[] = [];
afterEach(() => { for (const folder of scratch.splice(0)) rmSync(folder, { recursive: true, force: true }); }, 10 * 60_000);

function copyCheckoutWithNoTarget(): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6033-')));
  scratch.push(folder);
  const copy = join(folder, 'checkout');
  cpSync(CHECKOUT, copy, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE, filter: (source) => !['.git', 'target', 'node_modules'].includes(relative(CHECKOUT, source)) });
  symlinkSync(realpathSync(join(CHECKOUT, 'node_modules')), join(copy, 'node_modules'));
  return copy;
}

const builtEvidence = (copy: string): string[] => ['debug', 'release'].map((profile) => join(copy, 'target', profile, 'deep-evidence')).filter((path) => existsSync(path));

const laneEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:VITEST|GIT_|DEEP_PROOF|NODE_TEST_CONTEXT)/.test(key)));

it('a unit lane run in a checkout whose target/ holds no deep-evidence passes the scrub-by-field-name JSON test, with no cargo build before it #6033.1d317e84', () => {
  const copy = copyCheckoutWithNoTarget();
  expect(builtEvidence(copy)).toEqual([]);
  const lane = spawnSync(process.execPath, ['--input-type=module', '-e', UNIT_LANE_ON_THE_TEST], { cwd: copy, env: laneEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: LANE_LIMIT_MS });
  const output = `${lane.stdout}\n${lane.stderr}`.replace(/\u001b\[[\d;]*m/g, '');
  const verdicts = output.split('\n').filter((line) => /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE) unit\b/.test(line));
  expect(verdicts, lane.stderr).toEqual([expect.stringMatching(/^PASS unit \(/)]);
  expect(output).toMatch(/Tests\s+1 passed/);
}, LANE_LIMIT_MS + 60_000);
