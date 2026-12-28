import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { afterAll, expect } from 'vitest';
import { below, seeded } from '../1897/helpers.ts';
import {
  FLICKS, REPO, TIMEOUT, arr, blocked, frameLength, int, isObject, obj, sha256, show, str, type JsonObject, type JsonValue, type Rate,
} from '../501/helpers.ts';
import { budgetCall as budgetCall239, docFile as docFile239, groupFailures as groupFailures239, flicksOf, type Film as Film239 } from '../239/helpers.ts';
import { fidelityOf, meetsFloor, readMovie, samplesOf, trackOf } from '../157/helpers.ts';
import { receiptOf } from '../501/helpers.ts';

export {
  FLICKS, REPO, TIMEOUT, arr, blocked, failsNaming, inconclusive, int, isObject, none, obj, present as presentFromShell, putEvidence, receiptOf,
  referenceMacProblem, runShow, scenario as shellScenario, sha256, show, snapshotPicture, str, useTemp, DOC as SHELL_DOC,
  type JsonObject, type JsonValue, type Rate,
} from '../501/helpers.ts';
export { H264_AAC } from '../157/helpers.ts';
export { REFERENCE, RUNS, budgetOf, type Budget } from '../1899/helpers.ts';
export {
  DOC, REQ, VERDICT, agentScenario, compared, errorsIn, flatMeter, flicksOf, hashFailures, issuesIn, loadProblem, presentedClean,
  rowOf, runGpu, showFilm, tOf, type Compared,
} from '../239/helpers.ts';

export const AC = {
  1: 'AC1 #77.8d9bc311',
  2: 'AC2 #77.2750eb98',
  3: 'AC3 #77.5cd99373',
  4: 'AC4 #77.821fb107',
  5: 'AC5 #77.b55780b5',
} as const;

export const FILMS = [
  'strokes-and-paper', 'camera-and-transitions', 'figure-with-controls', 'physics-with-sound', 'narration-with-captions', 'claims-film',
] as const;
export type FilmName = (typeof FILMS)[number];
export const LABEL: Record<FilmName, string> = {
  'strokes-and-paper': 'the strokes and paper film',
  'camera-and-transitions': 'the camera and transitions film',
  'figure-with-controls': 'the figure with controls film',
  'physics-with-sound': 'the physics with sound film',
  'narration-with-captions': 'the narration with captions and ducking film',
  'claims-film': "the claim's film built from the record",
};
export const FILMS_DIR = join(REPO, 'tests', 'fixtures', 'films');
export const EVIDENCE_77 = join(REPO, 'docs', 'evidence', '77');
export const CHECK_RUN = join(REPO, 'scripts', 'checkpoint-77-films.mjs');
export const TRIM_PLANT = 'trim_keeps_last_frame_length';
export const SEED = 77;
export const MEMORY_LIMIT = 300 * 1_000_000;

export interface Group { sections: string[]; kinds: string[]; fields: string[] }
export const GROUP: Record<FilmName, Group> = {
  'strokes-and-paper': {
    sections: ['Path `path@1`: ops', 'Paint (fill and stroke)', 'Look `look@1`: paper'],
    kinds: ['path@1'],
    fields: ['items/*/params/ops/*/trim', 'items/*/params/paint/stroke', 'look/asset'],
  },
  'camera-and-transitions': {
    sections: ['Camera `camera@1`', 'Shot', 'Transition'],
    kinds: ['camera@1'],
    fields: ['shots/*/move', 'transitions/*/kind'],
  },
  'figure-with-controls': {
    sections: ['Assembly', 'Control', 'Field lists: `card`'],
    kinds: ['camera@1'],
    fields: ['assemblies/*', 'controls/*/stages', 'card/title', 'drivers/*/vars'],
  },
  'physics-with-sound': {
    sections: ['World and backend `physics.world@1`', 'Occurrence list', 'Spawn'],
    kinds: ['physics.world@1'],
    fields: ['worlds/*/bodies', 'spawns/*/on/list', 'spawns/*/play/src'],
  },
  'narration-with-captions': {
    sections: ['Narration and captions', 'Ducking', 'Look `look@1`: captions'],
    kinds: ['text@1'],
    fields: ['script/narrator', 'script/lines/*/recording', 'script/captions/profile', 'ducking/*/key'],
  },
  'claims-film': {
    sections: ['Timeline from the record', 'Narration and captions'],
    kinds: ['text@1'],
    fields: ['record/subject', 'record/read', 'record/fit_to', 'script/lines/*/text'],
  },
};

export interface Manifest { film: string; sections: string[]; kinds: string[]; fields: string[]; modules: string[]; shot: number }
export interface Film {
  name: FilmName; label: string; dir: string; document: JsonObject; assets: Map<string, Buffer>; look: JsonObject; manifest: Manifest;
  size: [number, number]; rate: Rate; frame: number; span: number; frames: number; sampleRate: number;
}

function filesIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of readdirSync(dir).sort()) { const p = join(dir, e); if (statSync(p).isDirectory()) out.push(...filesIn(p)); else out.push(p); }
  return out;
}
const strings = (v: JsonValue | undefined, what: string): string[] => arr(v, what).map((x, i) => str(x, `${what}[${i}]`));
function readJson(path: string, label: string): JsonValue {
  try { return JSON.parse(readFileSync(path, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`${label}: ${relative(REPO, path)} is not JSON: ${(e as Error).message}`); }
}

export function film(name: FilmName): Film {
  const label = LABEL[name];
  const dir = join(FILMS_DIR, name);
  const path = join(dir, 'film.json');
  const manifestPath = join(dir, 'manifest.json');
  if (!existsSync(path)) blocked(`${label} isn't delivered: ${relative(REPO, path)} is missing (README: Deliverables: the six films)`);
  if (!existsSync(manifestPath)) blocked(`${label}'s manifest isn't delivered: ${relative(REPO, manifestPath)} is missing (README: Deliverables: the manifest)`);
  const document = obj(readJson(path, label), `${label}: film.json`);
  const assets = new Map<string, Buffer>();
  for (const p of filesIn(join(dir, 'assets'))) { const b = readFileSync(p); assets.set(sha256(b), b); }
  const named = isObject(document['assets']) ? document['assets'] : {};
  const missing = Object.entries(named)
    .filter(([, a]) => !(isObject(a) && typeof a['sha256'] === 'string' && assets.has(a['sha256'])))
    .map(([id]) => id);
  if (missing.length) blocked(`${label}'s assets aren't all delivered: ${relative(REPO, join(dir, 'assets'))}/ holds no file for ${missing.join(', ')}`);
  const lookRef = isObject(document['look']) ? document['look']['asset'] : undefined;
  expect(typeof lookRef === 'string' && /^[^@]+@\d+$/.test(lookRef), `${label}: look.asset names its look as "<id>@1", got ${show(lookRef ?? null)}`).toBe(true);
  const lookEntry = obj(named[(lookRef as string).replace(/@\d+$/, '')], `${label}: its look's asset entry`);
  const look = obj(JSON.parse(assets.get(str(lookEntry['sha256'], `${label}: the look's sha256`))!.toString('utf8')) as JsonValue, `${label}: its look`);
  const size = arr(document['size'], `${label}: size`).map((v, i) => int(v, `${label}: size[${i}]`)) as [number, number];
  expect(size.length === 2 && size.every((v) => v > 0 && v % 2 === 0), `${label}: size is [w, h], each even, got ${show(size)}`).toBe(true);
  const transport = obj(document['transport'], `${label}: transport`);
  const rate = arr(transport['frame_rate'], `${label}: transport.frame_rate`).map((v, i) => int(v, `${label}: transport.frame_rate[${i}]`)) as Rate;
  const frame = frameLength(rate);
  expect(frame !== null, `${label}: transport.frame_rate ${show(rate)} is a whole number of flicks a frame`).toBe(true);
  const span = flicksOf(transport['span'], `${label}: transport.span`);
  expect(span % Number(frame), `${label}: transport.span ${span} is a whole number of frames`).toBe(0);
  const sampleRate = transport['sample_rate'] === undefined ? 48_000 : int(transport['sample_rate'], `${label}: transport.sample_rate`);
  const m = obj(readJson(manifestPath, label), `${label}: manifest.json`);
  const manifest: Manifest = {
    film: str(m['film'], `${label}: manifest.film`),
    sections: strings(m['sections'], `${label}: manifest.sections`),
    kinds: strings(m['kinds'], `${label}: manifest.kinds`),
    fields: strings(m['fields'], `${label}: manifest.fields`),
    modules: strings(m['modules'], `${label}: manifest.modules`),
    shot: flicksOf(m['shot'], `${label}: manifest.shot`),
  };
  return { name, label, dir, document, assets, look, manifest, size, rate, frame: Number(frame), span, frames: span / Number(frame), sampleRate };
}

export function at(v: JsonValue, path: string): JsonValue[] {
  let level: JsonValue[] = [v];
  for (const part of path.split('/')) {
    const next: JsonValue[] = [];
    for (const x of level) {
      if (part === '*') { if (Array.isArray(x)) next.push(...x); else if (isObject(x)) next.push(...Object.values(x)); }
      else if (Array.isArray(x) && /^\d+$/.test(part) && x[Number(part)] !== undefined) next.push(x[Number(part)]!);
      else if (isObject(x) && x[part] !== undefined) next.push(x[part]!);
    }
    level = next;
  }
  return level;
}
export function kindsIn(v: JsonValue, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) kindsIn(x, out);
  else if (isObject(v)) {
    if (typeof v['kind'] === 'string') out.add(v['kind']);
    for (const x of Object.values(v)) kindsIn(x, out);
  }
  return out;
}

const HEADINGS = new Set(readFileSync(join(REPO, 'docs', 'canvas-primitives.md'), 'utf8').split('\n').filter((l) => l.startsWith('#### ')).map((l) => l.slice(5).trim()));
export function manifestFailures(f: Film): string[] {
  const m = f.manifest; const g = GROUP[f.name]; const L = `${f.label}'s manifest`; const out: string[] = [];
  if (m.film !== f.name) out.push(`${L}: film is ${show(m.film)}, not ${show(f.name)}`);
  for (const s of m.sections) if (!HEADINGS.has(s)) out.push(`${L}: section ${show(s)} is no heading of docs/canvas-primitives.md`);
  for (const s of g.sections) if (!m.sections.includes(s)) out.push(`${L}: names no section ${show(s)} of its group`);
  for (const k of g.kinds) if (!m.kinds.includes(k)) out.push(`${L}: names no kind ${k} of its group`);
  for (const p of g.fields) if (!m.fields.includes(p)) out.push(`${L}: names no field ${p} of its group`);
  if (m.kinds.length === 0 || m.fields.length === 0 || m.modules.length === 0) out.push(`${L}: kinds, fields and modules each name one or more`);
  const kinds = kindsIn(f.document);
  for (const k of m.kinds) if (!kinds.has(k)) out.push(`${L}: kind ${k} is in no part of the document`);
  for (const p of m.fields) if (at(f.document, p).length === 0) out.push(`${L}: field ${p} is in no part of the document`);
  const req = isObject(f.document['requires']) && isObject(f.document['requires']['modules']) ? f.document['requires']['modules'] : {};
  for (const mod of m.modules) if (req[mod] === undefined) out.push(`${L}: module ${mod} is not in the document's requires.modules`);
  if (!(m.shot >= 0 && m.shot < f.span)) out.push(`${L}: shot ${m.shot} is not inside the film's ${f.span} flicks`);
  return out;
}

const entries = (v: JsonValue | undefined): [string, JsonObject][] =>
  Object.entries(isObject(v) ? v : {}).filter((e): e is [string, JsonObject] => isObject(e[1]));
const assetHash = (d: JsonObject, ref: JsonValue | undefined): string | null => {
  const id = typeof ref === 'string' ? ref : isObject(ref) && typeof ref['asset'] === 'string' ? ref['asset'] : null;
  if (id === null) return null;
  if (/^[0-9a-f]{64}$/.test(id)) return id;
  const a = isObject(d['assets']) ? d['assets'][id] : undefined;
  return isObject(a) && typeof a['sha256'] === 'string' ? a['sha256'] : null;
};

const as239 = (f: Film): Film239 => f as unknown as Film239;
export const docFile = (dir: string, f: Film): string => docFile239(dir, as239(f));
export const budgetCall = (f: Film, doc: string, extra: JsonObject = {}): JsonObject => budgetCall239(as239(f), doc, extra);

export function groupFailures(f: Film): string[] {
  if (f.name === 'strokes-and-paper' || f.name === 'camera-and-transitions') return groupFailures239(as239(f));
  const d = f.document; const L = f.label; const out: string[] = [];
  if (d['profile'] !== 'film') out.push(`${L}: profile is ${show(d['profile'] ?? null)}, not "film"`);
  const budget = isObject(d['budget']) ? d['budget']['class'] : undefined;
  if (typeof budget !== 'string' || budget === 'export') out.push(`${L}: budget.class is ${show(budget ?? null)}, not a class with a frame limit`);
  if (!entries(d['strips']).some(([, s]) => { const h = assetHash(d, s['src']); return h !== null && f.assets.has(h); })) out.push(`${L}: no strip plays a delivered sound asset`);
  if (f.frames < 300) out.push(`${L}: ${f.frames} frames, under the 300 a frame-time p95 is taken over`);
  const script = isObject(d['script']) ? d['script'] : {};
  const lines = entries(script['lines']);
  if (f.name === 'figure-with-controls') {
    if (entries(d['assemblies']).length < 2) out.push(`${L}: ${entries(d['assemblies']).length} assemblies, not two or more`);
    const controls = entries(d['controls']);
    if (!controls.some(([, c]) => c['class'] === 'document')) out.push(`${L}: no control of class document`);
    if (!controls.some(([, c]) => entries(c['stages']).length >= 2 && entries(c['stages']).every(([, s]) => s['shot'] !== undefined))) out.push(`${L}: no control with two stages or more, each with its shot`);
    if (!isObject(d['card']) || typeof d['card']['title'] !== 'string') out.push(`${L}: no card with a title`);
    if (!entries(d['drivers']).some(([, r]) => JSON.stringify(r['vars'] ?? null).includes('controls/'))) out.push(`${L}: no driver reads a control`);
  }
  if (f.name === 'physics-with-sound') {
    const worlds = entries(d['worlds']).filter(([, w]) => w['kind'] === 'physics.world@1');
    if (!worlds.some(([, w]) => entries(w['bodies']).some(([, b]) => b['kind'] === 'dynamic'))) out.push(`${L}: no physics.world@1 world with a dynamic body`);
    const lists = new Set(worlds.map(([id]) => `${id}.occurrences`));
    if (!entries(d['spawns']).some(([, s]) => isObject(s['on']) && lists.has(String(s['on']['list'])) && isObject(s['play']) && f.assets.has(assetHash(d, s['play']['src']) ?? ''))) out.push(`${L}: no spawn plays a delivered sound on a world's occurrences`);
  }
  if (f.name === 'narration-with-captions') {
    if (!isObject(script['narrator']) || typeof script['narrator']['name'] !== 'string') out.push(`${L}: script.narrator has no name`);
    if (lines.length < 2 || !lines.every(([, l]) => typeof l['text'] === 'string' && l['t'] !== undefined && isObject(l['recording']) && f.assets.has(assetHash(d, l['recording']['asset']) ?? ''))) out.push(`${L}: script.lines holds ${lines.length} lines, not two or more each with t, text and a delivered recording`);
    if (!isObject(script['captions']) || typeof script['captions']['profile'] !== 'string') out.push(`${L}: script.captions names no profile`);
    if (!entries(d['ducking']).some(([, k]) => k['key'] === 'narration' && typeof k['target'] === 'string')) out.push(`${L}: no ducking keyed on narration with a target bus`);
    if (!isObject(d['strips']) || !isObject(d['strips']['music'])) out.push(`${L}: no strips.music for the ducking to duck`);
  }
  if (f.name === 'claims-film') {
    const r = isObject(d['record']) ? d['record'] : null;
    if (!r || typeof r['subject'] !== 'string' || !Array.isArray(r['read']) || r['read'].length === 0 || r['fit_to'] === undefined) out.push(`${L}: record holds no subject, read list and fit_to`);
    if (typeof d['title'] !== 'string' || d['title'].trim() === '') out.push(`${L}: no title`);
    if (lines.length === 0) out.push(`${L}: no narration script line`);
  }
  return out;
}

export function stock(evidence: string, f: Film, put: (e: string, b: Uint8Array) => string): void {
  for (const bytes of f.assets.values()) put(evidence, bytes);
}

export function evenTimes(f: Film, n = 20): number[] {
  return Array.from({ length: n }, (_, k) => Math.floor((k * f.span) / n));
}
export function offGridTimes(f: Film, n = 20, seed = SEED): number[] {
  const next = seeded(seed); const set = new Set<number>();
  while (set.size < n) { const t = below(next, f.span); if (t > 0 && t % f.frame !== 0) set.add(t); }
  return [...set].sort((a, b) => a - b);
}
export function cueEdges(f: Film): number[] {
  const d = f.document; const out: number[] = [];
  for (const [id, m] of entries(d['markers'])) if (m['kind'] === 'cue') {
    const t = flicksOf(m['t'], `${f.label}: markers.${id}.t`);
    out.push(t, t + (m['span'] === undefined ? 0 : flicksOf(m['span'], `${f.label}: markers.${id}.span`)));
  }
  for (const [id, s] of entries(d['shots'])) out.push(flicksOf(s['start'], `${f.label}: shots.${id}.start`), flicksOf(s['end'], `${f.label}: shots.${id}.end`));
  return out;
}
export const eitherSide = (ts: number[]): number[] => ts.flatMap((t) => [t - 1, t, t + 1]);
export function inSpan(f: Film, ts: number[]): number[] {
  return [...new Set(ts.filter((t) => t >= 0 && t < f.span))].sort((a, b) => a - b);
}
export const worldsOf = (f: Film): [string, number][] =>
  entries(f.document['worlds']).filter(([, w]) => w['kind'] === 'physics.world@1').map(([id, w]) => [id, typeof w['step_rate'] === 'number' ? w['step_rate'] : 120]);
export function occurrenceFlicks(reply: JsonObject, stepRate: number, what: string): number[] {
  expect(reply['ok'], `${what}: the world answers: ${show(reply)}`).toBe(true);
  return arr(reply['occurrences'], `${what}: occurrences`).map((r, i) => {
    const o = obj(r, `${what}: occurrences[${i}]`);
    return typeof o['t'] === 'number' ? int(o['t'], `${what}: occurrences[${i}].t`) : int(o['step'], `${what}: occurrences[${i}].step`) * (FLICKS / stepRate);
  });
}
export function trimSpans(f: Film): [number, number][] {
  const out: [number, number][] = [];
  const walk = (v: JsonValue): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObject(v)) {
      if (typeof v['target'] === 'string' && /\/trim\/(start|end|offset)$/.test(v['target']) && isObject(v['keys'])) {
        const ts = Object.values(v['keys']).filter(isObject).map((k) => flicksOf(k['t'], `${f.label}: a trim key's t`));
        if (ts.length) out.push([Math.min(...ts) - f.frame, Math.max(...ts) + f.frame]);
      }
      Object.values(v).forEach(walk);
    }
  };
  walk(f.document);
  return out;
}

export function faultLines(reply: JsonObject): string[] {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return issues.map((i) => {
    const frames = [...(typeof i['frame'] === 'number' ? [i['frame']] : []), ...(Array.isArray(i['frames']) ? i['frames'].filter((x) => typeof x === 'number') : [])];
    return `${String(i['check'] ?? i['code'])} frames=${JSON.stringify(frames)} t=${JSON.stringify(i['t'] ?? null)}: ${JSON.stringify(i).slice(0, 400)}`;
  });
}

export function deliveryFailures(f: Film, reply: JsonObject, out: string): string[] {
  const what = `${f.label}: the H.264 export with AAC`;
  if (reply['outcome'] !== 'exported') {
    const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
    return [`${what} isn't delivered (${String(reply['outcome'])}): ${issues.map((i) => `${String(i['check'] ?? i['code'])}: ${JSON.stringify(i).slice(0, 400)}`).join(' | ') || show(reply, 800)}`];
  }
  const fails: string[] = [];
  const r = receiptOf(reply, what); const raw = r.raw;
  if (r.frame_hashes.length !== f.frames) fails.push(`the receipt hashes ${r.frame_hashes.length} frames, not the film's ${f.frames}`);
  if (!Array.isArray(raw['nonfinite']) || raw['nonfinite'].length !== 0) fails.push(`frames.finite: the receipt's nonfinite is ${show(raw['nonfinite'] ?? null)}, not []`);
  const probe = raw['color_probe'];
  const tags = isObject(probe) ? probe['tags'] : undefined;
  if (!isObject(tags) || JSON.stringify(tags['nclx']) !== '[1,1,1]' || tags['range'] !== 'tv') fails.push(`export.color: the probe reads tags ${show(tags ?? null)}, not nclx [1, 1, 1] and range tv`);
  if (!isObject(probe) || typeof probe['max_error'] !== 'number' || !(probe['max_error'] <= 2)) fails.push(`export.color: the probe's max_error is ${show(isObject(probe) ? probe['max_error'] ?? null : null)}, not within ±2`);
  const fid = fidelityOf(raw, what);
  if (fid.frames !== f.frames) fails.push(`export.fidelity: the delivery holds ${fid.frames} frames, not ${f.frames}`);
  if (fid.samples !== samplesOf(f.frames, f.rate, f.sampleRate)) fails.push(`export.fidelity: ${show(fid.samples)} sample frames a channel, not ${samplesOf(f.frames, f.rate, f.sampleRate)}`);
  if (!meetsFloor(fid.psnrY, fid.ssim, fid.floor)) fails.push(`export.fidelity: PSNR-Y ${show(fid.psnrY)} dB, SSIM ${show(fid.ssim)}, under the ${fid.floor} dB floor`);
  if (raw['audio'] !== 'aac') fails.push(`the receipt's audio is ${show(raw['audio'] ?? null)}, not aac`);
  const movie = readMovie(readFileSync(out), `${what}: the MP4`);
  if (!/^avc[13]$/.test(trackOf(movie, 'vide', `${what}: the MP4`).entry)) fails.push(`the MP4's video track is not H.264`);
  if (trackOf(movie, 'soun', `${what}: the MP4`).entry !== 'mp4a') fails.push(`the MP4's sound track is not AAC`);
  return fails;
}

export function reachTwin(f: Film, into: string): string {
  const dir = join(into, f.name);
  mkdirSync(join(dir, 'assets'), { recursive: true });
  copyFileSync(join(f.dir, 'film.json'), join(dir, 'film.json'));
  for (const p of filesIn(join(f.dir, 'assets'))) { const to = join(dir, 'assets', relative(join(f.dir, 'assets'), p)); mkdirSync(resolve(to, '..'), { recursive: true }); copyFileSync(p, to); }
  const m = JSON.parse(readFileSync(join(f.dir, 'manifest.json'), 'utf8')) as JsonObject;
  m['kinds'] = [...strings(m['kinds'], 'manifest.kinds'), UNREACHED];
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m, null, 2));
  return into;
}
export const UNREACHED = 'particles@1';

export interface Reach { film: string; result: string; unreached: string[] }
export function checkRun(films: string, out: string, what: string): Reach[] {
  const args = ['--films', films, '--out', out];
  if (!existsSync(CHECK_RUN)) blocked(`the check run isn't delivered: ${relative(REPO, CHECK_RUN)} is missing (README: Deliverables: the check run)`);
  const r = spawnSync(process.execPath, [CHECK_RUN, ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: node ${relative(REPO, CHECK_RUN)} ${args.join(' ')} exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const last = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  let parsed: JsonValue;
  try { parsed = JSON.parse(last) as JsonValue; } catch { return expect.fail(`${what}: the check run's last line is not JSON: ${last.slice(0, 800)}`); }
  return arr(obj(parsed, `${what}: the check run's line`)['films'], `${what}: films`).map((v, i) => {
    const o = obj(v, `${what}: films[${i}]`);
    return { film: str(o['film'], `${what}: films[${i}].film`), result: str(o['result'], `${what}: films[${i}].result`), unreached: strings(o['unreached'], `${what}: films[${i}].unreached`) };
  });
}

export type Build = 'deep-show full' | 'deep-gpu' | 'deep-gpu test-meter';
const BUILD_ARGS: Record<Build, string[]> = {
  'deep-show full': ['--bin', 'deep-show', '--no-default-features', '--features', 'full'],
  'deep-gpu': ['--bin', 'deep-gpu'],
  'deep-gpu test-meter': ['--bin', 'deep-gpu', '--features', 'test-meter'],
};
function buildIn(root: string, target: string, b: Build, into: string): { bin?: string; error?: string } {
  const args = ['build', '--locked', ...BUILD_ARGS[b]];
  const env = { ...process.env, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const r = spawnSync('cargo', args, { cwd: root, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { error: `cargo could not run (${r.error.message})` };
  if (r.status !== 0) return { error: `cargo ${args.join(' ')} in ${relative(REPO, root) || '.'} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Finished|Blocking/.test(l)).join('\n').slice(-4000)}` };
  const name = BUILD_ARGS[b][1]!;
  const bin = join(into, `${name}-${b.replace(/[ ,]/g, '+')}-${relative(REPO, root) ? 'base' : 'change'}`);
  copyFileSync(join(target, 'debug', name), bin);
  return { bin };
}
const targetOf = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function mergeBase(): string {
  for (const ref of ['origin/main', 'main']) {
    try { return execFileSync('git', ['-C', REPO, 'merge-base', 'HEAD', ref], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { continue; }
  }
  return blocked('no merge base with origin/main or main to compare the budgets with');
}
function baseTree(sha: string): string {
  const root = join(REPO, 'target', 'base-77', sha.slice(0, 12));
  const src = join(root, 'src');
  if (existsSync(join(src, 'Cargo.toml'))) return src;
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const tar = execFileSync('git', ['-C', REPO, 'archive', '--format=tar', sha], { maxBuffer: 4 * 1024 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', src], { input: tar, maxBuffer: 64 * 1024 * 1024 });
  return src;
}

export function useBuilds(): { bin: (b: Build) => string; base: (b: Build) => string } {
  let dir = '';
  const made = new Map<string, { bin?: string; error?: string }>();
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  const get = (key: string, make: () => { bin?: string; error?: string }): string => {
    let e = made.get(key);
    if (!e) { if (!dir) dir = mkdtempSync(join(tmpdir(), 'deep-77-bins-')); e = make(); made.set(key, e); }
    if (e.error) blocked(`${key} doesn't build here, so nothing it checks has run: ${e.error}`);
    return e.bin!;
  };
  return {
    bin: (b) => get(b, () => buildIn(REPO, targetOf(), b, dir)),
    base: (b) => get(`${b} at the merge base`, () => {
      const sha = mergeBase();
      return buildIn(baseTree(sha), join(REPO, 'target', 'base-77', sha.slice(0, 12), 'target'), b, dir);
    }),
  };
}

export interface Timed { replies: JsonObject[]; peakBytes: number }
export async function runGpuMeasured(bin: string, calls: JsonObject[], what: string): Promise<Timed> {
  if (process.platform !== 'darwin') blocked(`peak memory is read through macOS's /usr/bin/time -l, and this is ${process.platform}`);
  const out = mkdtempSync(join(tmpdir(), 'deep-77-gpu-'));
  try {
    const s = spawnSync('/usr/bin/time', ['-l', bin, 'run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
    expect(s.status, `deep-gpu run (${what}) exits 0; stderr: ${(s.stderr ?? '').slice(-3000)}`).toBe(0);
    const { parsePeakRss } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { parsePeakRss(o: string, p: string): number };
    const answer = obj(JSON.parse((s.stdout ?? '').trim().split('\n').pop() ?? 'null') as JsonValue, `deep-gpu run (${what}): the answer`);
    expect(answer['ok'], `deep-gpu run (${what}) accepted the scenario: ${show(answer, 2000)}`).toBe(true);
    return { replies: arr(answer['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`)), peakBytes: parsePeakRss(s.stderr ?? '', 'darwin') };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export const TASTE = join(REPO, 'tests', 'acceptance', '77', 'TASTE.json');
export const SHOT = (f: FilmName): string => `${f}.png`;
export const RECORDING = (f: FilmName): string => `${f}.mp4`;
