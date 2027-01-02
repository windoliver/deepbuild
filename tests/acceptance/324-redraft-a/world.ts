import { AssertionError } from 'node:assert';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { helperBuilt } from '../../../packages/evidence/src/index.ts';
import {
  answer, claimRecord, control, git, makeWorld, must, runsOf, settle, shown, startHub, tasteCalls, trustRepo, type Ev, type Hub, type Line, type Session, type World,
  type WorldOptions,
} from '../324/helpers.ts';

const SPEC_FILE = '.deepbuild/done.yaml';
const DRAFTED_SPEC = [
  'claims:', '  done:', '    checks: [unit, lint]', 'checks:',
  '  unit: { type: command, run: "node --test tests/unit.test.js", min_tests: 1 }',
  '  lint: { type: command, run: "node --check src/auth.js" }', '',
].join('\n');
const APPROVAL_MS = 120_000;
const RECORD_MS = 60_000;
const CHECKS_MS = 120_000;

export function expectThat(ok: boolean, message: string): asserts ok {
  if (!ok) throw new AssertionError({ message });
}

const specOnDisk = (w: World): string => readFileSync(join(w.repo, SPEC_FILE), 'utf8');

function checksOnDone(text: string): string[] {
  const list = /^claims:[ \t]*\n[ \t]+done:[ \t]*\n[ \t]+checks:[ \t]*\[([^\]\n]*)\]/m.exec(text);
  return (list?.[1] ?? '').split(',').map((name) => name.trim()).filter(Boolean);
}

function commitAll(w: World, message: string): string {
  git(w.tmp, w.repo, ['add', '.']);
  git(w.tmp, w.repo, ['commit', '-q', '-m', message]);
  return git(w.tmp, w.repo, ['rev-parse', 'HEAD']);
}

async function approveChecks(w: World, hub: Hub): Promise<void> {
  const words = `stop checking lint in ${basename(w.repo)}`;
  const said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS).catch((error: Error): Line => ({ refused: error.message }));
  const isItsAsk = (e: Ev): boolean => e.kind === 'ask.created' && `ask:${e.id}` === said.ask;
  const ask = typeof said.ask === 'string' ? (await settle(hub, (all) => all.some(isItsAsk), RECORD_MS)).find(isItsAsk) : undefined;
  must(ask !== undefined, `BLOCKED: the box must take "${words}" as a proposed change you approve, its ask in the record: ${JSON.stringify(said).slice(0, 600)}`);
  must(specOnDisk(w) === DRAFTED_SPEC, `BLOCKED: nothing changes before your answer, yet ${SPEC_FILE} holds ${JSON.stringify(specOnDisk(w))}`);
  const answered = await answer(w, ask, 'apply');
  must(answered.code === 0, `BLOCKED: deep inbox answer must approve the repo's checks on the trusted path: ${shown(answered)}`);
  const written = (): boolean => checksOnDone(specOnDisk(w)).join() === 'unit';
  await settle(hub, written, APPROVAL_MS);
  must(written(), `BLOCKED: the checks you approved must be written to ${SPEC_FILE}, with unit alone in the done claim: it holds ${JSON.stringify(specOnDisk(w))}`);
}

export async function openApprovedRepo(o: WorldOptions, checkFiles: Record<string, string> = {}): Promise<{ w: World; hub: Hub }> {
  must(helperBuilt(), 'BLOCKED: target/{release,debug}/deep-evidence must be built, or the hub withholds each prompt and no task opens: cargo build --locked -p deep-evidence');
  const w = makeWorld(o);
  for (const [path, bytes] of Object.entries({ [SPEC_FILE]: DRAFTED_SPEC, ...checkFiles })) {
    mkdirSync(dirname(join(w.repo, path)), { recursive: true });
    writeFileSync(join(w.repo, path), bytes);
  }
  commitAll(w, 'Draft the checks');
  await trustRepo(w);
  const hub = await startHub(w);
  await approveChecks(w, hub);
  w.base = commitAll(w, 'Commit the approved checks');
  return { w, hub };
}

export async function passedRuns(hub: Hub, ref: string, since: number, checks: readonly string[], who: string): Promise<Ev[]> {
  const passed = (all: readonly Ev[], check: string): Ev | undefined =>
    runsOf(all, ref, since).find((r) => String(r.started.data.check).includes(check) && r.finished?.data.outcome === 'passed')?.finished;
  const events = await settle(hub, (all) => checks.every((check) => passed(all, check) !== undefined), CHECKS_MS);
  return checks.map((check) => {
    const run = passed(events, check);
    const runs = runsOf(events, ref, since).map((r) => `${String(r.started.data.check)} ${String(r.finished?.data.outcome ?? 'unfinished')}`).join(', ') || 'none';
    must(run !== undefined, `BLOCKED: ${who} ${check} must pass on the claim, so its size and scope are all that is over: its runs are ${runs}`);
    return run;
  });
}

const ownStrings = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.values(value).filter((field): field is string => typeof field === 'string');
};

function listsIn(value: unknown): string[][] {
  if (Array.isArray(value)) return [value.flatMap((entry: unknown) => ownStrings(entry)), ...value.flatMap((entry: unknown) => listsIn(entry))];
  return value !== null && typeof value === 'object' ? Object.values(value).flatMap((field: unknown) => listsIn(field)) : [];
}

export async function claimLists(hub: Hub, ref: string, since: number, accepts: (list: string[]) => boolean): Promise<{ accepted: string[][]; record: Ev[] }> {
  const listsOf = (all: readonly Ev[]): string[][] => claimRecord(all, ref, since).flatMap((e) => listsIn(e.data));
  const events = await settle(hub, (all) => listsOf(all).some(accepts), RECORD_MS);
  return { accepted: listsOf(events).filter(accepts), record: claimRecord(events, ref, since) };
}

export async function tasteCallsOnceOne(hub: Hub, since: number): Promise<Ev[]> {
  return tasteCalls(await settle(hub, (all) => tasteCalls(all, since).length > 0, RECORD_MS), since);
}

export async function tasteCallsAfterStop(hub: Hub, s: Session, since: number, before: number, who: string): Promise<Ev[]> {
  const stopped = (all: readonly Ev[]): boolean => all.some((e) => e.kind === 'agent.stop' && e.session === s.id && e.log_pos > before);
  const events = await settle(hub, stopped, RECORD_MS);
  must(stopped(events), `BLOCKED: ${who} the record must hold the session's third stop before its taste calls are counted`);
  return tasteCalls(events, since);
}
