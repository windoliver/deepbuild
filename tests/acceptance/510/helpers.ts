import { cpSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { isObject, tone, wav16 } from '../501/helpers.ts';
import { masterFilm } from '../502/helpers.ts';
import {
  ALIGNER, CC0, DOC, FIXTURE_LINE, FLICKS, SPEECH, asks, coded, deepJob, done, events, fieldOf, film, filmRun, floatWav, lastPos, lit, num, obj, openWorld,
  outputOf, presentedRun, putEvidence, readJson, receiptOf, runShow, scenario, show, take, timeCall, withPlugin, yes,
  type Ask, type JsonObject, type JsonValue, type Line, type Outcome, type Ran, type World,
} from '../509/helpers.ts';

export { isObject, present } from '../501/helpers.ts';
export {
  CC0, CLAIM, DOC, FIXTURE_LINE, FLICKS, FULL, KOKORO, TIMEOUT, arr, blockedUnless, coded, dataOf, errors, fieldOf, film, filmRun, heardBack, install, judgeAgain, kinds,
  mismatchesOf, putEvidence, runJob, runShow, scenario, show, shown, timeCall, toolsOf, useShow, useTemp, verdictCall,
  type JsonObject, type JsonValue, type Judged, type Line, type World,
} from '../509/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

export const AC = { 1: '#510.efc1ea86', 2: '#510.504a66c1', 3: '#510.6b0e82fb', 4: '#510.a381a861' } as const;

export const LOUDNESS = 'profile.loudness@1';
export const CAPTION = 'profile.caption@1';
export const ALPHA = 'sess-alpha';
const PEOPLE: JsonObject = {
  sessions: { [ALPHA]: { thread: 'thread-alpha', name: 'Claude Code: profiles', process: { pid: 4100, start: 1_000 } } },
  processes: [
    { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
    { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
  ],
};

export interface Pack { id: string; dir: string; at: string }
export function packOf(root: string, owner: string, name: string, entries: JsonObject): Pack {
  const dir = join(root, `${name}-1.0.0`);
  mkdirSync(dir, { recursive: true });
  const pack = {
    name, version: '1.0.0', license: 'MIT', description: `A test pack of the #510 acceptance suite, ${owner}/${name}, that fills profile rows.`,
    requires: { core: '>=0.0.0', modules: { media: '>=0.0.0' } }, entries,
  };
  writeFileSync(join(dir, 'pack.json'), `${JSON.stringify(pack, null, 2)}\n`);
  return { id: `${owner}/${name}`, dir, at: `${owner}/${name}@1.0.0` };
}
export function packsRun(bin: string, evidence: string, o: { packs?: Pack[]; claims?: JsonObject }, calls: JsonObject[], what: string): JsonObject[] {
  const extra: JsonObject = { ...PEOPLE, ...(o.packs ? { packs: o.packs.map((p) => ({ id: p.id, dir: p.dir })) } : {}), ...(o.claims ? { claims: o.claims } : {}) };
  return runShow(bin, scenario(evidence, calls, extra), what);
}

export const sourceOf = (value: string): JsonObject =>
  ({ value, page: `The test network's delivery sheet, section 4, in the line that gives ${value}`, read: '2026-11-02' });
export const broadcastUs = (pack: string): JsonObject => ({
  name: `${pack}.broadcast_us`, targets: { integrated: { target: -24, tolerance: 2 }, true_peak: { max: -2 } },
  sources: [sourceOf('integrated'), sourceOf('true_peak')],
});

const objects = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
export function registryOf(reply: JsonObject, name: string): JsonObject {
  const listed = objects(reply['registries']).filter((r) => r['kind'] === 'registry');
  const found = listed.find((r) => r['name'] === name);
  expect(found, `deep://registries lists the registry ${name}; it lists ${listed.map((r) => String(r['name'])).join(', ')}`).toBeDefined();
  return found!;
}
export function rowOf(registry: JsonObject, name: string): JsonObject {
  const entries = objects(registry['entries']);
  const found = entries.find((e) => e['name'] === name);
  expect(found, `${String(registry['name'])} holds the row ${name}; it holds ${entries.map((e) => String(e['name'])).join(', ') || 'none'}`).toBeDefined();
  return found!;
}
const RULES_BESIDE = ['above', 'up_to'];
export function unsourced(row: JsonValue | undefined, rules = RULES_BESIDE): string[] {
  const value = isObject(row) ? row : {};
  const targets = isObject(value['targets']) ? value['targets'] : {};
  const named = Object.entries(targets).flatMap(([target, v]) => [target, ...Object.keys(isObject(v) ? v : {}).filter((k) => rules.includes(k)).map((k) => `${target}.${k}`)]);
  const dated = objects(value['sources'])
    .filter((s) => typeof s['page'] === 'string' && s['page'].trim() !== '' && typeof s['read'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s['read']))
    .map((s) => s['value']);
  return named.filter((v) => !dated.includes(v));
}

export interface PackState { state: string; issues: JsonObject[] }
export function packState(reply: JsonObject, pack: Pack): PackState {
  const rows = objects(reply['packs']).filter((r) => r['pack'] === pack.id);
  expect(rows.length, `the packs reply has one row for ${pack.at}: ${show(reply['packs'] ?? null)}`).toBe(1);
  return { state: String(rows[0]!['state'] ?? rows[0]!['outcome']), issues: objects(rows[0]!['issues']) };
}
const rulesOf = (issue: JsonObject): JsonValue[] => [fieldOf(issue, 'rules'), fieldOf(issue, 'rule')].flatMap((v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]));
export interface Refusal { registry: string; row: string; names: string[]; rule?: string; spared?: string }
export function refusalFailures(state: PackState, pack: Pack, want: Refusal): string[] {
  const failures: string[] = [];
  if (state.state !== 'refused') failures.push(`${pack.at} was ${state.state} at its pack check, not refused`);
  const errors = state.issues.filter((i) => i['severity'] === 'error' || i['severity'] === undefined);
  const text = (i: JsonObject): string => JSON.stringify(i);
  const named = errors.filter((i) => [want.registry, want.row, ...want.names].every((n) => text(i).includes(n)) && (want.rule === undefined || rulesOf(i).includes(want.rule)));
  if (!named.length) failures.push(`${pack.at}: no error issue names ${[want.registry, want.row, ...want.names].join(', ')}${want.rule ? ` and the rule ${want.rule}` : ''}: ${show(state.issues)}`);
  if (want.spared && named.some((i) => text(i).includes(want.spared!))) failures.push(`${pack.at}: the refusal also names ${want.spared}, a target the row gives its source for: ${show(named)}`);
  return failures;
}

export function requirementOf(verdict: JsonObject, id: string): JsonObject {
  const found = objects(verdict['requirements']).find((r) => r['id'] === id);
  expect(found, `the verdict lists the requirement ${id}: ${show(verdict, 2000)}`).toBeDefined();
  return found!;
}
export const approvals = (verdict: JsonObject): JsonObject[] => objects(verdict['asks']).filter((a) => a['kind'] === 'approval');

const TONE_SECONDS = 10;
const TONE_FRAMES = TONE_SECONDS * 48_000;
export const TONE_LUFS = -20;
export function toneAsset(evidence: string): string {
  const x = tone(1000, TONE_FRAMES, 10 ** (TONE_LUFS / 20));
  return putEvidence(evidence, floatWav([x, Float32Array.from(x)], 48_000));
}
export const mixedTo = (asset: string, lufs: number, pack: Pack): JsonObject => ({ ...masterFilm(asset, TONE_FRAMES, undefined, lufs - TONE_LUFS), packs: [pack.at] });
export function mixLoudness(bin: string, evidence: string, document: JsonObject, what: string): number {
  const { packs: _packs, ...unpinned } = document;
  const [mixed] = runShow(bin, scenario(evidence, [{ call: 'media_mix', doc: unpinned, segments: [{ from: 0, to: TONE_SECONDS * FLICKS, write: true }] }]), `${what}: media_mix`);
  const segment = objects(obj(mixed!['mix'], `${what}: media_mix answers its mix (${show(mixed, 600)})`)['segments'])[0];
  const wav = segment?.['wav'];
  expect(typeof wav, `${what}: media_mix writes the segment asked with write: true: ${show(segment ?? null, 600)}`).toBe('string');
  const [baked] = runShow(bin, { evidence, calls: [{ call: 'media_bake', bake: { asset: wav as string, kind: 'loudness', tp_oversample: 8 } }] }, `${what}: the loudness bake`);
  return num(obj(baked!['bake'], `${what}: the loudness bake (${show(baked, 600)})`)['integrated'], `${what}: bake.integrated`);
}

export interface Compared { match: JsonValue | undefined; expected: JsonValue | undefined; heard: JsonValue | undefined; missing: JsonValue | undefined; extra: JsonValue | undefined }
export function compared(bin: string, evidence: string, pairs: { expected: string; heard: string; tags?: string[] }[], what: string): Compared[] {
  const replies = runShow(bin, scenario(evidence, pairs.map((p) => ({ call: 'media_heard', expected: p.expected, heard: p.heard, ...(p.tags ? { tags: p.tags } : {}) }))), what);
  return replies.map((r) => ({ match: r['match'], expected: r['expected'], heard: r['heard'], missing: r['missing'], extra: r['extra'] }));
}

export const NETWORKED = 'elevenlabs@1.0.0';
export const TAG_ENGINE = 'tag-voice@1.0.0';
export const PRICE = 0.08;
const KEY = 'no-key-a-test-stand-in';
const MS = FLICKS / 1000;
const HALF = FLICKS / 24_000;
export const T = FLICKS / 2;
const TEXTS = FIXTURE_LINE.split(' ');
export type Span = [number, number];

export interface Spoken { wav: Uint8Array; pcm: Uint8Array; words: Span[] }
export function fixtureLine(): Spoken {
  const t = take(FIXTURE_LINE, { lead: 4_800 });
  const x = new Float32Array(Math.floor(t.samples.length / 2));
  for (let i = 0; i < x.length; i++) x[i] = (t.samples[2 * i]! + t.samples[2 * i + 1]!) / 2;
  const wav = wav16([x], 24_000);
  return { wav, pcm: wav.subarray(44), words: t.words.map((w): Span => [Math.floor(w.start / 2) * HALF, Math.ceil(w.end / 2) * HALF]) };
}

export interface Marks { characters: string[]; starts: number[]; ends: number[] }
export function marksOf(words: Span[], ms: number[]): Marks {
  const marks: Marks = { characters: [], starts: [], ends: [] };
  const push = (c: string, a: number, b: number): void => { marks.characters.push(c); marks.starts.push(a / FLICKS); marks.ends.push(b / FLICKS); };
  let before = 0;
  TEXTS.forEach((text, k) => {
    const [a, b] = [words[k]![0] + ms[k]! * MS, words[k]![1] + ms[k]! * MS];
    if (k > 0) push(' ', before, a);
    const chars = [...text];
    chars.forEach((c, j) => push(c, a + Math.floor(((b - a) * j) / chars.length), a + Math.floor(((b - a) * (j + 1)) / chars.length)));
    before = b;
  });
  return marks;
}
export const NAMED: [number, string][] = [[1, 'quick'], [2, 'brown'], [3, 'fox'], [4, 'jumps'], [5, 'over'], [7, 'lazy'], [8, 'dog']];
export const startsBy = (words: Span[], ms: number[] = []): Record<string, number> =>
  Object.fromEntries([['@l1', T + words[0]![0] + (ms[0] ?? 0) * MS], ...NAMED.map(([k, w]): [string, number] => [w, T + words[k]![0] + (ms[k] ?? 0) * MS])]);

export interface Call { method: string; path: string; voice: string; text: string; refused: string | null; note: string | null }
export interface Service { url: string; calls: Call[]; answers: Map<string, Marks>; onCall: (() => Promise<void>) | undefined }
const servers: Server[] = [];
afterAll(async () => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
});
const bodyOf = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', () => resolve(''));
});
export async function standIn(pcm: Uint8Array): Promise<Service> {
  const service: Service = { url: '', calls: [], answers: new Map(), onCall: undefined };
  const server = createServer((req, res) => {
    void (async () => {
      const text = await bodyOf(req);
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const voice = /^\/v1\/text-to-speech\/([^/]+)\/with-timestamps$/.exec(url.pathname)?.[1] ?? '';
      let parsed: JsonValue = null;
      try { parsed = JSON.parse(text) as JsonValue; } catch { parsed = null; }
      const body = isObject(parsed) ? parsed : {};
      const said = typeof body['text'] === 'string' ? body['text'] : '';
      const marks = service.answers.get(voice);
      const beside = Object.keys(body).filter((k) => !['text', 'model_id', 'voice_settings'].includes(k));
      const faults: [boolean, string][] = [
        [req.method !== 'POST', `the method ${req.method}, not POST`],
        [!voice, `the path ${url.pathname}, not /v1/text-to-speech/<voice>/with-timestamps`],
        [url.search !== '?output_format=pcm_24000', `the query ${url.search}, not ?output_format=pcm_24000`],
        [req.headers['xi-api-key'] !== KEY, 'no header xi-api-key holding the key the host was given'],
        [body['model_id'] !== 'eleven_v4', `the body's model_id ${JSON.stringify(body['model_id'] ?? null)}, not eleven_v4`],
        [beside.length > 0, `the body's fields ${beside.join(', ')} beside text and model_id`],
        [body['voice_settings'] !== undefined, 'voice_settings in a call at rate 1'],
        [!marks, `the voice ${voice}, which this stand-in has no answer for`],
        [!said.endsWith(FIXTURE_LINE), `the text ${JSON.stringify(said)}, which doesn't end with the fixture line`],
      ];
      const refused = faults.find(([fault]) => fault)?.[1] ?? null;
      const call: Call = { method: String(req.method), path: `${url.pathname}${url.search}`, voice, text: said, refused, note: null };
      service.calls.push(call);
      try { await service.onCall?.(); } catch (e) { call.note = e instanceof Error ? e.message : String(e); }
      const lead = [...said.slice(0, said.length - FIXTURE_LINE.length)];
      const answer = refused || !marks ? { detail: { status: 'refused_by_the_stand_in', message: refused } } : {
        audio_base64: Buffer.from(pcm).toString('base64'),
        alignment: {
          characters: [...lead, ...marks.characters],
          character_start_times_seconds: [...lead.map(() => 0), ...marks.starts],
          character_end_times_seconds: [...lead.map(() => 0), ...marks.ends],
        },
      };
      const bytes = Buffer.from(JSON.stringify(answer), 'utf8');
      res.writeHead(refused ? 422 : 200, { 'content-type': 'application/json', 'content-length': String(bytes.length) });
      res.end(bytes);
    })();
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  service.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return service;
}

export interface PaidRun {
  voice: string; held: Outcome; again: Outcome; asked: Ask[]; early: Call[]; before: Line[]; said: Ran[]; after: Outcome; calls: Call[]; atCall: Line[]; record: Line[];
}
export interface Engines { w: World; service: Service; line: Spoken; paid: (voice: string, direction?: Line) => Promise<PaidRun> }
export const speechArgs = (tool: string, voice: string, direction?: Line): Line =>
  ({ op: 'run', kind: 'speech', tool, params: JSON.stringify({ say: FIXTURE_LINE, voice, rate: 1, ...(direction ? { direction } : {}) }) });
async function paidRun(w: World, service: Service, voice: string, direction?: Line): Promise<PaidRun> {
  const args = speechArgs(NETWORKED, voice, direction);
  const pos = await lastPos(w);
  const seen = service.calls.length;
  let atCall: Line[] = [];
  service.onCall = async () => { atCall = await events(w, pos); };
  const held = await deepJob(w, args);
  const again = await deepJob(w, args);
  const asked = (await asks(w, pos)).filter((a) => a.text.includes(NETWORKED));
  const early = service.calls.slice(seen);
  const before = await events(w, pos);
  const said: Ran[] = [];
  let after = held;
  for (let i = 0; i < 4 && !done(after) && typeof after.value['ask'] === 'string'; i++) {
    const waiting = (await asks(w, pos)).find((a) => a.handle === after.value['ask']);
    if (!waiting) break;
    said.push(await yes(w, waiting));
    after = await deepJob(w, args);
  }
  service.onCall = undefined;
  return { voice, held, again, asked, early, before, said, after, calls: service.calls.slice(seen), atCall, record: await events(w, pos) };
}
export async function enginesWorld(voices: Record<string, number[]>): Promise<Engines> {
  const line = fixtureLine();
  const service = await standIn(line.pcm);
  for (const [voice, ms] of Object.entries(voices)) service.answers.set(voice, marksOf(line.words, ms));
  const w = await openWorld([]);
  process.env['ELEVENLABS_API_URL'] = service.url;
  process.env['ELEVENLABS_API_KEY'] = KEY;
  try {
    await withPlugin(w, SPEECH);
  } finally {
    delete process.env['ELEVENLABS_API_URL'];
    delete process.env['ELEVENLABS_API_KEY'];
  }
  const first = Object.keys(voices)[0]!;
  const runs = new Map<string, Promise<PaidRun>>();
  const paid = (voice: string, direction?: Line): Promise<PaidRun> => {
    const made = runs.get(voice) ?? (voice === first ? paidRun(w, service, voice, direction) : paid(first).then(() => paidRun(w, service, voice, direction)));
    runs.set(voice, made);
    return made;
  };
  return { w, service, line, paid };
}
export const callsShown = (calls: Call[]): string => JSON.stringify(calls).slice(0, 1500);

function unfixture(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (lstatSync(path).isDirectory()) unfixture(path);
    else if (name.endsWith('.fixture')) renameSync(path, join(dir, name.slice(0, -'.fixture'.length)));
  }
}
export async function tagEngine(dir: string, wav: Uint8Array): Promise<string> {
  const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
  cpSync(join(HERE, 'fixtures', 'voice'), dir, { recursive: true });
  unfixture(dir);
  writeFileSync(join(dir, 'tool', 'line.wav'), wav);
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Line;
  manifest['digest'] = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export interface Spoke { voice: string; direction: Line | undefined; audio: string; record: string; json: Line }
export function spokeOf(w: World, o: Outcome, tool: string, voice: string, direction: Line | undefined, what: string): Spoke {
  const [audio, record] = [outputOf(o, 'audio'), outputOf(o, 'record')];
  expect(done(o) && typeof audio === 'string' && typeof record === 'string', `${what}: deep_job runs speech on ${tool} to done, its audio and its record by hash: ${o.text.slice(0, 1500)}`).toBe(true);
  return { voice, direction, audio: audio!, record: record!, json: readJson(w.evidence, record!, `${what}: the record`) };
}
const NARRATOR: JsonObject = { name: 'The engine under test', license: CC0, synthetic: true };
export function spokenFilm(s: Spoke, attached: string[], direction: Line | undefined = s.direction): JsonObject {
  const l1: JsonObject = { t: lit(T / FLICKS), text: FIXTURE_LINE, voice: s.voice, speech: { asset: 'voice_l1' }, ...(direction ? { direction: direction as JsonObject } : {}) };
  return film({ span: 6, narrator: NARRATOR, lines: { l1 }, assets: { voice_l1: { sha256: s.audio, license: CC0, attached: [s.record, ...attached] } } });
}
export function evenly(samples: number, rate: number): Span[] {
  const each = Math.floor(samples / TEXTS.length);
  const flick = FLICKS / rate;
  return TEXTS.map((_, k): Span => [k * each * flick, ((k + 1) * each - Math.floor(each / 10)) * flick]);
}
export function wordsOf(bin: string, evidence: string, s: Spoke, words: Span[], what: string): string {
  const replies = filmRun(bin, evidence, spokenFilm(s, []), [timeCall('@l1')], `${what}, with no words record`);
  const unbaked = coded(replies, 'narration.words_unbaked').find((p) => fieldOf(p, 'line') === 'l1');
  const pcm = unbaked ? fieldOf(unbaked, 'pcm_sha256') : undefined;
  expect(typeof pcm, `${what}: with its speech record and no words record the line is BLOCKED, naming bake.words and its PCM's hash: ${show(replies, 2000)}`).toBe('string');
  const record = {
    kind: 'bake.words', analyzer: ALIGNER, weights: [], pcm_sha256: pcm as string, frame: FLICKS / 100,
    words: words.map(([start, end], k) => ({ text: TEXTS[k]!.toLowerCase().replace(/[^\p{L}\p{N}_'-]/gu, ''), start, end, phonemes: [] })),
  };
  return putEvidence(evidence, new TextEncoder().encode(JSON.stringify(record)));
}

export interface Timed { starts: Record<string, JsonValue | undefined>; words: JsonObject[] }
export function timedBy(bin: string, evidence: string, document: JsonObject, out: string, what: string): Timed {
  const anchors = ['@l1', ...NAMED.map(([, w]) => `@l1.word:${w}#1`)];
  const exportCall: JsonObject = { call: 'export', doc: DOC.a, out, video: { codec: 'h264' }, audio: { codec: 'aac' }, captions: { mode: 'open', files: ['srt'] } };
  const replies = presentedRun(bin, evidence, document, [...anchors.map(timeCall), exportCall], what);
  const starts = Object.fromEntries(['@l1', ...NAMED.map(([, w]) => w)].map((name, i): [string, JsonValue | undefined] => [name, replies[i]!['outcome'] === 'resolved' ? replies[i]!['t'] : undefined]));
  const receipt = receiptOf(replies[anchors.length]!, `${what}: the export`).raw;
  expect(Array.isArray(receipt['words']), `${what}: the export's receipt lists each line whose record holds marks in words: [{line, source}]; its keys are ${Object.keys(receipt).join(', ')}`).toBe(true);
  return { starts, words: objects(receipt['words']) };
}
