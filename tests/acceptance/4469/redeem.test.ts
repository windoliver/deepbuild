import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';

const AC = 'AC2 #4469.5a95e8a0';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HUB_PEOPLE = join(REPO, 'packages/hub/dist/people.js');
const UNLOCKED_PEOPLE = fileURLToPath(new URL('./fixtures/unlocked-people/people.mjs', import.meta.url));
const REDEEMER = fileURLToPath(new URL('./redeemer.mjs', import.meta.url));
const INVITES = 60;
const GAP_MS = 25;
const made: string[] = [];
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function runStep(module: string, root: string, step: string, args: string[], input?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [REDEEMER, module, root, step, ...args], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(Error(`BLOCKED: ${step} with ${module} on ${root} exited ${code}: ${err.slice(-2000)}`));
      try { resolve(JSON.parse(out)); } catch { reject(Error(`BLOCKED: ${step} printed no JSON: ${out.slice(0, 500)} ${err.slice(-1000)}`)); }
    });
    child.stdin.end(input === undefined ? '' : JSON.stringify(input));
  });
}

async function redeemsOfEachInviteByTwoRacers(module: string): Promise<number[]> {
  if (!existsSync(module)) throw Error(`BLOCKED: no ${module}; run npm run build --workspaces`);
  const root = mkdtempSync(join(tmpdir(), 'ac4469-people-'));
  made.push(root);
  const secrets = await runStep(module, root, 'invite', [String(INVITES)]) as string[];
  const startAt = Date.now() + 2000;
  const [a, b] = await Promise.all(['racer-a', 'racer-b'].map((key) => runStep(module, root, 'redeem', [String(startAt), String(GAP_MS), key], secrets))) as [(string | null)[], (string | null)[]];
  return secrets.map((_, i) => Number(a[i] !== null) + Number(b[i] !== null));
}

it(`${AC} two processes redeeming each of ${INVITES} single-use invites at the same instant on one hub root succeed once per invite, never twice`, async () => {
  const counts = await redeemsOfEachInviteByTwoRacers(HUB_PEOPLE);
  const twice = counts.flatMap((n, i) => (n > 1 ? [i] : []));
  expect(twice, `invites redeemed twice by the two concurrent redeem() calls: ${twice.join(', ')}`).toEqual([]);
  const never = counts.flatMap((n, i) => (n === 0 ? [i] : []));
  expect(never, `valid invites neither racer could redeem: ${never.join(', ')}`).toEqual([]);
}, 120_000);

it(`${AC} the same race against a planted unlocked read-modify-write people.json redeem finds an invite redeemed twice`, async () => {
  const counts = await redeemsOfEachInviteByTwoRacers(UNLOCKED_PEOPLE);
  expect(counts.filter((n) => n > 1).length, `the planted unlocked people.json redeem must be caught redeeming an invite twice; counts: ${counts.join(' ')}`).toBeGreaterThan(0);
}, 120_000);
