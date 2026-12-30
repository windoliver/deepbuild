import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, str, type JsonObject } from '../190/helpers.ts';
import { graphBytes } from '../271/helpers.ts';
import { readNav } from '../271/graph.ts';
import { probeText, WRITES_AT, type Slot } from '../273/programs.ts';
import { piece, type ItemSpec } from '../416/interfaces/helpers.ts';
import { moduleOf, packOf, readOffset, sideLib, writeOffsets } from '../939/helpers.ts';
import { assemble } from '../939/wat.ts';
import { keepPiece, lockPlay, ownPlay, playtestSpec, runCheck, runSeed, shown, type Obj, type Result, type Stage } from '../6001/stage.ts';
import { ALIVE, CONTROLS, FORM, HALF, HERO, ME, PAD, POS, RATE, ROOMS, SEED, SPACE_CONTROLS, bytesOf, type SideLevel } from './fixtures.ts';
import { partyProgram, partyWrites, roomProgram, roomWrites, type Force } from './programs.ts';

export {
  TIMEOUT, baseDrive, baseStage, canon, driveBin, firstDiffering, lockPlay, logicBin, ownPlay, playtestSpec, prebuild, refusedBeforeAnyRun, runCheck, shown, stage, stepped, word,
  type Obj, type Result, type Stage,
} from '../6001/stage.ts';

export interface Bend { deadSwitch?: boolean; force?: Force }
function partyPiece(l: SideLevel, o: Bend): JsonObject {
  const lib = sideLib();
  const actions = l.switches ? 4 : 3;
  const writes = partyWrites(l.starts.length, actions, l.flagged === null ? [] : Object.keys(l.regions));
  const program = partyProgram(writeOffsets(writes, [PAD]), moduleOf(lib), {
    rate: RATE, form: FORM, starts: l.starts, half: HALF, regions: l.regions, flagged: l.flagged, hazards: l.rows.filter((r) => r.class === 'hazard'), actions,
    switches: l.switches && !o.deadSwitch, force: o.force ?? null, pad: readOffset(writes, PAD),
  });
  const item = { program, writes: writes as never, stepRate: RATE, assets: [bytesOf(l)], links: [lib] } as ItemSpec;
  const p = piece(SEED, { [HERO]: item }, [packOf(lib)]);
  p['controls'] = CONTROLS;
  p['class'] = 'figure';
  obj(obj(obj(p['items'], 'items')[HERO], HERO)['params'], 'params')['reads'] = [PAD];
  return p;
}
export const keepParty = (l: SideLevel, o: Bend = {}): string => keepPiece(JSON.stringify([l.name, o]), () => partyPiece(l, o));

function roomLayout(writes: JsonObject): { slots: Record<string, Slot>; pad: number } {
  const probe = assemble('probe5983', probeText());
  const params: JsonObject = { program: probe.sha, writes, reads: [PAD], step_rate: RATE, budget: { memory: 16 } };
  const [reply] = onHost([checkCall({ seed: SEED, controls: SPACE_CONTROLS, items: { [HERO]: { kind: 'logic@1', params } }, assets: { [probe.sha]: probe.b64 } })]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe: ${JSON.stringify(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')[HERO], `items.${HERO}`)['layout'], 'the probe\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const pad = entries.find((e) => e.region === 'reads' && e.name === PAD);
  if (!pad) throw Error(`the probe's layout has no reads entry ${PAD}`);
  return { slots: Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }])), pad: pad.offset };
}
export async function keepRooms(): Promise<{ at: string; nav: string }> {
  const graph = await graphBytes(ROOMS.params, ROOMS.world);
  const nav = readNav(graph).sha;
  const at = keepPiece('two rooms', () => {
    const writes = roomWrites(ROOMS.starts.length) as unknown as JsonObject;
    const program = roomProgram({ rate: RATE, starts: ROOMS.starts, yaw: ROOMS.yaw, walls: ROOMS.walls, ...roomLayout(writes) });
    const params: JsonObject = { program: program.sha, writes, reads: [PAD], step_rate: RATE, assets: [nav], budget: { memory: 16 } };
    return { seed: SEED, controls: SPACE_CONTROLS, items: { [HERO]: { kind: 'logic@1', params } }, assets: { [program.sha]: program.b64, [nav]: graph.toString('base64') } };
  });
  return { at, nav };
}

export interface Ran { i: number; seed: number; run: Obj; replay: Obj | undefined }
export interface Checked { r: Result; runs: Ran[]; at: string }
export async function check(s: Stage, at: string, iface: JsonObject, bot: Obj, o: { goals: JsonObject[]; runs: number; span: number; stuck?: Obj }): Promise<Checked> {
  const play = await lockPlay(iface as Obj);
  const from = s.pool.log.length;
  const { span, ...rest } = o;
  const r = await runCheck(s.hub, playtestSpec({ piece: at, bots: [bot], seed: SEED, span: { steps: span }, play, ...rest }));
  const log = s.pool.log.slice(from).filter((p) => p.piece === at && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
  const runs = Array.from({ length: o.runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const mine = log.filter((p) => p.call['seed'] === seed);
    const run = mine.find((p) => p.call['bot']);
    return run ? [{ i, seed, run: run.reply, replay: mine.find((p) => !p.call['bot'] && Array.isArray(p.call['track']))?.reply }] : [];
  });
  return { r, runs, at };
}
export function allPlayed(c: Checked, runs: number, what: string): void {
  expect(c.runs.length, `${what}: the replica played ${runs} runs: ${shown(c.r)}`).toBe(runs);
}

export interface Series { pos: number[][][]; me: number[]; alive: number[][] }
export async function seriesOf(s: Stage, at: string, span: number, x?: Ran): Promise<Series> {
  const reply = await ownPlay(s, at, { seed: x?.seed ?? SEED, span: { steps: span }, track: x?.run['entries'] ?? [], values: [POS, ME, ALIVE], frames: [] });
  const of = (path: string): unknown[] => {
    const v = reply['values']?.[path] as unknown[] | undefined;
    expect(v?.length, `this suite's own play of ${at} answers ${path} at each of ${span} steps`).toBe(span);
    return v!;
  };
  return { pos: of(POS) as number[][][], me: of(ME).map((v) => Number(Array.isArray(v) ? v[0] : v)), alive: of(ALIVE) as number[][] };
}
export const goalStep = (r: Result, i: number, goal: string): number | undefined =>
  (r as unknown as { runs?: { goals?: Record<string, { step?: number }> }[] }).runs?.[i]?.goals?.[goal]?.step;
export const failureIn = (r: Result, i: number, code: string): string[] =>
  r.failures.filter((f) => f.test === `bot 0 run ${i}` && f.message.startsWith(code)).map((f) => f.message);
export const pressesOf = (run: Obj, index: number): Obj[] => ((run['entries'] as Obj[] | undefined) ?? []).filter((e) => e['control'] === PAD && e['value']?.['action'] === index);
