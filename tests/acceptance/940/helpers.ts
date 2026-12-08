import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str, type JsonObject } from '../190/helpers.ts';
import { graphed, writesOf } from '../273/helpers.ts';
import { WRITES_AT, probeText, type Slot } from '../273/programs.ts';
import { assemble } from '../939/wat.ts';
import {
  DOC, PLAYTEST_DIR, Pool, adoptKitPieces, kitModule, lockPlay, macOnly, openHub, playtestSpec, putPiece, runCheck, runFill, shown, word,
  type Hub, type Obj, type Played, type Result,
} from '../556/helpers.ts';
import {
  COURSE, FULL, HEADING, HERO, PAD, POS, SEED, SIDE_CONTROLS, SIDE_LEVEL, SIDE_LEVEL_ID, SIDE_POS, START, YAW, agreeFields, sideIface, spaceControls, spaceIface,
} from './fixtures.ts';
import { sideProgram, spaceProgram, type SidePlant, type SpacePlant } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { lockPlay, runFill, shown, word, type Obj, type Result };

const SIDE_WRITES = { pos: { type: 'vec2' }, facing: { type: 'i32' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' }, won: { type: 'i32' } };
type Writes = Record<string, { type: string; count?: number }>;

const layouts = new Map<string, { slots: Record<string, Slot>; pad: number }>();
function layoutOf(writes: Writes, controls: JsonObject): { slots: Record<string, Slot>; pad: number } {
  const key = JSON.stringify([writes, controls]);
  const known = layouts.get(key);
  if (known) return known;
  const probe = assemble('probe940', probeText());
  const p: JsonObject = {
    seed: SEED, controls,
    items: { [HERO]: { kind: 'logic@1', params: { program: probe.sha, writes: writes as unknown as JsonObject, reads: [PAD], step_rate: 60, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe: ${show190(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')[HERO], `items.${HERO}`)['layout'], 'the probe\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const pad = entries.find((e) => e.region === 'reads' && e.name === PAD);
  if (!pad) throw Error(`the probe's layout has no reads entry ${PAD}`);
  const out = { slots: Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }])), pad: pad.offset };
  layouts.set(key, out);
  return out;
}

export async function spacePiece(o: SpacePlant & { outer?: number } = {}): Promise<{ piece: JsonObject; nav: string }> {
  const g = await graphed(COURSE);
  const writes = { ...writesOf(g), rows: { type: 'i32', count: 9 } };
  const controls = spaceControls(o.outer);
  const layout = layoutOf(writes, controls);
  const program = spaceProgram(layout.slots, layout.pad, o);
  return {
    nav: g.graphSha,
    piece: {
      seed: SEED, class: 'figure', controls,
      items: { [HERO]: { kind: 'logic@1', params: { program: program.sha, writes: writes as unknown as JsonObject, reads: [PAD], step_rate: 60, assets: [g.graphSha], budget: { memory: 16 } } } },
      assets: { [program.sha]: program.b64, [g.graphSha]: g.graph.toString('base64') },
    },
  };
}
export function sidePiece(o: SidePlant = {}): JsonObject {
  const layout = layoutOf(SIDE_WRITES, SIDE_CONTROLS);
  const program = sideProgram(layout.slots, layout.pad, o);
  return {
    seed: SEED, class: 'figure', controls: SIDE_CONTROLS,
    items: { [HERO]: { kind: 'logic@1', params: { program: program.sha, writes: SIDE_WRITES as unknown as JsonObject, reads: [PAD], step_rate: 60, assets: [SIDE_LEVEL_ID], budget: { memory: 16 } } } },
    assets: { [program.sha]: program.b64, [SIDE_LEVEL_ID]: SIDE_LEVEL.toString('base64') },
  };
}

export interface Stage { pool: Pool; hub: Hub }
const stages = new Map<string, Promise<Stage>>();
export function stage(plant?: string): Promise<Stage> {
  macOnly();
  const key = plant ?? '';
  if (!stages.has(key)) {
    stages.set(key, (async () => {
      const pool = await Pool.open(plant ? 1 : 2, { keep: [POS, YAW], ...(plant ? { plant } : {}) })
        .catch((e: Error) => expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String(e?.message ?? e).slice(0, 400)}`));
      return { pool, hub: await openHub(pool) };
    })());
  }
  return stages.get(key)!;
}

const docs = Object.values(DOC);
const kept = new Map<string, string>();
export function keep(name: string, piece: JsonObject): string {
  const known = kept.get(name);
  if (known) return known;
  expect(kept.size, 'this file keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
  const at = putPiece(docs[kept.size]!, piece);
  kept.set(name, at);
  return at;
}
export async function keepSpace(name: string, o: SpacePlant & { outer?: number } = {}): Promise<{ at: string; play: Obj }> {
  const { piece, nav } = await spacePiece(o);
  return { at: keep(name, piece), play: await lockPlay(spaceIface(nav)) };
}
export async function keepSide(name: string, o: SidePlant = {}): Promise<{ at: string; play: Obj }> {
  return { at: keep(name, sidePiece(o)), play: await lockPlay(sideIface()) };
}

export const courseInput = (piece: string, play: Obj): Obj =>
  ({ piece, bots: [{ policy: { keys: {} } }], runs: 1, seed: SEED, span: { steps: 60 }, goals: [], play });
export const agreeSpec = (input: Obj, agree: Obj = agreeFields(), brief: Obj = agree): Obj =>
  ({ ...playtestSpec(input), kind: 'controls.agree', agree, brief: { agree: brief } });

export function registered(): void {
  const manifest = join(PLAYTEST_DIR, 'deepbuild.json');
  const m = existsSync(manifest) ? (JSON.parse(readFileSync(manifest, 'utf8')) as { checks?: string[]; codes?: string[] }) : {};
  expect(m.checks ?? [], 'the playtest plug-in registers controls.agree beside playtest, side.feel and rules.legal').toEqual(expect.arrayContaining(['playtest', 'side.feel', 'rules.legal', 'controls.agree']));
  expect(m.codes ?? [], 'and lists its codes').toEqual(expect.arrayContaining(['controls.inert', 'controls.axis', 'controls.sign', 'controls.rate']));
}
export async function agree(s: Stage, spec: Obj): Promise<{ r: Result; plays: Played[] }> {
  registered();
  const from = s.pool.log.length;
  const r = await runCheck(s.hub, spec);
  return { r, plays: s.pool.log.slice(from) };
}

export const botEntries = (p: Played): Obj[] => ((p.reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] === 'bot');
const stepped = (plays: readonly Played[]): Played[] => plays.filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);
export const isReplay = (p: Played): boolean => !p.call['bot'] && typeof p.call['track'] === 'number';
export const runPlays = (plays: readonly Played[]): Played[] => stepped(plays).filter((p) => !isReplay(p));

export function directionOf(p: Played): string {
  const e = botEntries(p)[0];
  if (!e) return 'baseline';
  const v = e['value'] as Obj;
  if (typeof v['stick'] === 'string') {
    const [x, y] = [Number(v['x']), Number(v['y'])];
    const action = v['stick'] === 'left' ? 'move' : 'turn';
    if (action === 'turn') return x > 0 ? 'turn +' : 'turn -';
    if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'move +x' : 'move -x';
    return y > 0 ? 'move +y' : 'move -y';
  }
  return typeof v['action'] === 'number' ? 'jump' : `other ${JSON.stringify(v)}`;
}
export function byDirection(plays: readonly Played[]): Map<string, Played> {
  const out = new Map<string, Played>();
  for (const p of runPlays(plays)) {
    const d = directionOf(p);
    if (!out.has(d)) out.set(d, p);
  }
  return out;
}

const posAt = (v: unknown): number[] => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as number[]) : (v as number[]));
export const positions = (p: Played, path = POS): number[][] => (((p.reply['values'] as Obj | undefined)?.[path] as unknown[] | undefined) ?? []).map(posAt);
export const yaws = (p: Played): number[] => (((p.reply['values'] as Obj | undefined)?.[YAW] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));

const RAD = Math.PI / 180;
export function unitFrame(p: Played): { along: number; right: number } {
  const xs = positions(p);
  const last = xs[xs.length - 1] ?? [...START];
  const [dx, dz] = [last[0]! - START[0], last[2]! - START[2]];
  const r = HEADING * RAD;
  return { along: dx * Math.sin(r) + dz * Math.cos(r), right: -dx * Math.cos(r) + dz * Math.sin(r) };
}
export const turned = (p: Played): number => { const y = yaws(p); return (y[y.length - 1] ?? HEADING) - HEADING; };
export const rise = (p: Played): number => Math.max(0, ...positions(p).map((v) => v[1]! - START[1]));
export const sideMoved = (p: Played, start: readonly number[]): { x: number; y: number } => {
  const xs = positions(p, SIDE_POS);
  const last = xs[xs.length - 1] ?? [...start];
  return { x: last[0]! - start[0]!, y: last[1]! - start[1]! };
};

export function replayed(plays: readonly Played[], run: Played): string[] {
  const replays = stepped(plays).filter((p) => isReplay(p) && p.piece === run.piece && p.reply['final'] === run.reply['final']);
  if (!replays.length) return [`${directionOf(run)}: no play from its track alone (no bot) reaches its final full-state hash ${String(run.reply['final'])}`];
  const same = replays.some((p) => JSON.stringify(p.reply['checkpoints']) === JSON.stringify(run.reply['checkpoints']));
  return same ? [] : [`${directionOf(run)}: its replay reaches the same final hash but other checkpoint hashes`];
}
export function botOnly(plays: readonly Played[]): string[] {
  return runPlays(plays).flatMap((p) => ((p.reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] !== 'bot').map((e) => `${directionOf(p)}: an entry written by ${String(e['writer'])}: ${JSON.stringify(e['value'])}`));
}
export const fullTilt = (v: Obj): boolean => Math.max(Math.abs(Number(v['x'] ?? 0)), Math.abs(Number(v['y'] ?? 0))) === FULL;

export function failure(r: Result, code: string, what: string): string {
  const f = r.failures.find((x) => x.message.startsWith(code));
  expect(f, `${what} fails ${code}: ${shown(r)}`).toBeDefined();
  return f!.message;
}
export const names = (message: string, ...parts: (string | RegExp)[]): string[] =>
  parts.flatMap((p) => ((typeof p === 'string' ? message.includes(p) : p.test(message)) ? [] : [`the message doesn't name ${String(p)}: ${message}`]));
export const degrees = (v: string): RegExp => new RegExp(`(^|[^0-9.])${v.replace(/[+]/g, '\\+').replace(/^[-−]/, '[-−]')}(\\.0+)? ?°`);

export interface Kit { kit: Obj; fill: (name: string) => Obj; fixtures: string[] }
export async function agreeKit(pool: Pool): Promise<Kit> {
  const m = await kitModule();
  expect(typeof m['agreeKit'], 'the plug-in\'s kit.ts exports agreeKit(replica): check.kind@1\'s kit for kind controls.agree').toBe('function');
  expect(typeof m['agreePieces'], 'and agreePieces(): the pieces its cases name').toBe('function');
  adoptKitPieces(m['agreePieces']() as Record<string, Obj>);
  const replica = () => async (piece: string, run: Obj): Promise<Obj> => pool.direct(piece, run);
  const kit = m['agreeKit'](replica) as Obj;
  const fill = (name: string): Obj => {
    if (name === 'clean') return (kit['clean']() as Obj[])[0]!;
    const p = (kit['planted'] as Obj[]).find((x) => x['name'] === name);
    expect(p, `the kit plants a controls.agree runner named ${name}: ${JSON.stringify((kit['planted'] as Obj[]).map((x) => x['name']))}`).toBeDefined();
    return p!['fill'] as Obj;
  };
  return { kit, fill, fixtures: (kit['fixtures'] as Obj[]).map((f) => String(f['id'])) };
}
export function caughtNaming(report: Obj, test: (message: string, id: string) => boolean): Obj[] {
  return (report['cases'] as Obj[]).filter((c) => c['outcome'] === 'FAIL' && test(String(c['message']), String(c['id'])));
}
