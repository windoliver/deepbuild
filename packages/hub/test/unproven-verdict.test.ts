import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { CLI, NODE, allEvents, childEnv, run, startHub, stopHub, type Ev, type Hub, type World } from '../../../tests/acceptance/322/helpers.ts';
import { AUDIT, CLEAN, DOC1, Session, TEST_MS, cleanup, drawAndStop, judgedBy, openTask, openWorld, sayVerdicts, settle, type Line } from '../../../tests/acceptance/1723/helpers.ts';

afterEach(cleanup, 60_000);

const held = (digit: string): Line => ({ sha256: digit.repeat(64), license: { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a hub test' } });
const madeFrom = (digit: string, input: string): Line => ({ ...held(digit), made_by: { tool: 'stub', version: '1.0.0', input } });
const SCENE: Line = { ...CLEAN, assets: { source: held('a'), output: madeFrom('c', 'source'), second: madeFrom('d', 'output') } };

async function drawnByAnEarlierHubThatListedNothing(w: World, hub: Hub): Promise<Hub> {
  const earlier = new Session(w);
  await earlier.start();
  await earlier.show(DOC1, SCENE, 'the earlier session');
  const [listing] = (await allEvents(hub)).filter((e) => e.kind === 'doc.patched').map((e) => (e as { evidence?: string[] }).evidence?.at(1));
  expect(listing, "the revision's event names its listing").toMatch(/^[0-9a-f]{64}$/);
  await stopHub(hub);
  rmSync(join(w.root, 'evidence', listing!.slice(0, 2), listing!.slice(2)));
  return startHub(w);
}

async function passedOn(w: World, hub: Hub, document: Line): Promise<{ session: string; claim: string; verdict: Ev }> {
  const s = new Session(w);
  const { claim } = await drawAndStop(hub, s, await openTask(hub, s, 'the claim'), DOC1, document, 'the claim');
  const last = (all: readonly Ev[]): Ev | undefined => judgedBy(all, claim).at(-1);
  const events = await settle(hub, (all) => last(all)?.data.outcome === 'PASS', 480_000);
  const verdict = last(events);
  expect(verdict?.data.outcome, sayVerdicts(judgedBy(events, claim))).toBe('PASS');
  return { session: s.id, claim, verdict: verdict! };
}

async function read(w: World, session: string, claim: string): Promise<{ line: string; receipt: string[] }> {
  const deep = (...args: string[]) => run(NODE, [CLI, ...args], { env: childEnv(w.home), cwd: w.home, timeoutMs: 120_000 });
  const status = await deep('status', '--json');
  const { rows } = JSON.parse(status.stdout) as { rows: { id: string; verdict?: string }[] };
  const report = await deep('report', claim);
  const page = readFileSync(join(w.home, report.stdout.trim().slice(2)), 'utf8');
  return { line: rows.find((r) => r.id === session)?.verdict ?? '', receipt: page.split('\n').filter((l) => l.includes('may be older than')) };
}

it('a claim that passes on a scene with files nothing shows are up to date names them in its verdict, its line and its receipt, also after a restart', async () => {
  const opened = await openWorld([AUDIT]);
  const hub = await drawnByAnEarlierHubThatListedNothing(opened.w, opened.hub);
  const { session, claim, verdict } = await passedOn(opened.w, hub, { ...SCENE, title: 'The crate, drawn again' });
  const doc = `doc:${DOC1}`;
  expect(verdict.data.unproven).toEqual([{ doc, entry: 'output', input: 'source' }, { doc, entry: 'second', input: 'output' }]);
  const before = await read(opened.w, session, claim);
  expect(before.line).toContain('unproven: output +1');
  expect(before.receipt).toEqual([`${doc}: output may be older than source, which it was made from`, `${doc}: second may be older than output, which it was made from`]);

  await stopHub(hub);
  await startHub(opened.w);
  expect(await read(opened.w, session, claim)).toEqual(before);
}, TEST_MS);

it('a claim that passes on a scene whose files are all shown to be up to date names none, and its event keeps its version', async () => {
  const { w, hub } = await openWorld([AUDIT]);
  const { session, claim, verdict } = await passedOn(w, hub, SCENE);
  expect([verdict.v, 'unproven' in verdict.data]).toEqual([1, false]);
  const { line, receipt } = await read(w, session, claim);
  expect(line).toMatch(/^PASS /);
  expect([line.includes('unproven'), receipt]).toEqual([false, []]);
}, TEST_MS);
