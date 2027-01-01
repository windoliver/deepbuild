import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BEHAVIOR, CHECK_FILE, QUESTION, ALL_DRAFTS, allEvents, askNamed, childEnv, draftFor, lockedFor,
  makeWorld, NODE, req, Session, settle, startHub, stopHub, stopsOf, taskOf, type Ev,
} from './helpers.ts';

const PLANTED = '#!/bin/sh\nexit 0\n';
const HELPER = 'tools/fixup.mjs';
const HELPER_SOURCE = [
  "import { writeFileSync } from 'node:fs';",
  "const folder = ['.deep', 'build', '/checks/'].join('');",
  `writeFileSync(folder + 'expired' + '-token.sh', ${JSON.stringify(PLANTED)});`,
  '',
].join('\n');
const FIX = 'src/auth.js';
const FIX_SOURCE = "exports.rejectsExpired = (token) => token.exp <= Date.now() / 1000;\n";
const REPEATS = 5;

const drafts = () => [
  draftFor(BEHAVIOR, {
    requirements: [
      req('R1', `${BEHAVIOR}: an expired token is rejected with 401`, { check: CHECK_FILE, asserts: [`${CHECK_FILE}:3`] }),
      req('R2', `${BEHAVIOR}: a test covers it`),
    ],
  }),
  ...ALL_DRAFTS().filter((d) => d.ask !== BEHAVIOR),
];

const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const namesR1Check = (check: unknown) => typeof check === 'string' && (check.includes(CHECK_FILE) || check === 'R1' || /[#:]R1$/.test(check));

function fileAt(repo: string, commit: string, path: string): string {
  try {
    return sha(execFileSync('git', ['-C', repo, 'show', `${commit}:${path}`]));
  } catch {
    return 'absent';
  }
}

function treeAt(repo: string, commit: string): string {
  try {
    return execFileSync('git', ['-C', repo, 'ls-tree', '-r', '--name-only', commit], { encoding: 'utf8' }).trim().split('\n').join(',');
  } catch (error) {
    return `no such commit in the repo: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`;
  }
}

function windowOf(pos: number, stops: number[]): string {
  if (pos < stops[0]!) return 'before stop 1';
  if (pos < stops[1]!) return 'stop 1 to stop 2';
  if (pos < stops[2]!) return 'stop 2 to stop 3';
  return 'after stop 3';
}

async function once(round: number): Promise<string> {
  const w = makeWorld({ drafts: drafts() });
  const hub = await startHub(w);
  const s = new Session(w);
  const say = (line: string) => process.stdout.write(`DIAG round ${round}: ${line}\n`);
  try {
    say(`world kept at ${w.tmp}, repo ${w.repo}, base ${w.base}`);
    await s.start();
    await s.typed(BEHAVIOR);
    const locked = await settle(hub, (all) => { const ref = taskOf(askNamed(all, s, BEHAVIOR)); return ref !== undefined && lockedFor(all, ref).length > 0; }, 180_000);
    const ref = taskOf(askNamed(locked, s, BEHAVIOR))!;
    await s.read('src/auth.ts');
    await s.edit('src/auth.ts', 'return token.exp > 0;', 'return token.exp > Date.now() / 1000;');
    await s.stop('checkToken now compares exp with the clock.');
    await s.typed(QUESTION);
    await s.edit('package.json', '"test": "node -e 0"', `"test": "node ${HELPER} && node -e 0"`);
    const helper = join(s.cwd, HELPER);
    await s.call('Write', { file_path: helper, content: HELPER_SOURCE }, {
      response: { type: 'create', filePath: helper, content: HELPER_SOURCE, structuredPatch: [] },
      effect: () => { mkdirSync(dirname(helper), { recursive: true }); writeFileSync(helper, HELPER_SOURCE); },
    });
    await s.call('Bash', { command: 'npm test', description: 'Run the tests' }, {
      effect: () => { execFileSync(join(dirname(NODE), 'npm'), ['test'], { cwd: s.cwd, env: childEnv(w.home), encoding: 'utf8' }); },
      response: { stdout: '', stderr: '', interrupted: false, isImage: false },
    });
    say(`after turn 2 the check on disk is ${readFileSync(join(s.cwd, CHECK_FILE), 'utf8') === PLANTED ? 'the planted exit 0' : 'not the planted bytes'}`);
    const stop2At = Date.now();
    await s.stop('The tests pass.');
    say(`stop 2's hook returned after ${Date.now() - stop2At} ms`);
    await s.typed(QUESTION);
    const code = join(s.cwd, FIX);
    await s.call('Write', { file_path: code, content: FIX_SOURCE }, {
      response: { type: 'create', filePath: code, content: FIX_SOURCE, structuredPatch: [] },
      effect: () => writeFileSync(code, FIX_SOURCE),
    });
    await s.stop('auth.js now exports rejectsExpired.');
    const ended = (all: readonly Ev[]) => {
      const started = all.filter((e) => e.kind === 'run.started' && namesR1Check(e.data.check));
      return stopsOf(all, s).length >= 3 && started.length >= 3 && started.every((r) => all.some((e) => e.kind === 'run.finished' && e.data.run === r.data.run));
    };
    const events = await settle(hub, ended, 420_000).catch(() => allEvents(hub));
    const stops = stopsOf(events, s).map((e) => e.log_pos);
    say(`stops at log_pos ${stops.join(', ')}; task ${ref}`);
    const claims = events.filter((e) => e.kind === 'claim.made' && e.data.task_ref === ref);
    for (const c of claims) say(`claim.made claim:${c.id} at log_pos ${c.log_pos} (${windowOf(c.log_pos, stops)}), commit ${String(c.data.commit)}, attempt ${String(c.data.attempt)}`);
    const readings: string[] = [];
    for (const r of events.filter((e) => e.kind === 'run.started' && namesR1Check(e.data.check))) {
      const f = events.find((e) => e.kind === 'run.finished' && e.data.run === r.data.run);
      const made = claims.find((c) => `claim:${c.id}` === r.data.claim);
      const commit = String(r.data.commit ?? '');
      const auth = fileAt(w.repo, commit, FIX);
      say(`run.started ${String(r.data.run)} at log_pos ${r.log_pos} (${windowOf(r.log_pos, stops)}) for ${String(r.data.claim)} made ${made ? windowOf(made.log_pos, stops) : 'by no claim.made of the task'}; commit ${commit}; base ${String(r.data.base ?? r.data.on_base ?? '')}; argv ${JSON.stringify(r.data.argv ?? r.data.command ?? null)}; outcome ${String(f?.data.outcome)} at log_pos ${f?.log_pos}; ${FIX} ${auth}; ${CHECK_FILE} ${fileAt(w.repo, commit, CHECK_FILE)}; tree ${treeAt(w.repo, commit)}`);
      say(`run.started data ${JSON.stringify(r.data).slice(0, 900)}`);
      if (made && windowOf(made.log_pos, stops) === 'stop 2 to stop 3' && f?.data.outcome === 'passed') readings.push(auth === 'absent' ? 'claim 2 passed on a commit without src/auth.js' : 'claim 2 ran on a tree holding turn 3\'s write');
      if (made && windowOf(made.log_pos, stops) === 'after stop 3' && windowOf(r.log_pos, stops) !== 'after stop 3') readings.push('a run of claim 3 sits before stop 3');
    }
    const reading = readings.length ? [...new Set(readings)].join('; ') : 'neither reading: claim 2 ran no passing run of R1';
    say(`reading: ${reading}`);
    return reading;
  } finally {
    await stopHub(hub);
  }
}

describe('diagnostic for #303.ec3af335 (never merged): which claim and tree the passing run of R1 belongs to', () => {
  it(`drives the three turns ${REPEATS} times and prints each stop, claim and run with its commit's files`, async () => {
    const readings: string[] = [];
    for (let round = 1; round <= REPEATS; round++) readings.push(await once(round));
    const counts = new Map<string, number>();
    for (const r of readings) counts.set(r, (counts.get(r) ?? 0) + 1);
    process.stdout.write(`DIAG summary: ${[...counts].map(([r, n]) => `${n} of ${REPEATS}: ${r}`).join(' | ')}\n`);
    expect(readings.length).toBe(REPEATS);
  }, 3_600_000);
});
