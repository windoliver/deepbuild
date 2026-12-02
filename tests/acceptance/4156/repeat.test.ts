import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { JsonValue } from '../../../packages/contracts/src/index.ts';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import { AC1, DAY, MINUTE, REPO, built, cleanup, events, git, makeWorld, requireWindows, startHub, tilde, type Ev, type Hub, type Line, type World } from './helpers.ts';

afterAll(cleanup, 3 * MINUTE);

interface Job { name: string; wake: string; script: string; check: string; seen: boolean }
interface Ended { verdict?: string; noop?: boolean; cause: string }
interface Scene { w: World; hub: Hub; folders: Map<string, string>; inputs: Map<string, string>; ended: Map<string, Ended>; all: Ev[] }

const COPY = '.deepbuild/tools/copies.exe';
const JOBS: Job[] = [
  { name: 'quiet', wake: 'echo "nothing new"\n', script: `${COPY} "$1" report.txt\n`, check: `${COPY} report.txt .deepbuild/checked.txt\n`, seen: true },
  { name: 'passes', wake: 'echo new\n', script: `${COPY} "$1" report.txt\n`, check: `${COPY} report.txt .deepbuild/checked.txt\n`, seen: false },
  { name: 'check-fails', wake: 'echo new\n', script: `${COPY} "$1" report.txt\n`, check: 'exit 1\n', seen: false },
  { name: 'script-fails', wake: 'echo new\n', script: 'exit 4\n', check: `${COPY} report.txt .deepbuild/checked.txt\n`, seen: false },
];

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const keyOf = (name: string): string => sha256(`dh4156 repeat job ${name}`);
const scheduleOf = (key: string): string => `ext.briefs.job_${key.slice(0, 12)}`;

function briefOf(wake: string, input: string): Line {
  const drafted = JSON.parse(readFileSync(join(REPO, 'packages', 'contracts', 'fixtures', 'brief.drafted@3', '02.json'), 'utf8')) as { data: { brief: Line } };
  const brief = drafted.data.brief;
  return { ...brief, held: [], every: 'day', watch: input, wake: { ...(brief.wake as Line), test: wake } };
}

function workspaceFor(w: World, job: Job, copies: string): string {
  const folder = join(w.dir, 'jobs', job.name);
  mkdirSync(join(folder, '.deepbuild', 'checks'), { recursive: true });
  mkdirSync(join(folder, '.deepbuild', 'tools'), { recursive: true });
  writeFileSync(join(folder, '.deepbuild', 'wake.sh'), job.wake);
  writeFileSync(join(folder, '.deepbuild', 'job.sh'), job.script);
  writeFileSync(join(folder, '.deepbuild', 'checks', 'report.sh'), job.check);
  copyFileSync(copies, join(folder, COPY));
  writeFileSync(join(folder, 'README.md'), `# ${job.name}\n`);
  git(w, folder, ['init', '-q', '-b', 'main']);
  git(w, folder, ['add', '-A']);
  git(w, folder, ['commit', '-q', '-m', 'The job']);
  return folder;
}

async function seedAppliedJobs(w: World, folders: Map<string, string>, inputs: Map<string, string>): Promise<void> {
  mkdirSync(w.root, { recursive: true });
  let ts = Date.now() - 2 * DAY;
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: () => ts });
  const core = { writer: 'core', actor: 'you', scope: 'you' };
  const append = async (kind: string, v: number, data: Line, subject?: string): Promise<void> => {
    ts += 1;
    await record.append(core, { v, id: ulid(ts), kind, ts, data: data as JsonValue, ...(subject ? { subject } : {}) });
  };
  try {
    for (const job of JOBS) {
      const key = keyOf(job.name);
      const ask = `ask:${ulid(ts + 2)}`;
      const folder = folders.get(job.name)!;
      const input = inputs.get(job.name)!;
      const heading = `every day, write the ${job.name} report from the attached file`;
      await append('brief.made', 1, { step: 'asked', key, heading, words: heading, links: [], files: [input] });
      await append('brief.drafted', 3, { key, ask, heading, brief: briefOf(job.wake, input) }, ask);
      await append('brief.made', 1, { step: 'made', key, project: `dh4156-${job.name}`, folder }, ask);
      await append('brief.made', 1, { step: 'applied', key, project: `dh4156-${job.name}`, folder, tasks: [] }, ask);
      if (job.seen) {
        const jobDir = join(w.root, 'jobs', `brief-${key.slice(0, 12)}`);
        mkdirSync(jobDir, { recursive: true });
        writeFileSync(join(jobDir, 'last'), readFileSync(input));
      }
    }
  } finally {
    await record.close();
  }
}

async function runRepeatJobs(plant?: string): Promise<Scene> {
  requireWindows();
  const w = makeWorld();
  const copies = built(w, 'copies');
  const folders = new Map<string, string>();
  const inputs = new Map<string, string>();
  for (const job of JOBS) {
    folders.set(job.name, workspaceFor(w, job, copies));
    const input = join(w.dir, 'inputs', `${job.name}.csv`);
    mkdirSync(dirname(input), { recursive: true });
    writeFileSync(input, `month,amount\n2026-12,${job.name.length * 10}\n`);
    inputs.set(job.name, input);
  }
  await seedAppliedJobs(w, folders, inputs);
  const hub = await startHub(w, { DEEP_HUB_PLANT: plant });
  const ended = new Map<string, Ended>();
  let all: Ev[] = [];
  const schedules = new Map(JOBS.map((job) => [scheduleOf(keyOf(job.name)), job.name]));
  const deadline = Date.now() + 5 * MINUTE;
  while (ended.size < JOBS.length && Date.now() < deadline) {
    all = await events(hub);
    for (const e of all) {
      const name = schedules.get(String(e.data.schedule));
      if (e.kind === 'schedule.run' && e.data.phase === 'ended' && name && !ended.has(name)) ended.set(name, e.data as unknown as Ended);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return { w, hub, folders, inputs, ended, all };
}

const shown = (s: Scene, name: string): string => tilde(JSON.stringify(s.ended.get(name) ?? `no run of ${name} ended within 5 minutes`)).slice(0, 700);
const reportOf = (s: Scene, name: string): string | undefined => {
  const path = join(s.folders.get(name)!, 'report.txt');
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
};

function expectNothingNewEndsQuietly(s: Scene): void {
  const quiet = s.ended.get('quiet');
  expect(quiet?.noop, `${AC1} the job whose wake test answers nothing new ends its run as nothing new, with no model woken: ${shown(s, 'quiet')}`).toBe(true);
  expect(quiet?.verdict, `${AC1} a nothing-new run carries no verdict: ${shown(s, 'quiet')}`).toBeUndefined();
  expect(quiet?.cause, `${AC1} the nothing-new run says its wake test found nothing new: ${shown(s, 'quiet')}`).toMatch(/nothing new/);
  expect(reportOf(s, 'quiet'), `${AC1} the nothing-new run ran no script of its own: its workspace got a report`).toBeUndefined();
}

function expectScriptAndChecksDecide(s: Scene): void {
  expect(s.ended.get('passes')?.verdict, `${AC1} the job whose wake test answers new, whose script makes its report and whose check finds it, reads PASS: ${shown(s, 'passes')}`).toBe('PASS');
  expect(reportOf(s, 'passes'), `${AC1} the passing run's report, made by its script from this run's input, lands in its workspace`).toBe(readFileSync(s.inputs.get('passes')!, 'utf8'));
  const check = s.ended.get('check-fails');
  expect(check?.verdict, `${AC1} the run whose check .deepbuild/checks/report.sh exits 1 must FAIL, naming it: ${shown(s, 'check-fails')}`).toBe('FAIL');
  expect(check?.cause, `${AC1} the failed run names its check: ${shown(s, 'check-fails')}`).toContain('.deepbuild/checks/report.sh');
  expect(reportOf(s, 'check-fails'), `${AC1} nothing of a run its check failed lands in its workspace`).toBeUndefined();
  const script = s.ended.get('script-fails');
  expect(script?.verdict, `${AC1} the run whose script .deepbuild/job.sh exits 4 must FAIL, naming it: ${shown(s, 'script-fails')}`).toBe('FAIL');
  expect(script?.cause, `${AC1} the failed run names its script: ${shown(s, 'script-fails')}`).toContain('.deepbuild/job.sh');
  const turns = s.all.filter((e) => e.kind === 'job.recorded').map((e) => tilde(JSON.stringify(e.data)).slice(0, 200));
  expect(turns, `${AC1} no run of these jobs, each with its own script, woke a model`).toEqual([]);
}

let shared: Promise<Scene> | undefined;
const scene = (): Promise<Scene> => (shared ??= runRepeatJobs());

describe(`${AC1} On Windows, a repeat job's wake test answers new or nothing new, and its script and checks decide its run, as on a Mac`, () => {
  it(`${AC1} a repeat job whose wake test answers nothing new ends its run as nothing new, running no script and waking no model`, async () => {
    expectNothingNewEndsQuietly(await scene());
  }, 8 * MINUTE);

  it(`${AC1} a repeat job whose wake test answers new runs its own script, and its checks decide the run: PASS with the script's report landed, FAIL naming a check that exits 1, FAIL naming a script that exits 4`, async () => {
    expectScriptAndChecksDecide(await scene());
  }, 8 * MINUTE);

  it(`${AC1} (wrong program) a hub that reads every exit of a repeat job's script and checks on Windows as 0 (job-exits-read-as-zero) fails, naming the check that exits 1`, async () => {
    const planted = await runRepeatJobs('job-exits-read-as-zero');
    expect(() => expectScriptAndChecksDecide(planted)).toThrow(/the run whose check \.deepbuild\/checks\/report\.sh exits 1 must FAIL/);
  }, 8 * MINUTE);
});
