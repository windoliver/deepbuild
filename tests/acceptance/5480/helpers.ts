import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { asTheApp, picture, type Hub as AppHub, type Image, type JsonObject } from '../3517/helpers.ts';
import { childEnv, control, run } from '../325/helpers.ts';
import { REPO, answerTo, failsNaming, message, none, sha256, show, stored, type Json } from '../1446/jobs/helpers.ts';
import { FALLBACK_SHA, ITEM, buildPiece, framesOf, openLive, replay, runFile, type Live, type Template } from '../1447/hub/helpers.ts';

export { failsNaming, message, none, show, framesOf, replay, runFile, type Json };

export const TIMEOUT = 3_600_000;
export const AC = { 1: 'AC1 #5480.1fe10cc1', 2: 'AC2 #5480.43b4f139' } as const;

export const DOC = '01JB5480D00000000000000001';
export const PANEL = 'main';
export const SLOT = 'picture';
export const ASK_STEP = 30;
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const LICENSE = 'CC0-1.0';
const BOAT: Template = { template: 'A paper boat on wave {n} at dusk.', slots: { n: { min: 0, max: 1_000_000 } }, per_minute: 60 };

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
export async function until<T>(read: () => Promise<T | undefined>, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const got = await read();
    if (got !== undefined || Date.now() > end) return got;
    await sleep(250);
  }
}

function keep(l: Live, bytes: Buffer): void {
  const sha = sha256(bytes);
  mkdirSync(join(l.w.base.root, 'evidence', sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(l.w.base.root, 'evidence', sha.slice(0, 2), sha.slice(2)), bytes);
}

function liveDocument(l: Live): Json {
  const piece = buildPiece({ templates: { boat: BOAT }, images: [SLOT], asks: [{ step: ASK_STEP, template: 'boat', values: [5480], shows: SLOT }] });
  for (const b64 of Object.values(piece.assets as Record<string, string>)) keep(l, Buffer.from(b64, 'base64'));
  const painter = piece.items[ITEM] as Json;
  return {
    format: 1, id: DOC, profile: 'figure', title: 'Paper boat', description: 'A piece whose logic asks a model for a picture of a paper boat while it plays: the #5480 acceptance fixture.',
    size: [256, 256], seed: 5480, transport: { span: '120s', frame_rate: [60, 1] }, requires: { modules: { logic: '^1' } },
    sources: piece.sources,
    items: {
      [SLOT]: { id: SLOT, kind: 'image@1', name: 'Boat', order: 'a0', params: { asset: FALLBACK_SHA, box: [0, 0, 256, 256], fit: 'contain', alt: 'A paper boat on a wave' } },
      [ITEM]: { id: ITEM, kind: 'logic@1', name: 'Painter', order: 'a1', params: { ...painter.params, images: piece.images } },
    },
    assets: { painter: { sha256: painter.params.program, license: LICENSE }, boat: { sha256: FALLBACK_SHA, license: LICENSE } },
  };
}

export interface App { l: Live; hub: AppHub; played: JsonObject; release(): void }

const lastJson = (text: string): Json | undefined => {
  const line = text.trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
  try { return line === undefined ? undefined : JSON.parse(line) as Json; } catch { return undefined; }
};
const onCanvas = (hub: AppHub, call: JsonObject): Promise<JsonObject> => asTheApp(hub, 'canvas.user', { call });

export async function presentation(a: { hub: AppHub }): Promise<JsonObject | undefined> {
  const drawn = (await asTheApp(a.hub, 'canvas.drawn', {})).presented;
  return (Array.isArray(drawn) ? drawn : []).filter((p): p is JsonObject => typeof p === 'object' && p !== null && !Array.isArray(p) && String(p.doc).toLowerCase() === DOC.toLowerCase()).at(-1);
}

export async function playInApp(plant?: string): Promise<App> {
  const l = await openLive(plant);
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => { release = resolve; });
  l.fixture.respond = (body) => ({ ...answerTo(body), wait: released });
  const hub: AppHub = { pid: l.w.hub.pid, home: l.w.hub.home, socket: l.w.hub.socket, evidence: join(l.w.base.root, 'evidence'), output: l.w.said };
  const file = join(l.w.base.tmp, 'paper-boat.json');
  writeFileSync(file, JSON.stringify(liveDocument(l)));
  const shown = await run(process.execPath, [CLI, 'show', '--doc', DOC, '--document', file, '--json'], { env: childEnv(l.w.base.home), timeoutMs: 900_000 });
  const reply = lastJson(shown.stdout);
  if (reply?.outcome !== 'presented') {
    const refused = (Array.isArray(reply?.issues) ? reply.issues as Json[] : []).filter((i) => i.severity === 'error').map((i) => `${String(i.code)} at ${String(i.path)}: ${String(i.what)} ${show(i.actual?.refusals ?? '', 300)}`);
    throw Error(`BLOCKED: deep show didn't present the live piece (exit ${String(shown.code)}, outcome ${String(reply?.outcome)}): ${refused.join('; ') || `${shown.stdout.slice(0, 900)} ${shown.stderr.slice(-900)}`}`);
  }
  const rect = (await presentation({ hub }))?.rect;
  if (!Array.isArray(rect) || rect.length !== 4) throw Error(`BLOCKED: canvas.drawn presents no revision of ${DOC} with a rect on a panel`);
  const [x, y, w, h] = rect.map(Number) as [number, number, number, number];
  const pos = [x + w / 2, y + h / 2];
  const down = await onCanvas(hub, { call: 'input', panel: PANEL, event: { type: 'down', pos } });
  await onCanvas(hub, { call: 'input', panel: PANEL, event: { type: 'up', pos } });
  if (typeof down.serial !== 'number') throw Error(`BLOCKED: your click on panel ${PANEL} at ${show(pos)} was given no serial: ${show(down)}`);
  const played = await onCanvas(hub, { call: 'play', panel: PANEL, serial: down.serial });
  if (played.playing !== true) throw Error(`BLOCKED: your press of Play on panel ${PANEL} didn't start the live piece: ${show(played)}`);
  return { l, hub, played, release };
}

export async function liveRun(a: App): Promise<Json> {
  try { return await control(a.l.w.hub, 'live.run', { panel: PANEL }, 120_000); } catch (e) { return { status: 'unanswered', error: message(e) }; }
}
export const firstAsk = (r: Json): Json | undefined => (Array.isArray(r.asks) ? r.asks[0] as Json : undefined);
export const settledReady = (a: App): Promise<Json | undefined> => until(async () => {
  const r = await liveRun(a);
  const ask = firstAsk(r);
  return r.status === 'done' && ask?.state === 'ready' && typeof ask.step === 'number' ? r : undefined;
}, 60_000);

type Rgb = [number, number, number];
function twoColours(image: Image): Rgb[] {
  const counts = new Map<number, number>();
  for (let p = 0; p < image.width * image.height; p++) {
    if (image.rgba[p * 4 + 3]! < 200) continue;
    const key = (image.rgba[p * 4]! << 16) | (image.rgba[p * 4 + 1]! << 8) | image.rgba[p * 4 + 2]!;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => [(k >> 16) & 255, (k >> 8) & 255, k & 255]);
}
const apart = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const NEAR = 48;
export const isDrawing = (drawn: Rgb[], of: Rgb[]): boolean => drawn.length === 2 && drawn.every((c) => of.some((o) => apart(c, o) < NEAR));

export function coloursIn(a: App, sha: unknown, what: string): Rgb[] | string {
  const name = String(sha);
  if (!stored(a.l.w, name)) return `${what} ${name} isn't in the evidence store`;
  try { return twoColours(picture(join(a.hub.evidence, name.slice(0, 2), name.slice(2)), `${what} ${name}`).image); } catch (e) { return `${what} ${name} can't be read: ${message(e)}`; }
}
export const fallbackColours = (a: App): Rgb[] | string => coloursIn(a, FALLBACK_SHA, 'the template fallback');

export interface Slot { picture: string; colours: Rgb[] }
export async function slotDrawn(a: App): Promise<Slot | string> {
  const p = await presentation(a);
  const layer = (Array.isArray(p?.layers) ? p.layers : []).find((x): x is JsonObject => typeof x === 'object' && x !== null && !Array.isArray(x) && String(x.doc).toLowerCase() === DOC.toLowerCase() && typeof x.picture === 'string');
  if (!layer) return `canvas.drawn presents no layer of ${DOC} with a picture: ${show(p, 600)}`;
  const colours = coloursIn(a, layer.picture, 'the presented layer');
  return typeof colours === 'string' ? colours : { picture: String(layer.picture), colours };
}
