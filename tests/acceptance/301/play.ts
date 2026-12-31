import { FIRE, GAIN_START, KNOB, heldPiece, sliderDoc } from './fixtures.ts';
import {
  BETWEEN_FRAMES, DOC, IN_P1, IN_P2, SESSION, STEP, Script, arr, atStep, entriesOf, isLockEnd, isObject, isPress, isRelease, listed, logicOf, named, num, obj,
  playInput, presented, putEvidence, runShow, scenario, serialOf, show, stepOf, str, trackOf, valueAt,
  type Entry, type JsonObject, type JsonValue, type LogicStep,
} from './helpers.ts';

export const RATES = [30, 60, 120] as const;

export type Leaving = 'card' | 'focus' | 'window' | 'ask' | 'focus then window' | 'window then focus';
const CAUSE: Record<Leaving, number> = { card: 2, ask: 2, focus: 1, window: 1, 'focus then window': 1, 'window then focus': 1 };
const LEFT_AT: Record<Leaving, number> = { card: 300, focus: 300, window: 300, ask: 500, 'focus then window': 300, 'window then focus': 300 };

let mainWindow: string | undefined;
function mainWindowOf(evidence: string): string {
  if (mainWindow !== undefined) return mainWindow;
  const s = new Script();
  const asked = s.next({ call: 'windows' });
  const reply = runShow(scenario(evidence, s.calls), 'the windows');
  const first = arr(reply[asked]!['windows'], 'the windows')[0];
  mainWindow = str(obj(first, 'the main window')['window'], "the main window's id");
  return mainWindow;
}

interface HeldRun { what: string; left: number; cause: number; locked: boolean; lockSerial: number; fireSerial: number; hash: string; entries: Entry[]; steps: LogicStep[] }
interface HeldOptions { hz?: number; planted?: string; between?: boolean }

export function playHeld(leaving: Leaving, evidence: string, o: HeldOptions = {}): HeldRun {
  const shift = o.between ? BETWEEN_FRAMES : 0;
  const left = LEFT_AT[leaving];
  const piece = heldPiece();
  putEvidence(evidence, piece.program);
  const s = new Script(shift);
  const shown = s.present(piece.document);
  const lockPress = s.click(IN_P1, 50);
  const lock = s.next({ call: 'pointer_lock' });
  const firePress = s.key('KeyF', 'down', 200);
  let answered: number | undefined;
  const focusLeaves = (): void => { s.click(IN_P2, left, 'p2'); };
  const windowLeaves = (): void => { s.call({ call: 'activate', window: null }, left); };
  const windowReturns = (): void => { s.call({ call: 'activate', window: mainWindowOf(evidence) }, 390); };
  switch (leaving) {
    case 'card':
      s.key('KeyF', 'up', 350);
      s.pressCard('down', 400);
      answered = s.pressCard('up', 400);
      s.click(IN_P1, 400);
      break;
    case 'focus':
      focusLeaves();
      s.key('KeyF', 'up', 320, 'p2');
      s.click(IN_P1, 400);
      break;
    case 'window':
      windowLeaves();
      s.key('KeyF', 'up', 320);
      windowReturns();
      s.click(IN_P1, 400);
      break;
    case 'ask':
      s.call({ call: 'ask', panel: 'p1', session: SESSION, words: 'Which wall should the door go on?', pointer: [240, 200] }, left);
      s.call({ call: 'messages', session: SESSION }, 520);
      s.key('KeyF', 'up', 550);
      break;
    default:
      if (leaving === 'focus then window') { focusLeaves(); windowLeaves(); } else { windowLeaves(); focusLeaves(); }
      windowReturns();
      s.click(IN_P1, 400);
      s.key('KeyF', 'up', 420);
  }
  const track = s.next({ call: 'track', doc: DOC });
  const logic = s.next({ call: 'logic', doc: DOC, steps: left + 150 });
  const what = `${leaving}${o.hz ? ` at ${o.hz} frames a second` : ''}${o.planted ? ` under ${o.planted}` : ''}`;
  const r = runShow(scenario(evidence, s.calls, {
    ...(o.hz ? { hz: o.hz } : {}), ...(o.planted ? { planted: o.planted } : {}), ...(leaving === 'card' ? { cardAt: atStep(left) + shift } : {}),
  }), what);
  presented(r[shown]!, what);
  if (answered !== undefined && r[answered]!['outcome'] !== 'answered') throw Error(`${what}: the press at step 400 does not close the card: ${show(r[answered])}`);
  const held = trackOf(r[track]!, what);
  return {
    what, left, cause: CAUSE[leaving], locked: isObject(r[lock]!['held']), lockSerial: serialOf(r[lockPress]!, `${what}: the click that locks`), fireSerial: serialOf(r[firePress]!, `${what}: fire's press`),
    hash: held.hash, entries: held.entries, steps: logicOf(r[logic]!, what),
  };
}

export function presenceFailures(run: HeldRun): string[] {
  const out: string[] = [];
  if (!run.locked) out.push(`${run.what}: the pointer is not locked before input leaves`);
  const pressed = run.entries.filter((e) => isPress(e, FIRE));
  if (pressed.length !== 1 || pressed[0]!.step !== 200 || pressed[0]!.serial !== run.fireSerial) out.push(`${run.what}: fire's presses are ${listed(pressed)}, not one at step 200 with serial ${run.fireSerial}`);
  for (const [name, test] of [["fire's release", (e: Entry) => isRelease(e, FIRE)], ['the lock end', isLockEnd]] as const) {
    const found = run.entries.filter(test);
    if (found.length !== 1) out.push(`${run.what}: ${name} is written ${found.length} times, not once: ${listed(found)}`);
    for (const e of found) if (e.step !== run.left) out.push(`${run.what}: ${name} lands at step ${e.step}, not step ${run.left} when input left: ${named(e)}`);
  }
  return out;
}

export function heldFailures(run: HeldRun): string[] {
  const out = presenceFailures(run);
  for (const e of run.entries.filter((x) => isRelease(x, FIRE))) {
    if (e.serial !== run.fireSerial) out.push(`${run.what}: fire's release carries serial ${e.serial ?? 'none'}, not its press's ${run.fireSerial}: ${named(e)}`);
  }
  for (const e of run.entries.filter(isLockEnd)) {
    if (e.serial !== run.fireSerial && e.serial !== run.lockSerial) out.push(`${run.what}: the lock end carries serial ${e.serial ?? 'none'}, no press it ends (fire's ${run.fireSerial}, the lock's ${run.lockSerial}): ${named(e)}`);
  }
  const others = run.entries.filter((e) => !isPress(e, FIRE) && !isRelease(e, FIRE) && !isLockEnd(e));
  if (others.length > 0) out.push(`${run.what}: the track holds more than fire's press, its release and the lock end: ${listed(others)}`);
  const cause = valueAt(run.steps, run.left, 'cause');
  if (cause !== run.cause) out.push(`${run.what}: the logic reads a lock end of cause ${cause ?? 'none'} at step ${run.left}, not cause ${run.cause}`);
  const held = [run.left - 1, run.left].map((k) => valueAt(run.steps, k, 'held', FIRE));
  if (held[0] !== 1 || held[1] !== 0) out.push(`${run.what}: the logic reads fire as held ${held[0]} at step ${run.left - 1} and ${held[1]} at step ${run.left}, not 1 then 0`);
  return out;
}

export function playNothingHeld(evidence: string): Entry[] {
  const piece = heldPiece();
  putEvidence(evidence, piece.program);
  const s = new Script();
  const shown = s.present(piece.document);
  s.call({ call: 'ask', panel: 'p1', session: SESSION, words: 'Which wall should the door go on?', pointer: [240, 200] }, 500);
  s.call({ call: 'messages', session: SESSION }, 520);
  const track = s.next({ call: 'track', doc: DOC });
  const what = 'an ask with nothing held';
  const r = runShow(scenario(evidence, s.calls), what);
  presented(r[shown]!, what);
  return trackOf(r[track]!, what).entries;
}

interface Hashed { fps: number; hash: string; entries: Entry[] }
export function hashFailures(what: string, runs: Hashed[]): string[] {
  const first = runs[0]!;
  return runs.slice(1).filter((run) => run.hash !== first.hash).map((run) => {
    const count = Math.max(first.entries.length, run.entries.length);
    const i = [...Array(count).keys()].find((k) => show(first.entries[k] ?? null, 20_000) !== show(run.entries[k] ?? null, 20_000));
    const entry = (e: Entry | undefined): string => (e ? named(e) : 'no entry');
    return `${what} hashes ${first.hash} at ${first.fps} frames a second and ${run.hash} at ${run.fps}: at ${first.fps} ${entry(first.entries[i ?? 0])}, at ${run.fps} ${entry(run.entries[i ?? 0])}`;
  });
}

const at = (step: number): number => atStep(step) + BETWEEN_FRAMES;
const pointer = (phase: 'down' | 'move' | 'up', x: number, step: number): JsonObject => ({ op: 'pointer', phase, at: [x, KNOB[1]], t: at(step), mods: [] });
function withFrames(ops: JsonObject[], fps: number): JsonObject[] {
  const frame = (STEP * 60) / fps;
  const out: JsonObject[] = [];
  let shown = 0;
  for (const op of ops) {
    while (shown + frame < num(op['t'], "an op's time")) { shown += frame; out.push({ op: 'advance', t: shown }); }
    out.push(op);
  }
  return out;
}

interface DragRun { what: string; fps: number; hash: string; entries: Entry[]; value: JsonValue }
function dragOf(what: string, fps: number, ops: JsonObject[], planted?: string): { answer: JsonObject; run: () => DragRun } {
  const answer = playInput({ doc: sliderDoc(), viewport: [640, 360], fps: [fps, 1], ...(planted ? { planted } : {}), ops: withFrames(ops, fps) }, what);
  return {
    answer,
    run: () => {
      if (answer['ok'] !== true) throw Error(`${what}: deep-input does not play the session${planted ? ` with the planted program ${planted}` : ''}: ${show(answer)}`);
      const results = arr(answer['results'], `${what}: results`);
      return { what, fps, hash: str(answer['hash'], `${what}: hash`), entries: entriesOf(answer['track'], `${what}: track`), value: obj(results[results.length - 1], `${what}: the last read`)['value'] ?? null };
    },
  };
}
const READ: JsonObject = { op: 'read', control: 'gain', t: at(420) };
const PRESS_AND_DRAG = [pointer('down', KNOB[0], 240), pointer('move', 203, 270)];
const LATER_MOTION = [pointer('move', 243, 350), pointer('up', 243, 400), READ];

export function playUndisturbedDrag(): DragRun {
  return dragOf('an undisturbed drag', 60, [...PRESS_AND_DRAG, ...LATER_MOTION]).run();
}

export function playDragLeft(cause: 'card' | 'window', fps: number, planted?: string): DragRun {
  const what = `the slider drag under the ${cause} at ${fps} frames a second${planted ? ` under ${planted}` : ''}`;
  const played = dragOf(what, fps, [...PRESS_AND_DRAG, { op: 'input_leaves', cause, t: at(300) }, ...LATER_MOTION], planted);
  if (!planted && played.answer['ok'] === false && played.answer['path'] === 'op') return dragOf(what, fps, [...PRESS_AND_DRAG, ...LATER_MOTION]).run();
  return played.run();
}

const near = (v: JsonValue | undefined, want: number): boolean => typeof v === 'number' && Math.abs(v - want) < 1e-9;
const endOf = (e: Entry): number => stepOf(Math.max(e.t, ...e.samples.map((s) => s.t)));

export function dragFailures(run: DragRun, serial: number | null): string[] {
  const out: string[] = [];
  if (run.entries.length !== 1) out.push(`${run.what}: the track holds ${run.entries.length} entries, not one: ${listed(run.entries)}`);
  for (const e of run.entries) {
    if (endOf(e) !== 300) out.push(`${run.what}: gain's entry runs to step ${endOf(e)}, not step 300 when input left: ${named(e)}`);
    if (serial === null || e.serial !== serial) out.push(`${run.what}: gain's entry carries serial ${e.serial ?? 'none'}, not its press's ${serial ?? 'none'}: ${named(e)}`);
  }
  if (!near(run.value, 0.5)) out.push(`${run.what}: gain reads ${show(run.value)} at step 420, not the 0.5 it held when input left`);
  return out;
}

export function playEscapedDrag(): DragRun {
  return dragOf('Esc mid-drag', 60, [
    ...PRESS_AND_DRAG, pointer('move', 243, 290), { op: 'key', control: 'gain', key: 'Escape', phase: 'down', t: at(300), mods: [] },
    pointer('move', 263, 350), pointer('up', 263, 400), READ,
  ]).run();
}

export function escapeFailures(run: DragRun): string[] {
  const out: string[] = [];
  if (!near(run.value, GAIN_START)) out.push(`${run.what}: gain reads ${show(run.value)} after the entry ends, not the ${GAIN_START} the drag began with`);
  if (run.entries.length !== 1) out.push(`${run.what}: the track holds ${run.entries.length} entries, not one: ${listed(run.entries)}`);
  for (const e of run.entries) {
    const last = e.samples[e.samples.length - 1];
    if (!last || !near(last.value, GAIN_START) || stepOf(last.t) !== 300) out.push(`${run.what}: the entry's last sample is ${show(last ?? null)}, not ${GAIN_START} at step 300: ${named(e)}`);
    if (!e.samples.some((s) => near(s.value, 0.7) && stepOf(s.t) === 290)) out.push(`${run.what}: the entry drops the 0.7 sampled at step 290, which logic may have read: ${named(e)}`);
  }
  return out;
}
