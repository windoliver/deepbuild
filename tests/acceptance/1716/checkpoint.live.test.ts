import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC2, AC4, AC5 } from '../669/helpers.ts';
import { CHECKPOINT, MINUTE, NODE, REPO, removeTemp, tempDir, type Line } from './helpers.ts';

afterAll(removeTemp);

function machine(): string {
  if (process.platform !== 'linux') throw Error(`BLOCKED: ${CHECKPOINT} runs #669's and #1156's Linux twins, on Ubuntu LTS or Fedora; this machine is ${process.platform}`);
  let release = '';
  try { release = readFileSync('/etc/os-release', 'utf8'); } catch { release = ''; }
  const field = (name: string) => new RegExp(`^${name}="?([^"\\n]*)"?$`, 'm').exec(release)?.[1] ?? '';
  const name = field('PRETTY_NAME') || 'an unknown distribution';
  const ubuntuLts = field('ID') === 'ubuntu' && /\bLTS\b/.test(`${field('VERSION')} ${name}`);
  if (!ubuntuLts && field('ID') !== 'fedora') throw Error(`BLOCKED: ${CHECKPOINT} reads only Ubuntu LTS and Fedora; this machine is ${name}`);
  if (process.env.DEEP_HARNESS_LIVE !== '1') throw Error(`BLOCKED: ${CHECKPOINT} starts real Claude Code sessions on your plan; run it by hand with DEEP_HARNESS_LIVE=1`);
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) throw Error(`BLOCKED: ${CHECKPOINT} signs its sessions in with CLAUDE_CODE_OAUTH_TOKEN (make one with \`claude setup-token\`)`);
  return name;
}

interface Result { fullName: string; status: string; failureMessages?: string[] }
function suite(root: string, filter?: string): Promise<{ results: Result[]; code: number | null; tail: string }> {
  const out = join(tempDir('dh1716-live-'), 'report.json');
  const args = [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', '--root', root, 'session.live.test.ts', '--reporter=json', '--outputFile', out, ...(filter ? ['-t', filter] : [])];
  return new Promise((resolve) => {
    const child = spawn(NODE, args, { cwd: REPO, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { text = (text + chunk).slice(-4000); });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { text = (text + chunk).slice(-4000); });
    child.on('close', (code) => {
      let report: Line | undefined;
      try { report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) as Line : undefined; } catch { report = undefined; }
      const results = ((report?.testResults ?? []) as { assertionResults?: Result[] }[]).flatMap((file) => file.assertionResults ?? []);
      resolve({ results, code, tail: text });
    });
  });
}

const failures = (results: Result[]) => results.filter((r) => r.status !== 'passed').map((r) => `${r.fullName}: ${r.status} ${(r.failureMessages ?? []).join(' ').slice(0, 600)}`);

describe('#1716 the live checkpoints pass on Linux with the scripted session following its script', () => {
  it(`${CHECKPOINT} (live, Linux) #669's AC2, AC4 and AC5 and #1156's checkpoint pass on this Ubuntu LTS or Fedora machine through their Linux twins, each harness run reading PASS`, async () => {
    const name = machine();
    const ids = [AC2, AC4, AC5];
    const coupon = await suite(join(REPO, 'tests/acceptance/669/linux'), ids.map((id) => id.replace('.', '\\.')).join('|'));
    const risky = await suite(join(REPO, 'tests/acceptance/1156/linux'));
    const problems: string[] = [];
    for (const id of ids) if (!coupon.results.some((r) => r.fullName.includes(id) && r.status === 'passed')) problems.push(`${CHECKPOINT} on ${name}: #669's ${id} must pass through its Linux twin`);
    problems.push(...failures(coupon.results).map((f) => `${CHECKPOINT} on ${name}: #669's Linux twin: ${f}`));
    if (!risky.results.length) problems.push(`${CHECKPOINT} on ${name}: #1156's Linux twin reported no test (exit ${risky.code}): ${risky.tail}`);
    problems.push(...failures(risky.results).map((f) => `${CHECKPOINT} on ${name}: #1156's Linux twin: ${f}`));
    if (coupon.code !== 0) problems.push(`${CHECKPOINT} on ${name}: #669's Linux twin exited ${coupon.code}: ${coupon.tail}`);
    if (risky.code !== 0) problems.push(`${CHECKPOINT} on ${name}: #1156's Linux twin exited ${risky.code}: ${risky.tail}`);
    expect(problems).toEqual([]);
  // deadline: #669's Linux world takes up to 40 minutes and #1156's up to 60, one after the other
  }, 150 * MINUTE);
});
