import { expect, it, vi } from 'vitest';
import { Canvas } from '../../../packages/hub/src/canvas.ts';
import { core } from './canvas-core.ts';

vi.mock('node:child_process', async (original) => {
  const real = await original<typeof import('node:child_process')>();
  const { CORE_PATH, standInProcess } = await import('./canvas-core.ts');
  return { ...real, spawn: (file: string, ...rest: unknown[]) => (CORE_PATH.test(file) ? standInProcess() : (real.spawn as (...a: unknown[]) => unknown)(file, ...rest)) };
});
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const { CORE_PATH } = await import('./canvas-core.ts');
  return { ...real, existsSync: (path: string) => CORE_PATH.test(String(path)) || real.existsSync(path) };
});

const AC = '#4430.d4faa46c';
const DOC_A = '01JB4430AAAAAAAAAAAAAAAAAA';
const DOC_B = '01JB4430BBBBBBBBBBBBBBBBBB';
const FLOOD = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'];
const OBSOLETE = FLOOD.slice(1, -1);
const NEWEST = FLOOD.at(-1)!;

type Reply = { reply: Record<string, unknown> };
const world = {
  sessions: [{ id: 'A', thread: 'A', name: 'Session A' }, { id: 'B', thread: 'B', name: 'Session B' }],
  record: {}, file: {}, docs: [DOC_A, DOC_B],
};
const revision = (session: string, doc: string, title: string) => ({ call: 'deep_show', session, doc, document: { format: 'deep.canvas/1', id: doc, profile: 'figure', title } });
const madeFor = (answer: Reply): unknown => answer.reply['made_for'];

async function floodAndOneCall(): Promise<{ answers: Map<string, Reply>; inFlightAtB: string[] }> {
  const canvas = new Canvas('/nonexistent-evidence');
  const answers = new Map<string, Reply>();
  const pending: Promise<void>[] = [];
  const send = (session: string, doc: string, title: string): void => {
    pending.push(canvas.call(world, revision(session, doc, title)).then((answer) => { answers.set(title, answer); }));
  };
  core.holdAnswerTo(FLOOD[0]!);
  send('A', DOC_A, FLOOD[0]!);
  await core.read(FLOOD[0]!);
  for (const title of FLOOD.slice(1)) send('A', DOC_A, title);
  const inFlightAtB = core.reads.filter((title) => !answers.has(title));
  send('B', DOC_B, 'B1');
  core.release();
  await Promise.all(pending);
  canvas.close();
  return { answers, inFlightAtB };
}

const run = floodAndOneCall();

it(`${AC} under the F-34 workload, session A's obsolete intermediate revisions coalesce to its latest: ${OBSOLETE[0]} to ${OBSOLETE.at(-1)} never reach the canvas core and are answered superseded, ${NEWEST} gets its own reply`, async () => {
  const { answers } = await run;
  const because = `the canvas core read, in order: ${core.reads.join(' ')}`;
  for (const title of OBSOLETE) {
    expect(core.reads, `${title}, queued behind ${FLOOD[0]} with ${NEWEST} after it, reached the canvas core (${because})`).not.toContain(title);
    expect(answers.get(title)?.reply['outcome'], `${title} is answered superseded; it got ${JSON.stringify(answers.get(title))}`).toBe('superseded');
  }
  expect(core.reads, `${NEWEST}, session A's latest revision, reaches the canvas core (${because})`).toContain(NEWEST);
  expect(madeFor(answers.get(NEWEST)!), `${NEWEST} gets its own reply`).toBe(NEWEST);
});

it(`${AC} under the F-34 workload, session B's one call executes within 1 slot wait: the call in flight when it arrived, and none of session A's queued revisions after it`, async () => {
  const { answers, inFlightAtB } = await run;
  const at = core.reads.indexOf('B1');
  const ahead = core.reads.slice(0, Math.max(0, at)).filter((title) => title.startsWith('A'));
  expect(at, `B1 reaches the canvas core; it read, in order: ${core.reads.join(' ')}`).toBeGreaterThanOrEqual(0);
  expect(madeFor(answers.get('B1')!), 'B1 gets its own reply').toBe('B1');
  expect(inFlightAtB, `session A's revision in flight when B1 arrived`).toEqual([FLOOD[0]]);
  expect(ahead.length, `slots B1 waited for, session A's, the one in flight when it arrived (${inFlightAtB.join(' ')}) included: ${ahead.join(' ')}; the canvas core read, in order: ${core.reads.join(' ')}`).toBeLessThanOrEqual(1);
});
