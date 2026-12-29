import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { FULL, done, exportOnce, play, useShow, useTemp, webReceiptOf, type JsonObject } from '../172/helpers.ts';

export { TIMEOUT, none } from '../172/helpers.ts';

const PIECE = 'the piece whose context binds each pad button to its own action';
const STEP_FLICKS = 11_760_000;
const STEPS_APART = 10;
const STEPS_HELD = 5;
const LEFT_STICK_STEP = 150;
const RIGHT_STICK_STEP = 160;
const TRIGGER_STEP = 170;
const LAST_STEP = 180;

const PAD_BUTTONS = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'] as const;
const ACTIONS_IN_CODE_POINT_ORDER = [
  'on_down', 'on_east', 'on_l1', 'on_l2', 'on_l3', 'on_left', 'on_north', 'on_r1',
  'on_r2', 'on_r3', 'on_right', 'on_select', 'on_south', 'on_start', 'on_up', 'on_west',
];
const PRESSES: readonly (readonly [number, string])[] = [
  [0, 'on_south'], [1, 'on_east'], [2, 'on_west'], [3, 'on_north'], [4, 'on_l1'], [5, 'on_r1'], [8, 'on_select'],
  [9, 'on_start'], [10, 'on_l3'], [11, 'on_r3'], [12, 'on_up'], [13, 'on_down'], [14, 'on_left'], [15, 'on_right'],
];

function padDoc(): JsonObject {
  return {
    format: 1, id: '01JB541P000000000000000010', profile: 'scene', title: 'A pad with sixteen actions', description: 'Each pad button has its own action, for the #541 web pad test.',
    size: [480, 240], seed: 541, camera: 'cam', transport: { span: '10s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1' } },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a0000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 0, 0], fov: 40 } },
      block: { id: 'block', name: 'block', order: 'a0001', kind: 'mark.box@1', params: { size: [1, 1, 1] } },
    },
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: Object.fromEntries(PAD_BUTTONS.map((button) => [`on_${button}`, { pad: [button] }])),
        contexts: { play: PAD_BUTTONS.map((button) => `on_${button}`) },
        sticks: { left: { dead_zone: 0.2 }, right: { dead_zone: 0.2 } },
        triggers: { r2: { dead_zone: 0.05 } },
      },
    },
  };
}

type Move = { step: number; value: number } & ({ button: number } | { axis: number });
const pressStep = (i: number): number => STEPS_APART * (i + 1);
const MOVES: readonly Move[] = [
  ...PRESSES.flatMap(([button], i): Move[] => [{ step: pressStep(i), button, value: 1 }, { step: pressStep(i) + STEPS_HELD, button, value: 0 }]),
  { step: LEFT_STICK_STEP, axis: 1, value: -1 },
  { step: RIGHT_STICK_STEP, axis: 3, value: 1 },
  { step: TRIGGER_STEP, button: 7, value: 1 },
];

interface Wanted { step: number; what: string; value: JsonObject; amongTriggers: boolean }
const WANTED: readonly Wanted[] = [
  ...PRESSES.map(([button, action], i): Wanted => ({
    step: pressStep(i), what: `button ${button}`, value: { action: ACTIONS_IN_CODE_POINT_ORDER.indexOf(action), repeat: 0 }, amongTriggers: false,
  })),
  { step: LEFT_STICK_STEP, what: 'axis 1 at -1', value: { stick: 'left', x: 0, y: 64 }, amongTriggers: false },
  { step: RIGHT_STICK_STEP, what: 'axis 3 at 1', value: { stick: 'right', x: 0, y: -64 }, amongTriggers: false },
  { step: TRIGGER_STEP, what: 'button 7 at 1', value: { trigger: 'r2', value: 32_767 }, amongTriggers: true },
];

interface Entry { t: number; value: JsonObject }
function named(value: JsonObject): string {
  if (value['repeat'] === 0) return ACTIONS_IN_CODE_POINT_ORDER[Number(value['action'])] ?? JSON.stringify(value);
  if ('stick' in value) return `${String(value['stick'])} stick (${String(value['x'])}, ${String(value['y'])})`;
  if ('trigger' in value) return `${String(value['trigger'])} trigger ${String(value['value'])}`;
  return JSON.stringify(value);
}
const stampedAtFirstStepNotYetRun = (entry: Entry, step: number): boolean => entry.t === step * STEP_FLICKS || entry.t === (step + 1) * STEP_FLICKS;
function failuresOf(entries: readonly Entry[]): string[] {
  return WANTED.flatMap(({ step, what, value, amongTriggers }) => {
    const wrote = entries
      .filter((e) => e.t >= step * STEP_FLICKS && e.t < (step + STEPS_APART) * STEP_FLICKS)
      .filter((e) => !amongTriggers || 'trigger' in e.value);
    if (isDeepStrictEqual(wrote.map((e) => e.value), [value]) && wrote.every((e) => stampedAtFirstStepNotYetRun(e, step))) return [];
    const said = wrote.map((e) => `${named(e.value)} at step ${e.t / STEP_FLICKS}`).join(' and ') || 'nothing';
    return [`step ${step}: ${what} writes ${said}, want ${named(value)} at step ${step} or ${step + 1}`];
  });
}

const PLAY_THE_PAD = `(async () => {
  const player = document.querySelector('deep-player');
  player.pause();
  const held = { buttons: Array(16).fill(0), axes: [0, 0, 0, 0] };
  const clock = { at: performance.now(), next: 1, due: new Map() };
  performance.now = () => clock.at;
  window.requestAnimationFrame = (callback) => { const id = clock.next++; clock.due.set(id, callback); return id; };
  window.cancelAnimationFrame = (id) => { clock.due.delete(id); };
  const fixturePad = () => ({
    id: 'Fixture pad 541', index: 0, connected: true, mapping: 'standard', timestamp: clock.at, axes: [...held.axes],
    buttons: held.buttons.map((value) => ({ pressed: value > 0, touched: value > 0, value })),
  });
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => [fixturePad(), null, null, null] });
  const nextTask = () => new Promise((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); done(); };
    channel.port2.postMessage(0);
  });
  const frame = async () => {
    clock.at += 1000 / 120;
    const due = [...clock.due.values()];
    clock.due.clear();
    for (const callback of due) callback(clock.at);
    await nextTask();
  };
  const reach = async (step) => {
    let at = (await player.probe()).step;
    for (let left = 1200; at < step && left > 0; left -= 1) { await frame(); at = (await player.probe()).step; }
    if (at < step) throw Error('the player stays at step ' + at + ' and never reaches step ' + step);
  };
  player.currentTime = 0;
  player.play();
  for (const move of ${JSON.stringify(MOVES)}) {
    await reach(move.step);
    if ('axis' in move) held.axes[move.axis] = move.value; else held.buttons[move.button] = move.value;
  }
  await reach(${LAST_STEP});
  return JSON.parse(JSON.stringify((await player.probe()).entries));
})()`;

export function usePadPiece(): () => Promise<string[]> {
  const shows = useShow([FULL]);
  const temp = useTemp();
  return async () => {
    const bundle = join(temp(), 'bundle');
    webReceiptOf(exportOnce(shows(FULL), temp(), padDoc(), bundle, PIECE, { track: [] }), PIECE);
    const page = await play(bundle);
    try {
      await page.tab.mustBeReady(PIECE, 180_000);
      return failuresOf(await page.tab.evaluate<Entry[]>(PLAY_THE_PAD, 600_000));
    } finally {
      await done(page);
    }
  };
}
