import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  REPO, arr, derivedOf, isObject, obj, oneOfKind, paramOf, runShow, scenario, sceneDoc, show, shown,
  type Derived, type JsonObject, type JsonValue, type Pack,
} from '../433/helpers.ts';
import {
  DARK_SKY, cameraOf, frameAt, framesOf, inconclusive, look, matte, offReferenceMac, requireMetal, runGpu, sessionDoc,
  view3dCall, within, writeJson, type Size,
} from '../1634/helpers.ts';
import { EV_TODAY, autoRange, project, type Pinhole, type V3 } from '../1634/reference.ts';

export type { JsonObject, JsonValue };

export const AC = {
  1: 'AC1 #2054.46de3b6b',
  2: 'AC2 #2054.e44715ba',
  3: 'AC3 #2054.b0129c45',
} as const;

export const SLOW = 3_600_000;

export const PACK_NEXT: Pack = { id: 'deepbuild/scene_m', version: '1.1.0', dir: join(REPO, 'packs', 'scene_m-1.1.0') };

export type ShowPlanted = 'range_word_dropped' | 'falloff_one_drawn';

export const VIEW_SIZE: Size = [640, 360];
export const viewFrom = (eye: V3): Pinhole => ({ position: eye, target: [eye[0], eye[1], eye[2] - 1], fov: 90, size: VIEW_SIZE, near: 0.05 });
export const VIEW_LOOK: JsonObject = look('none', EV_TODAY);
export const SLAB = 0.02;
export const READ_RADIUS = 1;

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURE = obj(JSON.parse(readFileSync(join(HERE, 'fixtures', 'light-range.json'), 'utf8')) as JsonValue, 'fixtures/light-range.json');

export interface Word { id: string; recipe: string; params: JsonObject; word: string }
export const wordOf = (v: JsonValue | undefined, what: string): Word => {
  const o = obj(v, what);
  return { id: String(o['id']), recipe: String(o['recipe']), params: obj(o['params'], `${what}.params`), word: String(o['word'] ?? '') };
};
export const writes = (w: Word): string => (w.params[w.word] === undefined ? `${w.word} unwritten` : `${w.word} written as ${JSON.stringify(w.params[w.word])}`);

export const automatic = (power: number): number => autoRange(power, EV_TODAY);

export function packProblems(): string[] {
  return existsSync(join(PACK_NEXT.dir, 'pack.json')) ? [] : [`the pack's next minor, ${PACK_NEXT.id}@${PACK_NEXT.version}, has no packs/scene_m-${PACK_NEXT.version}/pack.json`];
}

export function copyWithoutCensus(dest: string): string {
  expect(packProblems(), 'the pack\'s next minor is on disk to copy').toEqual([]);
  cpSync(PACK_NEXT.dir, dest, { recursive: true });
  const manifest = obj(JSON.parse(readFileSync(join(dest, 'pack.json'), 'utf8')) as JsonValue, 'pack.json');
  delete manifest['census'];
  writeFileSync(join(dest, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dest;
}

export interface PackSource { source: string; dir: string; installs: boolean }

export const withoutCensus = (dir: string): PackSource =>
  ({ source: 'the pack without its census', dir: copyWithoutCensus(join(dir, 'scene_m-1.1.0-no-census')), installs: true });

export const packSources = (dir: string): PackSource[] =>
  [{ source: 'the pack as shipped', dir: PACK_NEXT.dir, installs: false }, withoutCensus(dir)];

export interface PackCheck { state: string; issues: JsonObject[] }

export interface Shown { check: PackCheck; replies: JsonObject[] }

export function showDocs(bin: string, evidence: string, docs: [string, Word[]][], planted: ShowPlanted, packDir: string): Shown {
  const ids = docs.map((_, i) => `01JB2054R${String(i + 1).padStart(17, '0')}`);
  const calls = docs.map(([title, words], i) => {
    const items: Record<string, JsonObject> = {};
    for (const w of words) items[w.id] = { kind: w.recipe, params: w.params };
    return show(ids[i]!, sceneDoc(title, items, [PACK_NEXT]));
  });
  const sc = scenario(evidence, ids, [{ call: 'packs' }, ...calls], [{ ...PACK_NEXT, dir: packDir }]);
  sc['planted'] = planted;
  const [packs, ...replies] = runShow(bin, sc);
  return { check: packCheckOf(packs!), replies };
}

function packCheckOf(reply: JsonObject): PackCheck {
  const rows = arr(reply['packs'], 'the packs reply').map((r, i) => obj(r, `packs[${i}]`))
    .filter((r) => r['pack'] === PACK_NEXT.id && r['version'] === PACK_NEXT.version);
  if (rows.length !== 1) return { state: `${rows.length} rows for ${PACK_NEXT.id}@${PACK_NEXT.version}`, issues: [] };
  return { state: String(rows[0]!['state']), issues: arr(rows[0]!['issues'] ?? [], 'the pack row\'s issues').map((v, i) => obj(v, `issues[${i}]`)) };
}

const inertField = (issue: JsonObject, word: string): boolean =>
  issue['severity'] === 'error' && isObject(issue['actual']) && issue['actual']['part'] === 'field.effect' && issue['actual']['field'] === word;

export function packCheckRefusals(check: PackCheck, words: readonly string[]): string[] {
  if (check.state !== 'refused') return [];
  return words.flatMap((word) => check.issues.filter((i) => inertField(i, word))
    .map((i) => `${word}: the pack check refuses ${PACK_NEXT.id}@${PACK_NEXT.version} at install: ${shown(i)}`));
}

export function installedOrRefusedNaming(check: PackCheck, words: readonly string[], p: PackSource, what: string): 'installed' | 'refused' {
  const allowed = p.installs ? ['installed'] : ['installed', 'refused'];
  expect(allowed, `${what} on ${p.source}: the pack check ${p.installs ? 'installs the twin, since no census maps a word for field.effect to try' : 'installs the twin or refuses it'}; its row reads ${check.state}, with issues ${shown(check.issues)}`).toContain(check.state);
  if (check.state === 'refused') {
    for (const word of words) {
      expect(packCheckRefusals(check, [word]).length, `${what}: the pack check refuses the twin with a field.effect error naming ${word}; its issues were ${shown(check.issues)}`).toBeGreaterThan(0);
    }
  }
  return check.state as 'installed' | 'refused';
}

interface Entry { code: string; path: string; fix: string; raw: JsonObject }
function entries(reply: JsonObject, key: 'issues' | 'notices'): Entry[] {
  return arr(reply[key] ?? [], key).map((v, i) => {
    const o = obj(v, `${key}[${i}]`);
    return { code: String(o['code']), path: typeof o['path'] === 'string' ? o['path'] : '', fix: typeof o['fix'] === 'string' ? o['fix'] : '', raw: o };
  });
}
export function presentedProblems(reply: JsonObject, what: string): string[] {
  if (reply['outcome'] === 'presented') return [];
  return [`${what}: the revision is ${String(reply['outcome'])}, not presented; its issues were ${shown(entries(reply, 'issues').map((e) => e.raw))}`];
}

export function rangeOf(reply: JsonObject, w: Word, kind: string): { found?: Derived; range?: number | undefined; problem?: string } {
  const { found, problem } = oneOfKind(reply, w.id, kind);
  if (!found) return { problem: `${problem!} (${writes(w)})` };
  const r = paramOf(found, 'range');
  return { found, range: typeof r === 'number' && Number.isFinite(r) ? r : undefined };
}

export function rangeProblems(reply: JsonObject, c: JsonObject, tolerance: number): string[] {
  const w = wordOf(c, `ac1 case ${String(c['id'])}`);
  const want = c['range'] as number;
  const { range, problem } = rangeOf(reply, w, String(c['kind']));
  if (problem) return [problem];
  if (range === undefined) {
    return [`${w.id}: ${writes(w)}: its ${String(c['kind'])} names no range, so it takes our automatic range (${automatic(800).toFixed(2)} m at 800 lm), not ${want} m`];
  }
  return Math.abs(range - want) <= tolerance ? [] : [`${w.id}: ${writes(w)}: its ${String(c['kind'])} has range ${range} m, not ${want} m`];
}

export interface Square { id: string; distance: number; azimuth: number; side: number }
export const squaresOf = (v: JsonValue | undefined): Square[] => arr(v, 'ac2.squares').map((s, i) => {
  const o = obj(s, `ac2.squares[${i}]`);
  return { id: String(o['id']), distance: o['distance'] as number, azimuth: o['azimuth'] as number, side: o['side'] as number };
});
const along = (azimuth: number): V3 => [Math.sin((azimuth * Math.PI) / 180), 0, -Math.cos((azimuth * Math.PI) / 180)];
const at = (from: V3, dir: V3, d: number): V3 => [from[0] + dir[0] * d, from[1] + dir[1] * d, from[2] + dir[2] * d];
export const nearest = (lamp: V3, s: Square): V3 => at(lamp, along(s.azimuth), s.distance);
export const slab = (lamp: V3, s: Square, mat: string): JsonObject =>
  ({ kind: 'mark.box@1', params: { size: [s.side, s.side, SLAB] }, at: { pos: at(lamp, along(s.azimuth), s.distance + SLAB / 2), rot: [0, -s.azimuth, 0] }, material: mat });

export interface Squares { check: PackCheck; failures: string[]; reads: Map<string, number>; share: number }

export function onReferenceMac(): void {
  requireMetal();
  const why = offReferenceMac();
  if (why) inconclusive(`the squares' readings count on a reference Mac (issue #2054: Runs on); ${why}`);
}

export function readSquares(showBin: string, gpu: string, dir: string, planted: ShowPlanted, packDir: string): Squares {
  const ac2 = obj(FIXTURE['ac2'], 'ac2');
  const lampWord = wordOf(ac2['lamp'], 'ac2.lamp');
  const showDir = join(dir, 'show');
  mkdirSync(showDir);
  const { check, replies: [reply] } = showDocs(showBin, showDir, [['Three squares: the lamp', [lampWord]]], planted, packDir);
  const failures = [...packProblems(), ...presentedProblems(reply!, 'the lamp\'s revision')];
  const { found, problem } = oneOfKind(reply!, lampWord.id, 'light.point@1');
  if (!found) {
    const unlit = squaresOf(ac2['squares']).map((s) => `${s.id}: no light reaches it, since ${problem!}`);
    return { check, failures: [...failures, ...unlit], reads: new Map(), share: NaN };
  }
  const light: JsonObject = { kind: found.kind, params: found.item['params'] ?? {} };
  if (found.item['at'] !== undefined) light['at'] = found.item['at'];
  const drawn = drawSquares(gpu, dir, light);
  return { check, ...drawn, failures: [...failures, ...drawn.failures] };
}

function drawSquares(gpu: string, dir: string, light: JsonObject): Omit<Squares, 'check'> {
  const ac2 = obj(FIXTURE['ac2'], 'ac2');
  const lampWord = wordOf(ac2['lamp'], 'ac2.lamp');
  const squares = squaresOf(ac2['squares']);
  const share = obj(ac2['share'], 'ac2.share');
  const reads = new Map<string, number>();
  const out = { failures: [] as string[], reads, share: NaN };
  const gpuDir = join(dir, 'gpu');
  mkdirSync(gpuDir);
  const lamp = (lampWord.params['position'] as V3) ?? [0, 0, 0];
  const items: Record<string, JsonObject> = { cam: cameraOf(viewFrom(lamp)), sky: DARK_SKY, white: matte(ac2['albedo'] as number), lamp: light };
  for (const s of squares) items[s.id] = slab(lamp, s, 'white');
  const doc = writeJson(gpuDir, 'squares', sessionDoc('squares-2054', VIEW_SIZE, 'work_product', items));
  const [drawn] = runGpu(gpu, gpuDir, [view3dCall({ doc, look: VIEW_LOOK, size: VIEW_SIZE, targets: ['linear', 'ids'] })]);
  const f = frameAt(framesOf(gpuDir, drawn!, VIEW_SIZE, 'the squares'), 0, 'the squares');
  expect(f.linear && f.ids, 'the frame holds its linear and object-ID targets').toBeTruthy();
  const view = viewFrom(lamp);
  for (const s of squares) {
    const [px, py] = project(view, nearest(lamp, s));
    const [x, y] = [Math.floor(px), Math.floor(py)];
    if (!within(f.ids!, s.id, x, y, READ_RADIUS)) {
      out.failures.push(`${s.id}: the pixels about (${x}, ${y}), where its point nearest the lamp lands, show ${String(f.ids!.at(x, y))}, not ${s.id}`);
      continue;
    }
    let sum = 0; let n = 0;
    for (let dy = -READ_RADIUS; dy <= READ_RADIUS; dy++) for (let dx = -READ_RADIUS; dx <= READ_RADIUS; dx++) {
      const c = f.linear!.at(x + dx, y + dy); sum += (c[0] + c[1] + c[2]) / 3; n++;
    }
    reads.set(s.id, sum / n);
  }
  const [near, mid, far] = squares;
  const r2 = reads.get(near!.id); const r4 = reads.get(mid!.id); const r6 = reads.get(far!.id);
  if (r2 !== undefined && !(r2 > 0)) out.failures.push(`${near!.id}: reads ${r2} at ${near!.distance} m, unlit, so no share can be read`);
  if (r2 !== undefined && r2 > 0 && r4 !== undefined) {
    out.share = r4 / r2;
    const want = share['want'] as number; const tolerance = share['within'] as number;
    if (!(Math.abs(out.share - want) <= tolerance)) {
      out.failures.push(`${mid!.id}: at ${mid!.distance} m it reads ${pct(out.share)}% of ${near!.id}'s linear radiance (${r4.toFixed(5)} of ${r2.toFixed(5)}), not ${pct(want, 2)}% within ${pct(tolerance, 1)} points`);
    }
  }
  const dark = ac2['dark'] as number;
  if (r6 !== undefined && !(Math.abs(r6) <= dark)) {
    out.failures.push(`${far!.id}: at ${far!.distance} m, past the lamp's 5 m range, it reads ${r6.toFixed(5)} from the light, not 0`);
  }
  return out;
}
export const pct = (share: number, digits = 1): string => (share * 100).toFixed(digits);

export const fixNames = (fix: string, n: string): boolean => new RegExp(`(^|[^0-9.])${n.replace('.', '\\.')}(\\.0+)?(?!\\.?[0-9])`).test(fix);

export function refusedProblems(reply: JsonObject, c: JsonObject): string[] {
  const w = wordOf(c, `ac3 refused ${String(c['id'])}`);
  const path = `items/${w.id}/params/${w.word}`;
  const issues = entries(reply, 'issues');
  const here = issues.filter((e) => e.path === path || e.path.startsWith(`${path}/`));
  const out: string[] = [];
  const names = c['fixNames'];
  if (here.length === 0) {
    out.push(`${w.id}: ${writes(w)}: the revision holds no issue at ${path}; its issues were ${shown(issues.map((e) => e.raw))}`);
  } else if (typeof names === 'string' && !here.some((e) => fixNames(e.fix, names))) {
    out.push(`${w.id}: ${writes(w)}: the issue at ${path} has fix ${JSON.stringify(here.map((e) => e.fix))}, which doesn't name ${names}`);
  }
  const drawn = derivedOf(reply, w.id);
  if (reply['outcome'] === 'presented' && drawn.length > 0) {
    out.push(`${w.id}: ${writes(w)}: refused, yet drawn as ${drawn.map((d) => `${d.id} ${d.kind}`).join(', ')}`);
  }
  return out;
}

export function expansionText(reply: JsonObject, instance: string): string {
  const swap = (v: JsonValue): JsonValue => {
    if (typeof v === 'string') return v === instance || v.startsWith(`${instance}.`) ? `<instance>${v.slice(instance.length)}` : v;
    if (Array.isArray(v)) return v.map(swap);
    if (isObject(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, swap(v[k]!)]));
    return v;
  };
  return JSON.stringify(derivedOf(reply, instance).map((d) => swap({ ...d.item, id: d.id })));
}

export const pairOf = (pair: JsonObject): [Word, Word] =>
  (['written', 'unwritten'] as const).map((k) => wordOf({ ...obj(pair[k], `ac3 pair ${k}`), word: pair['word']! }, `ac3 pair ${k}`)) as [Word, Word];

export function sameProblems(written: JsonObject, unwritten: JsonObject, pair: JsonObject): string[] {
  const kind = String(pair['kind']);
  const [a, b] = pairOf(pair);
  const out: string[] = [];
  for (const [w, reply] of [[a, written], [b, unwritten]] as const) {
    out.push(...presentedProblems(reply, `${w.id}'s revision (${writes(w)})`));
    const { problem } = oneOfKind(reply, w.id, kind);
    if (problem) out.push(`${problem} (${writes(w)})`);
  }
  if (out.length > 0) return out;
  const [ta, tb] = [expansionText(written, a.id), expansionText(unwritten, b.id)];
  return ta === tb ? [] : [`${a.id}: ${writes(a)} expands to ${ta.slice(0, 700)}, not the same item as ${b.id} with ${b.word} unwritten: ${tb.slice(0, 700)}`];
}
