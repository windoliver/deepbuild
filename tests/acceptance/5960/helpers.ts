import { execFile, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { blocked, buildEnv, cleanUpAfterTheFile, deepShow, hubShowing, stopHub, useApp, type Hub } from '../3517/helpers.ts';
import { DOC_SIZE, GAME, KEYS, LEVEL_NAMES, PADS, TRANSITION, controlBox, pauseButton, zoneCentre, type Action, type Obj } from '../5904/game.ts';
import { REPO, game, inReplica, none, same, show, tempDir, type Played, type Row } from '../5904/helpers.ts';

export const AC = {
  1: 'AC1 #5960.5d8bdd57', 2: 'AC2 #5960.e22fcde3', 3: 'AC3 #5960.b48be0ad',
  4: 'AC4 #5960.aead83c7', 5: 'AC5 #5960.f6e912d8', 6: 'AC6 #5960.89747375',
} as const;

const PANEL: [number, number] = [1000, 700];
const FIT = Math.min(PANEL[0] / DOC_SIZE[0], PANEL[1] / DOC_SIZE[1]);
export const FITTED = [(PANEL[0] - DOC_SIZE[0] * FIT) / 2, (PANEL[1] - DOC_SIZE[1] * FIT) / 2, DOC_SIZE[0] * FIT, DOC_SIZE[1] * FIT] as const;

const FIRST_INPUT = 30;
const BETWEEN_KEYS = 8;
const HELD_DOWN = 3;
const SETTLED = TRANSITION + 78;

delete process.env['ANTHROPIC_BASE_URL'];
const app = useApp();
cleanUpAfterTheFile();

export const once = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };
const redact = (s: string): string => s.replaceAll(homedir(), '~');

type Device = 'keys' | 'pad' | 'presses';
export class Script {
  readonly events: Obj[] = [];
  readonly sent: Obj[] = [];
  step = FIRST_INPUT;
  constructor(private readonly device: Device = 'keys') {}

  wait(steps: number): this { this.step += steps; return this; }
  private give(input: Obj, down: Obj, up: Obj, gap: number): this {
    this.sent.push(input);
    this.events.push({ at_step: this.step, event: down }, { at_step: this.step + HELD_DOWN, event: up });
    return this.wait(gap);
  }
  private button(name: string, gap: number): this {
    const type = this.device === 'pad' ? { type: 'pad', button: name } : { type: 'key', code: name };
    return this.give(this.device === 'pad' ? { pad: name } : { key: name }, { ...type, phase: 'down' }, { ...type, phase: 'up' }, gap);
  }
  private press(at: [number, number], gap: number): this {
    const pos = [FITTED[0] + at[0] * FIT, FITTED[1] + at[1] * FIT];
    return this.give({ tap: at }, { type: 'down', pos }, { type: 'up', pos }, gap);
  }
  activate(control: string, place: number, gap = SETTLED): this {
    const [x, y, w, h] = controlBox(control);
    if (this.device === 'presses') return this.press([x + w / 2, y + h / 2], gap);
    const [down, confirm] = this.device === 'pad' ? ['down', 'south'] as const : ['ArrowDown', 'Enter'] as const;
    for (let moves = 0; moves < place; moves++) this.button(down, BETWEEN_KEYS);
    return this.button(confirm, gap);
  }
  act(action: Action, gap = SETTLED): this {
    return this.device === 'presses' ? this.press(zoneCentre(action, DOC_SIZE), gap) : this.button((this.device === 'pad' ? PADS : KEYS)[action], gap);
  }
  pause(gap = SETTLED): this {
    return this.device === 'presses' ? this.press(pauseButton(DOC_SIZE), gap) : this.button(this.device === 'pad' ? 'start' : 'Escape', gap);
  }
}

function runTheApp(home: string, scenario: Obj, planted?: string): Promise<Obj> {
  const file = join(home, 'scenario.json');
  const out = join(home, 'captures');
  mkdirSync(out, { recursive: true });
  writeFileSync(file, JSON.stringify({ window: PANEL, decode_ms: 0, revisions: [], out, ...scenario }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('DEEP_') && !name.startsWith('GIT_')));
  const options = { cwd: REPO, env: { ...env, HOME: home, ...(planted ? { DEEP_CANVAS_PLANT: planted } : {}) }, timeout: Number(scenario['run_ms']) + 240_000, killSignal: 'SIGKILL', maxBuffer: 1 << 29 } as const;
  return new Promise((done, fail) => {
    execFile(app(), ['--canvas', file], options, (error, stdout, stderr) => {
      const line = stdout.split('\n').findLast((l) => l.startsWith('{'));
      if (!error && line) done(JSON.parse(line) as Obj);
      else fail(Error(`deep-app --canvas${planted ? `, planted ${planted},` : ''} ended without a report, code ${String(error?.code ?? 0)}: ${redact(stderr.trim().slice(-600))}`));
    });
  });
}

const drawsAnEmptyWindow = once(async () => {
  const home = tempDir('empty-window');
  const report = await runTheApp(home, { evidence: home, run_ms: 300 }).catch((error: Error) => { throw blocked(`the app's window draws nothing on this machine: ${error.message}`); });
  if (!report['frames']?.length) throw blocked("the app's window drew no frame with nothing to show");
});
async function requireAWindowThatDraws(): Promise<void> {
  if (process.platform !== 'darwin') throw blocked(`the app's window draws on macOS's Metal device; this is ${process.platform}`);
  const told = spawnSync('/usr/sbin/ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' }).stdout ?? '';
  if (/<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(told)) throw blocked("the screen is locked, so the app's window draws no frame");
  await drawsAnEmptyWindow();
}
const builtTheScrubber = once(() => {
  const built = spawnSync('cargo', ['build', '--locked', '-p', 'deep-evidence'], { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 1 << 28 });
  if (built.status !== 0) throw blocked(`deep-evidence, which the hub runs, didn't build: ${redact((built.stderr ?? '').slice(-600))}`);
});

export async function shown<T>(use: (hub: Hub) => Promise<T>): Promise<T> {
  await requireAWindowThatDraws();
  const { document, files } = game();
  builtTheScrubber();
  const hub = await hubShowing([{ doc: GAME.doc, panel: 'main', rect: [0, 0, ...PANEL] }], [...files.values()]);
  try {
    const file = join(hub.home, 'cave-quest.json');
    writeFileSync(file, JSON.stringify(document));
    await deepShow(hub, GAME.doc, file);
    return await use(hub);
  } finally { await stopHub(hub); }
}

export async function openedFor(hub: Hub, ms: number): Promise<string> {
  const report = await runTheApp(hub.home, { evidence: hub.evidence, follow: true, run_ms: ms + 1_000, capture_ms: [ms] });
  const captured = (report['frames'] as Obj[]).find((f) => typeof f['capture'] === 'string')?.['capture'] as string | undefined;
  return captured ?? expect.fail(`the app's window is captured ${ms} ms after it opens`);
}

export interface WindowPlayed extends Played { inputs: Obj[]; size: [number, number]; at: number[]; arrays: Obj; captures: Obj[] }
export async function played(hub: Hub, script: Script, o: { planted?: string | undefined; captureSteps?: number[] } = {}): Promise<WindowPlayed> {
  const limit = 60_000 + script.step * 100;
  const report = await runTheApp(hub.home, {
    evidence: hub.evidence, follow: true, run_ms: limit, run_steps: script.step, inputs: script.events, ...(o.captureSteps ? { capture_steps: o.captureSteps } : {}),
  }, o.planted);
  const { steps: rows, inputs, ...rest } = (report['game'] ?? {}) as Obj;
  expect(Array.isArray(rows) && Array.isArray(inputs), `the report's game gives the shell game the window played: ${show(report['game'])}`).toBe(true);
  expect((rows as Row[]).map((r) => r.step), 'the report gives every step the window played, in order, once').toEqual((rows as Row[]).map((_, i) => i));
  expect(rows.length, `the window plays ${script.step} steps within ${limit} ms`).toBeGreaterThanOrEqual(script.step);
  none([
    ...(inputs.length === script.sent.length ? [] : [`${inputs.length} inputs taken, ${script.sent.length} handed to the window`]),
    ...script.sent.flatMap((sent, i) => {
      const { step: _step, ...got } = (inputs[i] ?? {}) as Obj;
      const near = Array.isArray(sent['tap']) && Array.isArray(got['tap']) && sent['tap'].every((v: number, j: number) => Math.abs(v - got['tap'][j]) <= 1);
      return near || same(got, sent) ? [] : [`input ${i} is ${show(got)}, the test handed the window ${show(sent)}`];
    }),
  ], 'the inputs the window took are the ones it was handed');
  return { rows, inputs, captures: report['captures'] ?? [], ...rest } as WindowPlayed;
}

export const replayOf = (run: WindowPlayed): Promise<Played> => inReplica(run.inputs, run.size, run.rows.length);

const COMPARED = ['screen', 'level', 'level_step', 'focus', 'hash'] as const;
export function rowFailures(window: readonly Row[], replica: readonly Row[]): string[] {
  return window.flatMap((row, i) => COMPARED.filter((f) => !same(row[f], replica[i]?.[f])).map((f) => {
    const theirs = replica[i]!;
    const on = theirs.level >= 0 ? `in ${LEVEL_NAMES[theirs.level]}` : `on the ${String(theirs.screen)} screen`;
    return `${on}, step ${i}: ${f} is ${show(row[f])} in the app's window and ${show(theirs[f])} in the replica`;
  }));
}
