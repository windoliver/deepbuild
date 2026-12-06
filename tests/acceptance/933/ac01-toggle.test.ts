import { describe, expect, it } from 'vitest';
import {
  DOC, Pool, STEP, TIMEOUT, atStep, caught, criterion, failsNaming, hubOnce, isPress, isRelease, named, none, putDoc, runAccess, runInput, show, accessInput,
  type Entry, type Obj,
} from './helpers.ts';
import { HELD, fixture, heldProgram, sprintDoc } from './fixtures.ts';

const CRITERION = 'A sprint action with `release: true` on Shift and its toggle slot set to 1: a press at step 100, a let-go at step 110 and a press at step 300 write a press entry at step 100 and a release entry at step 300, logic reads sprint held from step 100 to 299, and the run replays to the same full-state hashes; with the slot at 0 the release lands at step 110; a planted toggle that also writes a release on let-go writes one at step 110 and fails, naming the entry; and a twin whose sprint has no toggle slot fails access.hold, naming sprint';
const AC = criterion(1, CRITERION);
const PLANTED = 'actions_toggle_releases_on_let_go';
const SPRINT = 0;
const SPAN = 400;

const key = (phase: 'down' | 'up', step: number): Obj => ({ op: 'key', code: 'ShiftLeft', key: 'Shift', phase, t: atStep(step) });
const OPS = [key('down', 100), key('up', 110), key('down', 300), key('up', 310), { op: 'advance', t: atStep(SPAN) }];

function toggleFailures(track: Entry[], what: string): string[] {
  const out: string[] = [];
  const moves = track.filter((e) => e.control === 'moves');
  const presses = moves.filter((e) => isPress(e, SPRINT)).map((e) => e.step);
  const releases = moves.filter((e) => isRelease(e, SPRINT));
  if (!presses.includes(100)) out.push(`${what}: no press entry for sprint at step 100; the entries: ${moves.map(named).join(', ') || 'none'}`);
  if (!releases.some((e) => e.step === 300)) out.push(`${what}: no release entry for sprint at step 300; the entries: ${moves.map(named).join(', ') || 'none'}`);
  for (const e of releases.filter((r) => r.step > 100 && r.step < 300)) out.push(`${what}: letting go at step 110 wrote ${named(e)}, and a toggled sprint writes nothing on let-go`);
  return out;
}

async function replayed(pool: Pool, doc: Obj, raw: Obj[], what: string): Promise<{ held: number[]; hashes: string[] }> {
  const at = putDoc(DOC.sprint, doc, { [heldProgram().sha]: heldProgram().bytes });
  const reply = await pool.direct(at, { seed: 933, track: raw, values: [`rules.${HELD}`], span: { steps: SPAN } });
  const values = ((reply['values'] as Obj)[`rules.${HELD}`] ?? []) as number[][];
  expect(values.length, `${what}: the replica reads rules.${HELD} at each of ${SPAN} steps: ${show(reply, 600)}`).toBe(SPAN);
  const held = values.map((v, k) => (v[SPRINT] === 1 ? k : -1)).filter((k) => k >= 0);
  return { held, hashes: ((reply['checkpoints'] ?? []) as Obj[]).map((c) => `${String(c['step'])}:${String(c['hash'])}`) };
}

describe(`${AC} a toggled held sprint`, () => {
  const program = heldProgram();

  it(`${AC} with the toggle slot at 1, press at 100, let-go at 110 and press at 300 write a press at step 100 and a release at step 300, logic reads sprint held from 100 to 299, and the replay's full-state hashes match`, async () => {
    expect(STEP * 60, 'a step is 1/60 s of flicks').toBe(705_600_000);
    const doc = sprintDoc(program, 1);
    const run = runInput(doc, OPS, 'the toggled sprint on Shift');
    none(toggleFailures(run.track, 'the toggled sprint'), 'the entries of the toggled sprint');
    const pool = await Pool.open(1);
    const first = await replayed(pool, doc, run.raw, 'the toggled sprint\'s first play');
    const second = await replayed(pool, doc, run.raw, 'its replay');
    const want = Array.from({ length: 200 }, (_, i) => 100 + i);
    expect(first.held, 'logic reads sprint held from step 100 to step 299, and at no other step').toEqual(want);
    expect(first.hashes.length, 'the play reports full-state hashes at its checkpoints').toBeGreaterThan(0);
    expect(second.hashes, 'the replay reaches the same full-state hashes').toEqual(first.hashes);
  }, TIMEOUT);

  it(`${AC} with the toggle slot at 0, letting go at step 110 writes the release at step 110`, () => {
    const run = runInput(sprintDoc(program, 0), OPS, 'the sprint with its toggle slot at 0');
    const releases = run.track.filter((e) => e.control === 'moves' && isRelease(e, SPRINT)).map((e) => e.step);
    expect(releases[0], `the first release of the untoggled sprint lands at step 110: ${run.track.map(named).join(', ')}`).toBe(110);
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a toggle that also writes a release on let-go writes one at step 110 and fails, naming the entry`, () => {
    const run = runInput(sprintDoc(program, 1), OPS, `the toggled sprint under ${PLANTED}`, PLANTED);
    const failures = toggleFailures(run.track, `planted ${PLANTED}`);
    caught(failures, /wrote the entry \{control: moves, step 110, value \{"release":0\}\}/, `planted ${PLANTED}`);
  }, TIMEOUT);

  const hub = hubOnce();
  it(`${AC} a twin whose sprint has no toggle slot fails access.hold, naming sprint`, async () => {
    const h = await hub();
    const twin = fixture(DOC.noToggle, { noToggle: true });
    failsNaming(await runAccess(h, accessInput(twin.at)), 'access.hold', [/\bsprint\b/], 'the twin whose sprint has no toggle slot');
  }, TIMEOUT);
});
