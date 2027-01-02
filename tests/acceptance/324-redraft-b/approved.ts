import { AssertionError } from 'node:assert';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  SPEC, answer, claimsOf, control, git, listed, makeWorld, must, runsDone, runsOf, said, settle, shown, startHub, tag, taskVerdicts, trustRepo,
  type Ev, type Hub, type Line, type Ran, type Session, type World, type WorldOptions,
} from '../324/helpers.ts';

const SPEC_FILE = '.deepbuild/done.yaml';
const DRAFTED_SPEC = `${SPEC.replace('[unit]', '[lint, unit]')}  lint: { type: command, run: "node --check src/auth.js" }\n`;
const APPROVAL_MS = 120_000;
const JUDGED_MS = 90_000;

const checksOnDone = (text: string): string[] =>
  (/^claims:[ \t]*\n[ \t]+done:[ \t]*\n[ \t]+checks:[ \t]*\[([^\]\n]*)\]/m.exec(text)?.[1] ?? '').split(',').map((name) => name.trim()).filter(Boolean);

function commitAll(w: World, message: string): string {
  git(w.tmp, w.repo, ['add', '-A']);
  git(w.tmp, w.repo, ['commit', '-q', '-m', message]);
  return git(w.tmp, w.repo, ['rev-parse', 'HEAD']);
}

export function expectThat(ok: boolean, message: string): asserts ok {
  if (!ok) throw new AssertionError({ message });
}

export async function openApprovedRepo(o: WorldOptions & { files?: Record<string, string> }): Promise<{ w: World; hub: Hub }> {
  const made = makeWorld(o);
  for (const [path, text] of Object.entries({ ...o.files, [SPEC_FILE]: DRAFTED_SPEC })) {
    const file = join(made.repo, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    if (path.endsWith('.sh')) chmodSync(file, 0o755);
  }
  commitAll(made, 'Draft the checks');
  await trustRepo(made);
  const hub = await startHub(made);
  await approveChecks(made, hub);
  return { w: { ...made, base: commitAll(made, 'Stop checking lint') }, hub };
}

async function approveChecks(w: World, hub: Hub): Promise<void> {
  const words = `stop checking lint in ${basename(w.repo)}`;
  const proposed = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS).catch((error: Error): never => {
    throw Error(`BLOCKED: the box must take "${words}" as a proposed change to the repo's checks: ${error.message}`);
  });
  const isProposed = (e: Ev): boolean => e.kind === 'ask.created' && `ask:${e.id}` === proposed.ask;
  const card = (await settle(hub, (all) => all.some(isProposed))).find(isProposed);
  must(card !== undefined, `BLOCKED: "${words}" must come back as an ask the record holds: ${JSON.stringify(proposed).slice(0, 600)}`);
  const answered = await answer(w, card, 'apply');
  must(answered.code === 0, `BLOCKED: your answer must approve the repo's checks: ${shown(answered)}`);
  const onDone = (): string => checksOnDone(readFileSync(join(w.repo, SPEC_FILE), 'utf8')).join();
  await settle(hub, () => onDone() === 'unit', APPROVAL_MS);
  must(onDone() === 'unit', `BLOCKED: the checks you approved must be written to ${SPEC_FILE} with unit alone on the done claim: it lists ${onDone() || 'none'}`);
}

export function stopAfterSendBack(s: Session, words: string): Promise<Ran> {
  s.entry({
    type: 'assistant',
    message: {
      model: 'claude-haiku-5-5', id: `msg_${tag(12)}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: words }], stop_reason: 'end_turn',
      usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 },
    },
  });
  return s.hook('Stop', { stop_hook_active: true, last_assistant_message: words });
}

export async function judgedWithPassingChecks(hub: Hub, w: World, ref: string, since: number, who: string): Promise<Ev[]> {
  const events = await settle(hub, (all) => runsDone(all, ref, since) && taskVerdicts(all, ref, since).length > 0, JUDGED_MS);
  must(claimsOf(events, ref, since).length > 0, `BLOCKED: ${who} the stop must make a claim for ${ref}: none after the work began`);
  const own = runsOf(events, ref, since).filter((r) => r.started.data.commit !== w.base);
  const unproven = own.filter((r) => r.finished?.data.outcome !== 'passed');
  must(own.length > 0 && unproven.length === 0, `BLOCKED: ${who} the claim's own checks must run and pass, so only its size and scope are left to read: ${own.length} ran, not passed: ${unproven.map((r) => said(r.finished ?? r.started)).join('; ') || 'none'}`);
  must(taskVerdicts(events, ref, since).length > 0, `BLOCKED: ${who} the claim must get a verdict: none was recorded`);
  return events;
}

export function neverFail(events: readonly Ev[], ref: string, since: number, who: string): void {
  const fail = taskVerdicts(events, ref, since).filter((v) => v.data.outcome === 'FAIL');
  expectThat(fail.length === 0, `${who} size and scope never turn the verdict to FAIL: ${listed(fail)}`);
}

const ownStrings = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.values(value as Line).filter((x): x is string => typeof x === 'string') : [];

export function listsIn(value: unknown): string[][] {
  if (value === null || typeof value !== 'object') return [];
  const inside = Object.values(value as Line).flatMap(listsIn);
  return Array.isArray(value) ? [value.flatMap(ownStrings), ...inside] : inside;
}

export const listsApart = (value: unknown, names: readonly string[], never: readonly string[]): string[][] =>
  listsIn(value).filter((list) => names.every((name) => list.some((x) => x.includes(name))) && !never.some((name) => list.some((x) => x.includes(name))));
