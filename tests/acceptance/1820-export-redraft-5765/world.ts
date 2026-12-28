import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { asks, CLI, NODE, type Line, type Ran, type World } from '../1731/helpers.ts';
import { CC0 } from '../1820/pack.ts';
import { BLUE, isBlue, isRed, mean, RED, solid } from '../1820/export-redraft/png.ts';
import { addAsset, installOrBlock, LICENSE_TEXT, root, scopedWorld, sha, writePack, type Listed, type Scoped } from '../1820/scope/world.ts';
import { fetchAfterOneYes } from '../1820-redraft-5390/helpers.ts';

export { asks, sha, type Scoped };

const PACK = 'acme/paints';
export const V1 = '1.0.0';
export const V2 = '2.0.0';
export const NEVER = '3.0.0';
const TILE = 't/tile.png';
export const OFFLINE_PACK = 'acme/inks';
const SIZE = 32;

const listed = (path: string, body: Buffer): Listed => ({ path, body, license: CC0, licenseText: LICENSE_TEXT.cc0 });
export const RED_TILE = listed(TILE, RED(SIZE));
export const BLUE_TILE = listed(TILE, BLUE(SIZE));
export const MOVED = solid([0, 255, 0], SIZE);
export const UNFETCHED = listed('i/unfetched.png', solid([255, 255, 0], SIZE));
export const at = (version: string, pack = PACK) => `${pack}@${version}`;
export const v1Url = () => `/${root(PACK, V1)}/${TILE}`;

export async function paintsWorld(): Promise<Scoped> {
  const w = await scopedWorld();
  for (const [version, tile] of [[V1, RED_TILE], [V2, BLUE_TILE]] as const) {
    addAsset(w.srv, PACK, version, tile, `paints-${version}`);
    await installOrBlock(w, writePack(join(w.tmp, `paints-${version}`), w.srv, PACK, version, [{ a: tile, tag: `paints-${version}` }]));
  }
  addAsset(w.srv, OFFLINE_PACK, V1, UNFETCHED, 'inks');
  await installOrBlock(w, writePack(join(w.tmp, 'inks'), w.srv, OFFLINE_PACK, V1, [{ a: UNFETCHED, tag: 'inks' }]));
  for (const version of [V1, V2]) {
    const o = await fetchAfterOneYes(w, { op: 'fetch', pack: at(version), asset: TILE });
    if (o.value.status !== 'fetched') throw Error(`BLOCKED: ${at(version)} ${TILE} was not fetched after one yes: ${o.text.slice(0, 600)}`);
  }
  return w;
}

export function picture(pack: string, asset: string): Line {
  return {
    format: 1, profile: 'board', title: 'Pack tile', description: 'One image@1 item drawing a pack asset by its sha256.', size: [SIZE * 2, SIZE * 2], packs: [pack],
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: { tile: { id: 'tile', kind: 'image@1', layer: 'main', name: 'Tile', order: 'a0', params: { asset, box: [0, 0, SIZE * 2, SIZE * 2], fit: 'fill', alt: 'A tile from a pack' } } },
  };
}

function deep(w: World, args: string[]): Promise<Ran> {
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|NODE_OPTIONS|NODE_EXTRA_CA_CERTS)/.test(k)) env[k] = v;
    const child = spawn(NODE, [CLI, ...args], { cwd: w.work, env: { ...env, HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

interface Exported { code: number | null; said: string; png: Buffer | undefined }
let made = 0;
export async function exportStill(w: World, document: Line): Promise<Exported> {
  const name = `export-${++made}`;
  const file = join(w.tmp, `${name}.json`);
  const out = join(w.tmp, `${name}.png`);
  writeFileSync(file, JSON.stringify(document));
  const ran = await deep(w, ['export', '--document', file, '--still', '0', '--out', out]);
  return { code: ran.code, said: `exit ${ran.code}: ${ran.stdout.slice(-1200)} ${ran.stderr.slice(-1200)}`, png: existsSync(out) ? readFileSync(out) : undefined };
}

export function drawn(e: Exported): string {
  if (!e.png) return 'no PNG';
  const m = mean(e.png);
  if (typeof m === 'string') return m;
  if (isRed(m)) return 'red';
  if (isBlue(m)) return 'blue';
  return `neither red nor blue (mean ${m.r.toFixed(0)}, ${m.g.toFixed(0)}, ${m.b.toFixed(0)})`;
}

const fromDoctor = (a: { data: Line }): boolean => String(a.data.proves ?? '').startsWith('doctor ');
export async function asksSince(w: World, before: number): Promise<{ kind: string; text: string }[]> {
  return (await asks(w)).slice(before).filter((a) => !fromDoctor(a)).map((a) => ({ kind: a.kind, text: a.text.slice(0, 300) }));
}
