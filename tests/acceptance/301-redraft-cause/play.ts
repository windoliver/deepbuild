import { arr, obj, playInput, show, str, type JsonObject } from './helpers.ts';

export const RATES = [30, 60, 120] as const;

const FLICKS = 705_600_000;
const STEP = FLICKS / 60;
const BETWEEN_FRAMES = Math.round(0.37 * STEP);
const at = (step: number): number => step * STEP + BETWEEN_FRAMES;

const KNOB: [number, number] = [140, 180];
const sliderDoc = (): JsonObject => ({
  format: 1, id: 'gain', profile: 'board', title: '#301 gain', description: "The slider of #301's test of what ended a drag.", size: [640, 360], camera: 'cam',
  layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
  controls: {
    gain: { kind: 'slider', class: 'document', label: 'Gain', role: 'slider', range: [0, 1], default: 0.2, handle: { item: 'knob', along: 'x', travel: 200, drag: 'along' } },
  },
  items: {
    cam: { id: 'cam', kind: 'camera@1', layer: 'main', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } },
    knob: { id: 'knob', kind: 'test.rect@1', layer: 'main', name: 'Knob', order: 'a1', params: { w: 20, h: 20, fill: [255, 255, 255] }, at: { pos: [90, 170, 0] } },
  },
});

type Op = JsonObject & { t: number };
const pointer = (phase: 'down' | 'move' | 'up', x: number, step: number): Op => ({ op: 'pointer', phase, at: [x, KNOB[1]], t: at(step), mods: [] });
const PRESS_AND_DRAG = [pointer('down', KNOB[0], 240), pointer('move', 203, 270)];
const MOTION_AND_RELEASE = [pointer('move', 243, 350), pointer('up', 243, 400)];
const ESC: Op = { op: 'key', control: 'gain', key: 'Escape', phase: 'down', t: at(300), mods: [] };

function withFrames(ops: Op[], fps: number): Op[] {
  const frame = FLICKS / fps;
  const out: Op[] = [];
  let shown = 0;
  for (const op of ops) {
    while (shown + frame < op.t) { shown += frame; out.push({ op: 'advance', t: shown }); }
    out.push(op);
  }
  return out;
}

interface DragRun { what: string; hash: string; entries: JsonObject[] }
function playDrag(what: string, fps: number, ops: Op[], planted?: string): DragRun {
  const answer = playInput({ doc: sliderDoc(), viewport: [640, 360], fps: [fps, 1], ...(planted ? { planted } : {}), ops: withFrames(ops, fps) }, what);
  if (answer['ok'] !== true) throw Error(`${what}: deep-input does not play the session: ${show(answer)}`);
  return { what, hash: str(answer['hash'], `${what}: hash`), entries: arr(answer['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`)) };
}

export function playDragLeft(cause: 'card' | 'window', fps: number, planted?: string): DragRun {
  const what = `the drag that the ${cause} ends at ${fps} frames a second${planted ? ` under ${planted}` : ''}`;
  return playDrag(what, fps, [...PRESS_AND_DRAG, { op: 'input_leaves', cause, t: at(300) }, ...MOTION_AND_RELEASE], planted);
}

export function playDragEndedByYou(by: 'release' | 'Esc'): DragRun {
  return playDrag(`the drag that your ${by} ends`, 60, [...PRESS_AND_DRAG, ...(by === 'Esc' ? [ESC] : []), ...MOTION_AND_RELEASE]);
}

const named = (e: JsonObject): string => `the entry {control: ${String(e['control'])}, t ${show(e['t'])}, value ${show(e['value'])}, serial ${show(e['serial'])}}`;
const endedOf = (e: JsonObject): string => ('ended' in e ? `ended ${show(e['ended'])}` : 'no ended field');

export function endedFailures(run: DragRun, ended: 'focus' | 'card' | undefined): string[] {
  const drags = run.entries.filter((e) => e['control'] === 'gain');
  if (run.entries.length !== 1 || drags.length !== 1) return [`${run.what}: the track holds ${run.entries.length} entries, not gain's one: ${run.entries.map(named).join('; ') || 'none'}`];
  const wanted = ended === undefined ? 'no ended field' : `ended ${show(ended)}`;
  return drags.filter((e) => endedOf(e) !== wanted).map((e) => `${run.what}: the entry says ${endedOf(e)}, not ${wanted}: ${named(e)}`);
}

export function hashFailures(underWindow: DragRun[], underCard: DragRun[]): string[] {
  const out = [underWindow, underCard].flatMap((runs) => runs.slice(1).filter((run) => run.hash !== runs[0]!.hash).map((run) => `${run.what} hashes ${run.hash}, but ${runs[0]!.what} hashes ${runs[0]!.hash}`));
  if (underWindow[0]!.hash === underCard[0]!.hash) out.push(`${underWindow[0]!.what} and ${underCard[0]!.what} hash the same, ${underCard[0]!.hash}, so the cause is not in the hash`);
  return out;
}
