import { cpSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  aimApiCallsAt, cleanup, countingListener, makeHome, needsBuilds, newSession, pointsOf, recorded, rootOf, spoolOf, spooledRequest, startHub, stopHub,
  tempDir, until, waitForExit, type Listener, type Point, type Row, type Spooled,
} from './hub.ts';

const AC = '#4418.9858deca';

afterEach(cleanup, 60_000);

interface Pristine { home: string; session: string; spooled: Spooled[]; stop: Spooled }
function spoolThreeHooks(): Pristine {
  const home = makeHome();
  const s = newSession(home);
  const start = spooledRequest(s, 'SessionStart');
  const prompt = spooledRequest(s, 'UserPromptSubmit');
  const stop = spooledRequest(s, 'StopFailure', { error: 'server_error', prompt_id: 'p1', last_assistant_message: 'API Error: Connection refused' });
  writeFileSync(join(spoolOf(home), 'spool.jsonl'), start.line + prompt.line + stop.line, { mode: 0o600 });
  return { home, session: s.id, spooled: [start, prompt, stop], stop };
}

async function copyWithListener(p: Pristine): Promise<{ home: string; listener: Listener }> {
  const home = join(tempDir(), 'h');
  cpSync(p.home, home, { recursive: true });
  const listener = await countingListener();
  aimApiCallsAt(home, listener.port);
  return { home, listener };
}

async function untilSpoolDrainedAndRecorded(home: string, ids: string[], ms: number): Promise<boolean> {
  const drained = () => !existsSync(spoolOf(home)) || !readdirSync(spoolOf(home)).some((f) => !f.startsWith('.'));
  const held = () => {
    const rows = recorded(home);
    return ids.every((id) => rows.some((r) => r.id === id));
  };
  return until(() => drained() && held(), [spoolOf(home), rootOf(home)], ms);
}

async function restartAndRead(home: string, ids: string[]): Promise<Row[]> {
  const hub = await startHub(home);
  await untilSpoolDrainedAndRecorded(home, ids, 30_000);
  await stopHub(hub);
  return recorded(home);
}

const sessionKinds = (rows: Row[], session: string) => {
  const counts = new Map<string, number>();
  for (const row of rows) if (row.text.includes(session)) counts.set(row.kind, (counts.get(row.kind) ?? 0) + 1);
  return counts;
};

interface Reference { points: Point[]; kinds: Map<string, number>; probes: number }
async function referencePass(p: Pristine): Promise<Reference> {
  const { home, listener } = await copyWithListener(p);
  const file = join(tempDir(), 'points.jsonl');
  const hub = await startHub(home, { vfs: { points: file } });
  await until(() => pointsOf(file).some((pt) => pt.kind === 'spool_removal'), [dirname(file)], 60_000);
  await stopHub(hub);
  const rows = await restartAndRead(home, p.spooled.map((h) => h.id));
  const probes = listener.connections();
  await listener.close();
  return { points: pointsOf(file), kinds: sessionKinds(rows, p.session), probes };
}

interface CutRun { cut: Point | undefined; points: Point[]; probesAtCut: number; probes: number; rows: Row[]; tries: string[] }
async function cutAndRestart(p: Pristine, cutAt: { kind: string; nth: number }, landed: (points: Point[]) => boolean): Promise<CutRun> {
  const tries: string[] = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { home, listener } = await copyWithListener(p);
    const file = join(tempDir(), 'points.jsonl');
    const hub = await startHub(home, { vfs: { points: file, cutAt } }).catch((error: Error) => error);
    if (!(hub instanceof Error) && !(await waitForExit(hub, 60_000))) {
      tries.push(`attempt ${attempt}: the hub still ran 60 s after its start; the cut at ${JSON.stringify(cutAt)} never came`);
      await stopHub(hub);
      await listener.close();
      continue;
    }
    const points = pointsOf(file);
    if (!landed(points)) {
      tries.push(`attempt ${attempt}: the cut came after ${JSON.stringify(points.at(-1))}, points ${JSON.stringify(points.slice(-6))}`);
      await listener.close();
      continue;
    }
    const probesAtCut = listener.connections();
    const rows = await restartAndRead(home, p.spooled.map((h) => h.id));
    const probes = listener.connections();
    await listener.close();
    return { cut: points.at(-1), points, probesAtCut, probes, rows, tries };
  }
  return { cut: undefined, points: [], probesAtCut: 0, probes: 0, rows: [], tries };
}

function judgeAtMostOnce(p: Pristine, ref: Reference, run: CutRun): void {
  expect(run.cut, `the hub was cut where the test asked: ${run.tries.join('; ')}`).toBeDefined();
  for (const hook of p.spooled) expect(run.rows.filter((r) => r.id === hook.id).length, `hook ${hook.id} is in the record once after the restart`).toBe(1);
  expect(run.probes, `connections to the API host the StopFailure's tryNetwork tries, across the cut run (${run.probesAtCut}) and the restart; the uncut reference made ${ref.probes}`).toBeLessThanOrEqual(1);
  const kinds = sessionKinds(run.rows, p.session);
  const extra = [...ref.kinds].filter(([kind, n]) => (kinds.get(kind) ?? 0) > n).map(([kind, n]) => `${kind}: ${kinds.get(kind)} after the cut and restart, ${n} uncut`);
  expect(extra, 'no event of the spooled session (asks, holds, readings, counters) is recorded more often than in an uncut run').toEqual([]);
}

describe(`${AC} a hub crash at spool_removal (between sync() and rmSync()) and a restart run each spooled hook's side effects at most once`, () => {
  it(`${AC} cut right after the FULL commit that precedes the spool's removal, then restarted: tryNetwork probes the API host at most once, each hook is recorded once, and no ask, hold or reading of the session repeats`, async () => {
    needsBuilds();
    const p = spoolThreeHooks();
    const ref = await referencePass(p);
    const removal = ref.points.findIndex((pt) => pt.kind === 'spool_removal');
    const full = ref.points.slice(0, removal < 0 ? ref.points.length : removal).filter((pt) => pt.kind === 'commit' && pt.mode === 'full').at(-1);
    expect(full, `the uncut reference made a FULL commit before the spool's removal: ${JSON.stringify(ref.points.slice(0, 40))}`).toBeDefined();
    const nth = ref.points.filter((pt) => pt.kind === 'commit' && pt.n <= full!.n).length;
    const run = await cutAndRestart(p, { kind: 'commit', nth }, (points) => points.at(-1)?.kind === 'commit' && points.at(-1)?.mode === 'full' && !points.some((pt) => pt.kind === 'spool_removal'));
    judgeAtMostOnce(p, ref, run);
  }, 600_000);

  it(`${AC} cut right after the spool_removal point, then restarted: tryNetwork probes the API host at most once, each hook is recorded once, and no ask, hold or reading of the session repeats`, async () => {
    needsBuilds();
    const p = spoolThreeHooks();
    const ref = await referencePass(p);
    const run = await cutAndRestart(p, { kind: 'spool_removal', nth: 1 }, (points) => points.at(-1)?.kind === 'spool_removal');
    judgeAtMostOnce(p, ref, run);
  }, 600_000);
});

