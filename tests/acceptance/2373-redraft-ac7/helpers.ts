import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepHook } from '../1915/helpers.ts';
import { TOOL, deep, isObject, job, openWorld, outputOf, shaOf, show, statusOf, stored, type Json, type Outcome, type World } from '../125/jobs/helpers.ts';
import { decodePng, encodePng, sha256, type Image } from '../161/helpers.ts';

export { show, statusOf, sha256, type Image, type Json, type Outcome, type World };
export { cleanup } from '../325/helpers.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('./', import.meta.url));
export const TIMEOUT = 3_600_000; // deadline: two hub-run drawing jobs and three pictures end within the hour or the test fails instead of hanging
export const AC7 = 'AC7 #2373.84e56e89';
export const CRITERION = '#2373.84e56e89';
export const TASTE = join(REPO, 'tests', 'acceptance', '2373', 'pixel', 'TASTE.json');
export const MEDIA = join(REPO, 'docs', 'evidence', '2373', 'media.json');
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const SHOWN = join(REPO, 'target', 'evidence', '2373');
export const NAMES = { recorded: 'recorded-result.png', snapped: 'snapped-8x.png', refused: 'refused-with-grid.png' } as const;

export const PALETTE = [
  '#3e4a6b', '#e9b66d', '#4f9a4a', '#b5487a', '#9bd16b', '#6b2f5d', '#262b44', '#2f5d3a',
  '#0b0d14', '#e8eef2', '#5b6ee1', '#8fb8de', '#c46a3d', '#f4e3b5', '#7d7d7d', '#7a3b2e',
];
export const ASKED = 64;
export const SCALE = 8;
export const GRID_RGBA = [255, 0, 255, 255];
export const PROMPTS = { recorded: 'a pixel scene of flat blocks, 64 by 64', refused: 'a pixel scene whose right half drifts off the grid' } as const;

export const fixture = (name: 'recorded.png' | 'refused.png'): Buffer => readFileSync(join(HERE, 'fixtures', name));
export const unpng = (bytes: Buffer): Image => decodePng(bytes);
export const png = (img: Image): Buffer => encodePng(img.width, img.height, img.rgba);
export const pixelHash = (img: Image): string => sha256(Buffer.concat([Buffer.from(`${img.width}x${img.height}:`), Buffer.from(img.rgba)]));

export const drawingArgs = (prompt: string): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: 1, size: [ASKED, ASKED], pixel: { cell: ASKED, palette: PALETTE } }), inputs: [],
});

export async function drawingWorld(byPrompt: Record<string, Buffer>): Promise<World> {
  const hook = await deepHook();
  if (typeof hook === 'string') throw Error(hook);
  const w = await openWorld();
  const installed = await deep(w, ['install', ASSET_TOOLS]);
  if (installed.code !== 0) throw Error(`BLOCKED: deep install packages/jobs/asset-tools, which registers the drawing output check pixel.grid, exits ${String(installed.code)}: ${installed.out}`);
  w.provider.script = (_stage, body) => {
    const bytes = byPrompt[String(body['prompt'] ?? '')];
    return { files: bytes ? { frame_0: bytes } : {} };
  };
  return w;
}

export function delivered(w: World, prompt: string): Buffer | null {
  const submit = w.provider.submits.find((s) => s.body['prompt'] === prompt);
  if (!submit) return null;
  const fetched = w.provider.downloads.some((d) => d.task === submit.task && d.name === 'frame_0' && d.status === 200);
  return fetched ? submit.delivery.files['frame_0'] ?? null : null;
}

export function evidencePngs(w: World): Set<string> {
  const dir = join(w.base.root, 'evidence');
  const found = new Set<string>();
  if (!existsSync(dir)) return found;
  for (const top of readdirSync(dir)) {
    const sub = join(dir, top);
    let names: string[];
    try { names = readdirSync(sub); } catch { continue; }
    for (const name of names) {
      const bytes = readFileSync(join(sub, name));
      if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) found.add(`${top}${name}`);
    }
  }
  return found;
}

export function snappedFrame(w: World, r: Outcome): { frame: Image | null; problems: string[] } {
  if (statusOf(r) !== 'done') return { frame: null, problems: [`the recorded result's drawing isn't done: it ended ${statusOf(r)}: ${r.text.slice(0, 1500)}`] };
  const bytes = stored(w, shaOf(r, 'frame.0'));
  if (!bytes) return { frame: null, problems: [`the evidence store holds no frame.0 under ${shaOf(r, 'frame.0') || 'no hash'}: ${show(r.value['outputs'], 800)}`] };
  const frame = unpng(bytes);
  const problems: string[] = [];
  if (frame.width !== ASKED || frame.height !== ASKED) problems.push(`the stored frame.0 is ${frame.width} × ${frame.height}, not the asked ${ASKED} × ${ASKED}`);
  const made = outputOf(r, 'frame.0')?.['made_by'];
  const snap = isObject(made) ? made['snap'] : undefined;
  if (!isObject(snap) || typeof snap['support'] !== 'number') problems.push(`frame.0's made_by records no snap with its support: ${show(made, 800)}`);
  return { frame, problems };
}

export function refusedProblems(w: World, r: Outcome, before: Set<string>): string[] {
  const problems: string[] = [];
  const reason = String(r.value['reason'] ?? r.text);
  if (statusOf(r) !== 'refused') problems.push(`the refused result's drawing isn't refused: it ended ${statusOf(r)}: ${r.text.slice(0, 1200)}`);
  else if (!/pixel\.no_grid/.test(reason) || !/frame\.0/.test(reason) || !/0\.\d+/.test(reason)) problems.push(`the refusal doesn't name pixel.no_grid, the frame and the support: ${reason.slice(0, 1200)}`);
  const added = [...evidencePngs(w)].filter((s) => !before.has(s));
  if (added.length) problems.push(`the refused drawing keeps PNG assets an item can name: ${added.join(', ')}`);
  return problems;
}

export function atScale(img: Image, scale: number): Image {
  const width = img.width * scale;
  const height = img.height * scale;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const s = (Math.floor(y / scale) * img.width + Math.floor(x / scale)) * 4;
    rgba.set(img.rgba.subarray(s, s + 4), (y * width + x) * 4);
  }
  return { width, height, rgba };
}

export function withGrid(img: Image, asked: number): Image {
  const rgba = Uint8Array.from(img.rgba);
  const [bx, by] = [img.width / asked, img.height / asked];
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (x % bx === 0 || y % by === 0) rgba.set(GRID_RGBA, (y * img.width + x) * 4);
  }
  return { width: img.width, height: img.height, rgba };
}

export function firstDifference(a: Image, b: Image): string | null {
  if (a.width !== b.width || a.height !== b.height) return `it is ${a.width} × ${a.height}, the judged ${b.width} × ${b.height}`;
  for (let p = 0; p < a.rgba.length; p += 4) {
    for (let c = 0; c < 4; c++) {
      if (a.rgba[p + c] !== b.rgba[p + c]) {
        const at = p / 4;
        return `first at (${at % a.width}, ${Math.floor(at / a.width)}): rgba ${[...a.rgba.subarray(p, p + 4)].join(',')}, the judged ${[...b.rgba.subarray(p, p + 4)].join(',')}`;
      }
    }
  }
  return null;
}

const git = (args: string[]): { ok: boolean; out: Buffer } => {
  const run = spawnSync('git', args, { cwd: REPO, maxBuffer: 1 << 28, timeout: 120_000 }); // deadline: a git read or fetch that hangs leaves the pictures unread, which is INCONCLUSIVE, instead of hanging the test
  return { ok: run.status === 0, out: run.stdout ?? Buffer.alloc(0) };
};

export function attachedFile(commit: string, name: string): Buffer | null {
  const path = `${commit}:docs/evidence/2373/${name}`;
  let read = git(['cat-file', 'blob', path]);
  if (!read.ok) {
    git(['fetch', '-q', 'origin', '+refs/evidence/2373:refs/evidence/2373']);
    read = git(['cat-file', 'blob', path]);
  }
  return read.ok ? read.out : null;
}
