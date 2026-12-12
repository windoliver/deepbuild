import { join } from 'node:path';
import { expect } from 'vitest';
import {
  DOC, Script, YOU_PEER, assemble, isObject, named, num, obj, presented, putEvidence, regionAt, regionsOf, runShow, scenario, show, type Entry, type JsonObject, type Program,
  type Region,
} from '../541/helpers.ts';
import { actions, logicItem, piece } from '../541/fixtures.ts';
import { stubProgram, type Writes } from '../541/programs.ts';
import type { FixturePad, Page, Played } from '../541/web.ts';

const FRAMES = 90;
export const A = 0;
export const B = 1;
const MODE_FROM = 15;
const SLOTS = 8;
const WRITES_AT = 16384;
const ENTRY_BYTES = 24;

const LOG_WRITES: Writes = [['mode', 'i32', 1], ['count', 'i32', 1], ...Array.from({ length: SLOTS }, (_, i): [string, 'i32', number] => [`r${i}`, 'i32', 1])];

export const twoContexts = (): JsonObject => ({
  moves: actions({
    actions: { a: { pad: ['south'], release: true }, b: { pad: ['south'], release: true, key_repeat: { delay: 0.25, rate: 10 } } },
    contexts: { zero: ['a'], one: ['b'] },
    context: 'rules.mode',
  }),
});
export const oneContext = (): JsonObject => ({
  moves: actions({ actions: { a: { pad: ['south'], release: true } }, contexts: { play: ['a'] } }),
});

const PAD_IDS = [
  'Fixture pad 5515 one (STANDARD GAMEPAD Vendor: 5515 Product: 0001)',
  'Fixture pad 5515 two (STANDARD GAMEPAD Vendor: 5515 Product: 0002)',
] as const;
export function southPads(press: [number, number], letGo: [number, number]): FixturePad[] {
  return PAD_IDS.map((id, i) => ({ id, mapping: 'standard', changes: [{ frame: press[i]!, buttons: { 0: 1 } }, { frame: letGo[i]!, buttons: { 0: 0 } }] }));
}

const document = (name: string, controls: JsonObject, program: Program): JsonObject => piece(name, controls, [logicItem('rules', program, LOG_WRITES, ['moves'])], [program]);

function logProgram(map: Region[]): Program {
  const moves = regionAt(map, 'reads', 'moves');
  const write = (name: string): number => WRITES_AT + regionAt(map, 'writes', name);
  const count = write('count');
  const slots = Array.from({ length: SLOTS }, (_, i) => `
        (if (i32.eq (local.get $c) (i32.const ${i})) (then (i32.store (i32.const ${write(`r${i}`)}) (local.get $code))))`).join('');
  return assemble(`log_${moves}_${Array.from({ length: SLOTS }, (_, i) => write(`r${i}`)).join('_')}_${count}_${write('mode')}`, `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $at i32) (local $c i32) (local $code i32)
    (i32.store (i32.const ${write('mode')}) (i64.ge_s (local.get $k) (i64.const ${MODE_FROM})))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (i32.load (i32.const ${moves}))))
        (local.set $at (i32.add (i32.const ${moves + 16}) (i32.mul (local.get $i) (i32.const ${ENTRY_BYTES}))))
        (local.set $c (i32.load (i32.const ${count})))
        (local.set $code (i32.add
          (i32.add (i32.mul (i32.wrap_i64 (local.get $k)) (i32.const 10000)) (i32.mul (i32.load (local.get $at)) (i32.const 1000)))
          (i32.add (i32.mul (i32.load offset=4 (local.get $at)) (i32.const 100)) (i32.load offset=8 (local.get $at)))))${slots}
        (i32.store (i32.const ${count}) (i32.add (local.get $c) (i32.const 1)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))))`);
}

const programs = new Map<string, Program>();
function programFor(name: string, controls: JsonObject, evidence: string): Program {
  const known = programs.get(name);
  if (known) return known;
  const stub = stubProgram();
  putEvidence(evidence, stub.bytes);
  const s = new Script();
  const shown = s.present(DOC(90), document(name, controls, stub));
  const regions = s.regions(DOC(90), 'rules');
  const r = runShow(scenario(evidence, DOC(90), s.calls), `the ${name} fixture with a stub program, for its region map`);
  presented(r[shown]!, `the ${name} fixture with a stub program`);
  const program = logProgram(regionsOf(r[regions]!, 'rules', `the ${name} fixture`));
  programs.set(name, program);
  return program;
}

function exportWeb(evidence: string, id: string, doc: JsonObject, program: Program, out: string, track: JsonObject[], what: string): void {
  putEvidence(evidence, program.bytes);
  const sc: JsonObject = {
    evidence, sessions: {}, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [id]: { panel: 'main' } },
    calls: [{ call: 'deep show', peer: YOU_PEER, doc: id, document: doc, include: ['issues'] }, { call: 'export', doc: id, out, video: { codec: 'web' }, track }],
  };
  const [shown, exported] = runShow(sc, `${what} exported to the web`);
  const errors = (Array.isArray(shown!['issues']) ? shown!['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(shown!['outcome'], `${what} is presented: ${show(shown, 2500)}`).toBe('presented');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
  expect(exported!['outcome'], `${what} exports with video.codec web: ${show(exported, 2500)}`).toBe('exported');
}

interface Web { open: (root: string, what: string) => Promise<Page> }
export interface Read { step: number; tag: number; of: number; repeat: number }
export interface Run { played: Played; moves: Entry[]; reads: Read[]; recorded: JsonObject[] }

export async function playWeb(web: Web, temp: () => string, name: string, controls: JsonObject, pads: FixturePad[], track: JsonObject[], what: string): Promise<Run> {
  const evidence = temp();
  const program = programFor(name, controls, evidence);
  const out = join(temp(), 'bundle');
  exportWeb(evidence, DOC(track.length ? 2 : 1), document(name, controls, program), program, out, track, what);
  const page = await web.open(out, `${what}, in the web player`);
  const played = await page.play(pads, FRAMES, what);
  const raw = Array.isArray(played.probe['entries']) ? played.probe['entries'] : [];
  const recorded = raw.filter(isObject).filter((e) => e['control'] === 'moves').map(({ seq: _seq, ...e }) => e);
  return { played, moves: played.entries.filter((e) => e.control === 'moves'), reads: readsOf(played, what), recorded };
}

function readsOf(played: Played, what: string): Read[] {
  const values = obj(played.probe['values'], `${what}: probe().values`);
  const count = num(values['rules.count'], `${what}: probe().values["rules.count"], how many entries of moves the logic item read`);
  expect(count, `${what}: the logic item read ${count} entries of moves, more than the ${SLOTS} its log keeps`).toBeLessThanOrEqual(SLOTS);
  return Array.from({ length: count }, (_, i) => {
    const code = num(values[`rules.r${i}`], `${what}: probe().values["rules.r${i}"]`);
    return { step: Math.floor(code / 10000), tag: Math.floor(code / 1000) % 10, of: Math.floor(code / 100) % 10, repeat: code % 100 };
  });
}

export const isRepeat = (e: Entry): boolean => isObject(e.value) && typeof e.value['repeat'] === 'number' && e.value['repeat'] > 0;
export const down = (action: number): JsonObject => ({ action, repeat: 0 });
export const up = (action: number): JsonObject => ({ release: action });

export interface Want { value: JsonObject; step: number }
export const wanted = (list: Want[]): string => list.map((w) => `${JSON.stringify(w.value)} at step ${w.step}`).join('; ');
export const written = (list: Entry[]): string => list.map(named).join('; ') || 'no entry';

export function asRead(e: Entry): Omit<Read, 'step'> {
  const v = isObject(e.value) ? e.value : {};
  if (typeof v['release'] === 'number') return { tag: 3, of: v['release'], repeat: 0 };
  return { tag: 0, of: typeof v['action'] === 'number' ? v['action'] : -1, repeat: typeof v['repeat'] === 'number' ? v['repeat'] : -1 };
}
export const readText = (r: Omit<Read, 'step'> & { step?: number }): string => `${r.tag === 3 ? `release of ${r.of}` : `action ${r.of} repeat ${r.repeat}`}${r.step === undefined ? '' : ` at step ${r.step}`}`;
