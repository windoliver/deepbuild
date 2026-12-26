import { describe, expect, it } from 'vitest';
import {
  AC, ARENA, CHILD, FIXTURE_PATHS, FIXTURE_RATES, FIXTURE_SPAN, FLICKS, STEP, TIMEOUT, blocked, brief, buildLinux, checkpointsOf, childAt, docId,
  FIXTURE_LOOK, evalCall, failsSomeNaming, fixtureDoc, fixtureProgram, linuxBlocked, none, presentedFailures, putEvidence, runLinux, runShow, scenario, secs,
  seeded, showCall, str, useBin, useFolders, valuesOf, worldCall, type Checkpoint, type JsonObject, type Planted,
} from './helpers.ts';

const FPS = 30;
const SAMPLES = 40;
const WORLD_STEPS = 1740;
const EVERY = 60;

const show = useBin('deep-show');
const folders = useFolders();

function sampledFrames(): number[] {
  const next = seeded(5984);
  const out: number[] = [];
  while (out.length < SAMPLES) {
    const f = 1 + (next() % (FIXTURE_SPAN * FPS));
    if (!out.includes(f)) out.push(f);
  }
  return out;
}
const frameT = (f: number): number => (f * FLICKS) / FPS;

interface Shown { t: number; fields: [string, string][] }
function shownOf(reply: JsonObject, t: number, what: string): Shown {
  const values = valuesOf(reply, what);
  const hash = str(reply['full_hash'], `${what}: full_hash`);
  expect(hash, `${what}: full_hash is a SHA-256 as 64 hex`).toMatch(/^[0-9a-f]{64}$/);
  return { t, fields: [...FIXTURE_PATHS.map((p): [string, string] => [p === CHILD ? 'child' : p, brief(values[p])]), ['full_hash', hash]] };
}

function seekRun(planted?: Planted): { play: Shown[]; seek: Shown[] } {
  const p = fixtureProgram();
  const ev = folders();
  putEvidence(ev, [p, FIXTURE_LOOK]);
  const [a, b] = [docId(61), docId(62)];
  const frames = sampledFrames();
  const played = [...frames].sort((x, y) => x - y);
  const ask = (doc: string, t: number): JsonObject => evalCall(doc, t, FIXTURE_PATHS, { full_hash: true });
  const calls = [
    showCall(a, fixtureDoc(p)), showCall(b, fixtureDoc(p)),
    ...played.map((f) => ask(a, frameT(f))),
    ask(b, FIXTURE_SPAN * FLICKS), ...frames.map((f) => ask(b, frameT(f))),
  ];
  const r = runShow(show(), scenario(ev, [a, b], calls, planted), 'the 20 s fixture played and seeked');
  none([...presentedFailures(r[0]!, 'the fixture played'), ...presentedFailures(r[1]!, 'the fixture seeked')], 'both are presented');
  const play = played.map((f, i) => shownOf(r[2 + i]!, frameT(f), `played frame ${f}`));
  const seek = frames.map((f, i) => shownOf(r[3 + SAMPLES + i]!, frameT(f), `seeked frame ${f}`));
  return { play, seek };
}

function seekFailures(play: Shown[], seek: Shown[]): string[] {
  const out: string[] = [];
  for (const p of play) {
    const s = seek.find((x) => x.t === p.t)!;
    for (const [i, [field, value]] of p.fields.entries()) {
      const other = s.fields[i]![1];
      if (other !== value) { out.push(`document step ${p.t / STEP} (t = ${secs(p.t)}): field ${field} is ${other} after the seek and ${value} in play`); break; }
    }
  }
  return out;
}

function checkpointFailures(mac: Checkpoint[], linux: Checkpoint[]): string[] {
  const out: string[] = [];
  if (mac.length < WORLD_STEPS / EVERY) out.push(`the run keeps ${mac.length} checkpoints, fewer than one every ${EVERY} of its ${WORLD_STEPS} world steps`);
  for (let i = 0; i < Math.max(mac.length, linux.length); i++) {
    const [m, l] = [mac[i], linux[i]];
    if (!m || !l || m.step !== l.step || m.hash !== l.hash) out.push(`checkpoint ${i}: step ${m?.step ?? 'none'} full-state hash ${m?.hash ?? 'none'} on this Mac, step ${l?.step ?? 'none'} ${l?.hash ?? 'none'} on linux/amd64`);
  }
  return out;
}

describe(`${AC[6]} a 20 s fixture with three slow spans and a hold, seeked to 40 sampled times, gives what play gives, and replays on the second machine to the same full-state hash at every checkpoint`, () => {
  it(`${AC[6]} seeked to 40 sampled times the fixture gives the world's full-state hash, its child time and the drawn poses play gives`, () => {
    expect(childAt(FIXTURE_RATES, FIXTURE_SPAN * FLICKS), 'its child time at 20 s: 14.5 s, so its world takes 1,740 steps').toBe(WORLD_STEPS * STEP);
    const { play, seek } = seekRun();
    none(seekFailures(play, seek), 'the fixture seeked against played');
  }, TIMEOUT);

  it(`${AC[6]} its run replays on the second machine, linux/amd64 on the reference Mac, to the same full-state hash at every checkpoint`, () => {
    const p = fixtureProgram();
    const ev = folders();
    putEvidence(ev, [p, FIXTURE_LOOK]);
    const doc = docId(63);
    const sc = scenario(ev, [doc], [showCall(doc, fixtureDoc(p)), worldCall(doc, ARENA)]);
    const mac = runShow(show(), sc, 'the fixture on this Mac');
    none(presentedFailures(mac[0]!, 'the fixture on this Mac'), 'the fixture is presented on this Mac');
    const here = checkpointsOf(mac[1]!, 'the fixture on this Mac');
    const why = linuxBlocked();
    if (why) blocked(`${why.reason}. Unblock: ${why.ask}`);
    const built = buildLinux();
    expect(built.error, 'deep-show builds for linux/amd64 in the lane\'s pinned image').toBe('');
    const linux = runLinux(sc, ev);
    expect(linux.arch, 'the second machine reports x86_64').toBe('x86_64');
    none(presentedFailures(linux.replies[0]!, 'the fixture on linux/amd64'), 'the fixture is presented on linux/amd64');
    none(checkpointFailures(here, checkpointsOf(linux.replies[1]!, 'the fixture on linux/amd64')), 'the checkpoints on both machines');
  }, TIMEOUT);

  it(`${AC[6]} a planted checkpoint that leaves out child time (checkpoint_drops_child_time) fails, naming the step and the field`, () => {
    const { play, seek } = seekRun('checkpoint_drops_child_time');
    failsSomeNaming(seekFailures(play, seek), /^document step \d+ \(t = [^)]*\): field child is/, 'the checkpoint that leaves out child time');
  }, TIMEOUT);
});
