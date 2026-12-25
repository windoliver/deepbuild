import { join } from 'node:path';
import { expect } from 'vitest';
import {
  Chrome, FULL, Server, exportOnce, int, obj, putEvidence, str, useFileTemp, useShow, webReceiptOf, type JsonObject, type JsonValue, type Tab,
} from '../172/helpers.ts';
import { ACTIONS, FLICKS_PER_STEP, LEVELS, RULES, heldPiece } from './piece.ts';

export { TIMEOUT } from '../172/helpers.ts';

export const DISPLAY_RATES = [30, 60, 120] as const;
export const START_STEP = 1;
export const LAST_STEP = 61;

export interface Pad { name: string; buttons: Record<number, number>; left: [number, number] }
export interface Plugged { entersAt: number; slots: (Pad | null)[] }
export interface KeyMove { sentAfterFrameAt: number; down: boolean }
export interface Session { rate: number; plugged: readonly Plugged[]; keys?: readonly KeyMove[] }
export interface Row { step: number; levels: Record<string, JsonValue>; hash: JsonValue }
export interface Played { rows: Row[]; entries: JsonObject[]; blurs: number }
export type Written = [step: number, what: string];

export const NEUTRAL: Pad = { name: 'First pad', buttons: {}, left: [0, 0] };

const pageShim = (plugged: readonly Plugged[]): string => `(() => {
  const plugged = ${JSON.stringify(plugged)};
  const real = { now: performance.now.bind(performance), request: requestAnimationFrame.bind(window), cancel: cancelAnimationFrame.bind(window) };
  const realTimeStamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp').get;
  const queue = new Map();
  let held = false, at = 0, next = 1e9, blurs = 0;
  const player = () => document.querySelector('deep-player');
  performance.now = () => (held ? at : real.now());
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() { return held ? at : realTimeStamp.call(this); } });
  window.requestAnimationFrame = (run) => { if (!held) return real.request(run); queue.set(next, run); return next++; };
  window.cancelAnimationFrame = (id) => { if (!queue.delete(id)) real.cancel(id); };
  const standard = (pad, index) => pad && {
    id: pad.name, index, connected: true, mapping: 'standard', timestamp: at, vibrationActuator: null, axes: [...pad.left, 0, 0],
    buttons: Array.from({ length: 17 }, (_, button) => { const value = pad.buttons[button] ?? 0; return { pressed: value > 0, touched: value > 0, value }; }),
  };
  const firstStepNotYetRun = () => Math.floor(player().currentTime * 60) + 1;
  const slotsNow = () => {
    const step = held ? firstStepNotYetRun() : -1;
    const slots = plugged.filter(({ entersAt }) => entersAt <= step).at(-1)?.slots ?? [];
    return Array.from({ length: 4 }, (_, index) => standard(slots[index] ?? null, index));
  };
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: slotsNow });
  addEventListener('ready', (event) => { if (event.target === player()) { at = real.now(); held = true; } }, true);
  window.__deep5516 = {
    start() {
      const p = player();
      p.pause();
      p.currentTime = ${START_STEP + 0.25} / 60;
      p.play();
      p.querySelector('canvas').focus();
      addEventListener('blur', () => { blurs += 1; }, true);
    },
    async frame(ms) {
      at += ms;
      const due = [...queue.values()];
      queue.clear();
      for (const run of due) run(at);
      return JSON.parse(JSON.stringify(await player().probe()));
    },
    blurs: () => blurs,
  };
})();`;

interface DevTools { cdp: { send(method: string, params: Record<string, unknown>, session: string): Promise<unknown> }; session: string }
const devToolsOf = (tab: Tab): DevTools => tab as unknown as DevTools;

async function moveKey(tab: Tab, down: boolean): Promise<void> {
  const { cdp, session } = devToolsOf(tab);
  await cdp.send('Input.dispatchKeyEvent', { type: down ? 'rawKeyDown' : 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 }, session);
}

async function playFrames(tab: Tab, { rate, keys = [] }: Session, what: string): Promise<Played> {
  const rows: Row[] = [];
  const waiting = [...keys];
  let entries: JsonObject[] = [];
  await tab.evaluate('window.__deep5516.start()');
  for (let frame = 1; frame <= ((LAST_STEP - START_STEP) * rate) / 60; frame++) {
    const probe = obj(await tab.evaluate<JsonValue>(`window.__deep5516.frame(${1000 / rate})`), `${what}: probe()`);
    const step = int(probe['step'], `${what}: probe().step`);
    const values = obj(probe['values'], `${what}: probe().values`);
    rows.push({
      step, levels: Object.fromEntries(LEVELS.map((level) => [level, values[`${RULES}.${level}`] ?? null])),
      hash: obj(probe['step_hash'], `${what}: probe().step_hash`)[RULES] ?? null,
    });
    entries = (probe['entries'] as JsonValue[]).map((entry) => obj(entry, `${what}: an entry of probe().entries`));
    while (waiting[0] && waiting[0].sentAfterFrameAt <= step) await moveKey(tab, waiting.shift()!.down);
  }
  expect(rows.at(-1)?.step, `${what}: the player plays to step ${LAST_STEP}`).toBe(LAST_STEP);
  return { rows, entries, blurs: await tab.evaluate<number>('window.__deep5516.blurs()') };
}

async function playBundle(folder: string, session: Session, what: string): Promise<Played> {
  const server = new Server();
  try {
    const origin = await server.start(folder);
    const chrome = await Chrome.open();
    try {
      const tab = await chrome.open('about:blank');
      const { cdp, session: id } = devToolsOf(tab);
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }, id);
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: pageShim(session.plugged) }, id);
      await cdp.send('Page.navigate', { url: `${origin}/index.html` }, id);
      await tab.mustBeReady(what);
      return await playFrames(tab, session, what);
    } finally {
      await chrome.close();
    }
  } finally {
    await server.stop();
  }
}

export function usePiece(): { live: (session: Session) => Promise<Played>; replayed: (track: JsonObject[]) => Promise<Played> } {
  const shows = useShow([FULL]);
  const folder = useFileTemp();
  const exported = (track: JsonObject[], what: string): string => {
    const evidence = folder();
    const out = join(folder(), 'bundle');
    const document = heldPiece((bytes) => putEvidence(evidence, bytes));
    webReceiptOf(exportOnce(shows(FULL), evidence, document, out, what, { track }), what);
    return out;
  };
  let untouched = '';
  return {
    live: (session) => {
      const what = `the piece at ${session.rate} Hz`;
      untouched ||= exported([], what);
      return playBundle(untouched, session, what);
    },
    replayed: (track) => {
      const what = 'the recorded track replayed without controllers';
      return playBundle(exported(track, what), { rate: 60, plugged: [] }, what);
    },
  };
}

function said(entry: JsonObject): string {
  const value = obj(entry['value'], 'an entry\'s value');
  const action = (index: JsonValue | undefined): string => ACTIONS[Number(index)] ?? `action ${String(index)}`;
  if ('action' in value) return value['repeat'] === 0 ? `press ${action(value['action'])}` : `repeat ${action(value['action'])} ${String(value['repeat'])}`;
  if ('release' in value) return `release ${action(value['release'])}`;
  if ('stick' in value) return `stick ${String(value['stick'])} ${String(value['x'])} ${String(value['y'])}`;
  if ('trigger' in value) return `trigger ${String(value['trigger'])} ${String(value['value'])}`;
  return JSON.stringify(value);
}

export const writtenBy = ({ entries }: Played): Written[] => entries
  .map((entry): Written => [int(entry['t'], 'an entry\'s t') / FLICKS_PER_STEP, said(entry)])
  .sort(([a, x], [b, y]) => a - b || (x < y ? -1 : Number(x > y)));
export const isRepeat = ([, what]: Written): boolean => what.startsWith('repeat ');

export const levelsAt = ({ rows }: Played, step: number): Record<string, JsonValue> | undefined => rows.findLast((row) => row.step === step)?.levels;
export const stateByStep = ({ rows }: Played): Map<number, { levels: Record<string, JsonValue>; hash: string }> =>
  new Map(rows.filter(({ step }) => step > START_STEP).map(({ step, levels, hash }) => [step, { levels, hash: str(hash, `step ${step}'s hash of the logic state`) }]));
