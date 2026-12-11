import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import {
  childEnv, CLI, cleanup, failsWith, lastLine, makeHome, NODE, onMac, REPO, rootOf, run, script, shown, standInHub, updateServer,
  type Home, type Ran,
} from '../41/app/helpers.ts';

export { childEnv, CLI, cleanup, failsWith, lastLine, makeHome, NODE, rootOf, run, shown, standInHub, updateServer, type Home, type Ran };

export const MINUTE = 60_000;
export const TWINS = fileURLToPath(new URL('./twins/', import.meta.url));

export const ID = {
  inset: '#5304.8624fec4',
  firstLaunch: '#5304.b3ae64cb',
  copy: '#5304.b2505b78',
} as const;

export const PLANT = {
  atListEdge: 'hub-notice-at-list-edge',
  beforeSetup: 'hub-notice-before-setup',
  contractNone: 'older-hub-says-contract-none',
} as const;

export const NOTICE = { line: "The hub's login service isn't loaded.", fix: 'Restart the hub' } as const;
export const SIDEBAR_GAP_PT = 8;
const INSET_SLACK_PT = 2;
const GAP_SLACK_PT = 2.5;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}`); };

const BIN = join(tmpdir(), `da5304-bin-${userInfo().uid}`);
const target = (name: string): string => join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', name);
const builds = new Map<string, Promise<string>>();

function builtWithPlants(name: 'deep-replica' | 'deep-app'): Promise<string> {
  let build = builds.get(name);
  if (!build) {
    build = (async () => {
      onMac();
      const env = { ...process.env, PATH: `${dirname(NODE)}:${process.env.PATH ?? ''}` };
      const args = ['cargo', 'build', '--locked', '-q', '-p', name, '--bin', name, '--features', 'env-plants'];
      const r = await run(join(REPO, 'scripts/lease'), args, { cwd: REPO, env, timeoutMs: 120 * MINUTE });
      if (r.code !== 0) blocked(`${args.join(' ')} didn't build: ${r.stderr.slice(-3000)}`);
      mkdirSync(BIN, { recursive: true });
      const out = join(BIN, `${name}-plants`);
      const part = `${out}.${process.pid}.part`;
      copyFileSync(target(name), part);
      chmodSync(part, 0o755);
      renameSync(part, out);
      return out;
    })();
    builds.set(name, build);
  }
  return build;
}
export const replicaBinary = (): Promise<string> => builtWithPlants('deep-replica');
export const appBinary = (): Promise<string> => builtWithPlants('deep-app');

export function needCli(): void {
  if (!existsSync(CLI)) blocked(`the CLI isn't built at ${CLI}: run npm ci and npm run build --workspaces`);
}

export function firstLaunchHome(): Home {
  return makeHome();
}

export function setUpHome(): Home {
  const h = makeHome();
  const root = rootOf(h.home);
  mkdirSync(join(root, 'app'), { recursive: true, mode: 0o700 });
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  writeFileSync(join(root, 'app', 'hub.token'), 'hub-token-5304\n', { mode: 0o600 });
  return h;
}

export function deepStandsInFrom(h: Home, twin: string): void {
  script(join(h.bin, 'deep'), `#!/bin/sh\nexec '${NODE}' '${join(TWINS, twin)}' "$@"\n`);
}

export interface Node { role: string; name: string | null; value: unknown; id: string | null; bounds: [number, number, number, number]; children: Node[] }
export interface Picture { width: number; height: number; rgba: Uint8Array }
export interface Screen { scale: number; nodes: Node[]; png: Picture; where: string }

const flat = (n: Node): Node[] => [n, ...n.children.flatMap(flat)];

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(file: Buffer): Picture {
  let at = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const size = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + size;
  }
  if (depth !== 8 || (color !== 2 && color !== 6)) blocked(`the replica's picture is a PNG of depth ${depth}, color type ${color}, which this suite doesn't read`);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = previous[i]!;
      const c = i >= channels ? previous[i - channels]! : 0;
      const x = line[i]!;
      line[i] = (filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 255;
    }
    for (let x = 0; x < width; x++) {
      rgba[(y * width + x) * 4] = line[x * channels]!;
      rgba[(y * width + x) * 4 + 1] = line[x * channels + 1]!;
      rgba[(y * width + x) * 4 + 2] = line[x * channels + 2]!;
      rgba[(y * width + x) * 4 + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

let drawn = 0;
export async function firstScreen(h: Home, plant?: string): Promise<Screen> {
  const replica = await replicaBinary();
  const out = join(h.tmp, `first-screen-${++drawn}`);
  const env = childEnv(h, plant ? { DEEP_HUB_PLANT: plant } : {});
  const r = await run(replica, ['--first-screen', '--out', out, '--appearance', 'light'], { env, cwd: REPO, timeoutMs: 10 * MINUTE });
  const snapshotFile = join(out, 'snapshots/first-screen.json');
  const pngFile = join(out, 'screens/first-screen.png');
  const where = `deep-replica --first-screen${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''}`;
  if (r.code !== 0 || !existsSync(snapshotFile) || !existsSync(pngFile)) blocked(`${where} didn't draw: ${shown(r)}`);
  const snapshot = JSON.parse(readFileSync(snapshotFile, 'utf8')) as { window: { size: [number, number]; scale: number }; tree: Node };
  const png = decodePng(readFileSync(pngFile));
  const { size, scale } = snapshot.window;
  if (png.width !== size[0] * scale || png.height !== size[1] * scale) blocked(`${where}'s picture is ${png.width} x ${png.height} pixels, not its window of ${size.join(' x ')} points at ${scale}x`);
  return { scale, nodes: flat(snapshot.tree), png, where };
}

const pt = (s: Screen, px: number): string => `${Math.round((px / s.scale) * 10) / 10}`;
const said = (nodes: Node[]): string => JSON.stringify(nodes.map((n) => n.name).filter(Boolean));

export function listOf(s: Screen): Node {
  return s.nodes.find((n) => n.id === 'list') ?? blocked(`${s.where} draws no sidebar list (no node identified list): it reads ${said(s.nodes)}`);
}
const inList = (s: Screen): Node[] => flat(listOf(s)).slice(1);
const named = (s: Screen, name: string, role?: string): Node | undefined => inList(s).find((n) => n.name === name && (!role || n.role === role));

function isInk(p: Picture, x: number, y: number): boolean {
  const i = (y * p.width + x) * 4;
  return p.rgba[i + 3]! > 0 && Math.min(p.rgba[i]!, p.rgba[i + 1]!, p.rgba[i + 2]!) < 170;
}
function listSpan(s: Screen): [number, number] {
  const [x, , w] = listOf(s).bounds;
  return [Math.max(0, x), Math.min(s.png.width, x + w - 4)];
}
function inkLeft(s: Screen, box: Node['bounds']): number | undefined {
  const [left, right] = listSpan(s);
  for (let x = left; x < right; x++) for (let y = Math.max(0, box[1]); y < Math.min(s.png.height, box[1] + box[3]); y++) if (isInk(s.png, x, y)) return x;
  return undefined;
}
function inkRuns(s: Screen, top: number, bottom: number): [number, number][] {
  const [left, right] = listSpan(s);
  const runs: [number, number][] = [];
  for (let y = Math.max(0, top); y < Math.min(s.png.height, bottom); y++) {
    let ink = false;
    for (let x = left; x < right && !ink; x++) ink = isInk(s.png, x, y);
    if (!ink) continue;
    const last = runs.at(-1);
    if (last && last[1] === y) last[1] = y + 1;
    else runs.push([y, y + 1]);
  }
  return runs;
}

export interface Notice { line: Node; fix: Node; heading: Node }
export function noticeOf(s: Screen): Notice {
  const heading = named(s, 'Needs you') ?? blocked(`${s.where} draws no Needs you heading in the sidebar: it reads ${said(inList(s))}`);
  const line = named(s, NOTICE.line) ?? blocked(`${s.where} draws no line "${NOTICE.line}" in the sidebar with the hub down after Set up: it reads ${said(inList(s))}`);
  const fix = named(s, NOTICE.fix, 'button') ?? blocked(`${s.where} draws no "${NOTICE.fix}" button in the sidebar with the hub down after Set up: it reads ${said(inList(s))}`);
  return { line, fix, heading };
}

export function insetFailures(s: Screen, n: Notice): string[] {
  const rows = inkLeft(s, n.heading.bounds) ?? blocked(`${s.where}'s Needs you heading draws no ink`);
  const failures: string[] = [];
  for (const [what, node] of [[`the notice "${NOTICE.line}"`, n.line], [`its "${NOTICE.fix}" button`, n.fix]] as const) {
    const at = inkLeft(s, node.bounds) ?? blocked(`${s.where}: ${what} draws no ink in the sidebar`);
    if (Math.abs(at - rows) > INSET_SLACK_PT * s.scale) failures.push(`inset: ${what} starts ${pt(s, at)} pt from the window's left edge, where the sidebar rows start at ${pt(s, rows)} pt (the Needs you heading), on ${s.where}`);
  }
  return failures;
}

export function gapFailures(s: Screen, n: Notice): string[] {
  const line = n.line.bounds;
  const above = inList(s)
    .filter((node) => /isn't answering/i.test(node.name ?? '') && node.bounds[1] + node.bounds[3] <= line[1] && node.bounds[1] > n.heading.bounds[1] + n.heading.bounds[3] - 1)
    .sort((a, b) => b.bounds[1] + b.bounds[3] - (a.bounds[1] + a.bounds[3]))[0]
    ?? blocked(`${s.where} draws no line saying the hub isn't answering between the Needs you heading and the notice: it reads ${said(inList(s))}`);
  const runs = inkRuns(s, above.bounds[1] + above.bounds[3], line[1] + line[3]);
  const at = runs.findIndex(([top, bottom]) => bottom > line[1] && top < line[1] + line[3]);
  const paragraph = at < 0 ? [] : runs.slice(0, at);
  if (at < 0 || paragraph.length < 2) blocked(`${s.where} draws ${paragraph.length} lines of the older-hub paragraph above the notice "${NOTICE.line}" (it needs two to read their line pitch): ink runs ${JSON.stringify(runs)}, the notice at ${JSON.stringify(line)}`);
  const pitch = Math.min(...paragraph.slice(1).map((r, i) => r[0] - paragraph[i]![0]));
  const toNotice = runs[at]![0] - paragraph.at(-1)![0];
  const gap = toNotice - pitch;
  if (gap < (SIDEBAR_GAP_PT - GAP_SLACK_PT) * s.scale) return [`gap: the notice "${NOTICE.line}" sits ${pt(s, gap)} pt below the older-hub paragraph's last line beyond its line pitch of ${pt(s, pitch)} pt, where the sidebar keeps a gap of ${SIDEBAR_GAP_PT} pt, on ${s.where}`];
  return [];
}

export function hubNoticeOn(s: Screen): string[] {
  return s.nodes.filter((n) => /login service/i.test(n.name ?? '') || (n.role === 'button' && n.name === NOTICE.fix)).map((n) => `${n.role} "${n.name}"`);
}
export function setUpButtonOn(s: Screen): boolean {
  return s.nodes.some((n) => n.role === 'button' && n.name === 'Set up');
}

export async function olderHubScreen(plant?: string): Promise<Screen> {
  const h = setUpHome();
  const hub = await standInHub(join(rootOf(h.home), 'hub.sock'), { features: [] });
  try {
    return await firstScreen(h, plant);
  } finally {
    await hub.close();
  }
}
export const hubDownScreen = (plant?: string): Promise<Screen> => firstScreen(setUpHome(), plant);

const VALUE = /\b(?:contract|version|speaks)\s+["'`(]?(none|never)\b|\b(none|never)["'`)]?\s*(?:[.,;:!?)\]]|$)/gim;
export function valueWords(text: string): string[] {
  return [...text.matchAll(VALUE)].map((m) => `"${m[1] ?? m[2]}" as a value: ${JSON.stringify(m[0].trim())} in ${JSON.stringify(text.trim())}`);
}

export async function olderHubParagraph(plant?: string): Promise<{ ran: Ran; screen: string }> {
  const app = await appBinary();
  const h = setUpHome();
  const hub = await standInHub(join(rootOf(h.home), 'hub.sock'), { features: [] });
  const ran = await run(app, ['--hub-check'], { env: childEnv(h, plant ? { DEEP_HUB_PLANT: plant } : {}), cwd: h.tmp, timeoutMs: 2 * MINUTE });
  await hub.close();
  const screen = ran.stdout.trim();
  if (ran.code !== 0 || !screen.split('\n').some((l) => /\bhub\b.*\bolder\b/i.test(l))) blocked(`deep-app --hub-check against a hub whose hello has no contract must print the older-hub screen: ${shown(ran)}`);
  return { ran, screen };
}

export type Surface = 'deep' | 'app';
export const surfaceName = (s: Surface): string => (s === 'deep' ? '`deep update --check`' : "the app's Check for updates (deep-app --check-for-updates)");
export async function updateLineNeverChecked(s: Surface, h: Home): Promise<string> {
  const server = await updateServer('0.0.1');
  await server.close();
  const env = childEnv(h, { DEEP_UPDATE_URL: server.url });
  const ran = s === 'deep'
    ? await run(NODE, [CLI, 'update', '--check'], { env, cwd: h.tmp, timeoutMs: 2 * MINUTE })
    : await run(await appBinary(), ['--check-for-updates'], { env, cwd: h.tmp, timeoutMs: 2 * MINUTE });
  const line = lastLine(ran.stdout);
  if (!/couldn['’]?t check|could not check/i.test(line)) blocked(`${surfaceName(s)} offline in a home where no check succeeded must print its couldn't-check line: ${shown(ran)}`);
  return line;
}
