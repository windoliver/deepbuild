import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPO, TOOL, deep, job, openWorld, shaOf, show, statusOf, stored, type World } from '../125/jobs/helpers.ts';
import { ASSET_TOOLS, TIMEOUT, blank, png, registersPixelGrid, sha256, unpng, type Image } from '../195/sprites/helpers.ts';

const ID = '#2423.1cadbf17';
const SUITE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(SUITE, 'flat-result.png');
const SOURCE_SHA = 'c85e0a3042f02ffef447de6a28a586938967a9f1ce8699679af1c3d3f3fb70d6';
const TASTE = join(REPO, 'tests', 'acceptance', '2423', 'flat', 'TASTE.json');
const MEDIA = join(REPO, 'docs', 'evidence', '2423', 'media.json');
const PALETTE = [
  '#0b0d14', '#262b44', '#3e4a6b', '#5b6ee1', '#8fb8de', '#e8eef2', '#7a3b2e', '#c46a3d',
  '#e9b66d', '#f4e3b5', '#2f5d3a', '#4f9a4a', '#9bd16b', '#6b2f5d', '#b5487a', '#7d7d7d',
];
const SIZE = 64;
const SCALE = 8;
const GAP = 16;
const PICTURES: { name: string; outline?: number }[] = [
  { name: 'flat-beside-reduced-8x.png' },
  { name: 'flat-beside-outlined-8x.png', outline: 0 },
];
const NAMES = PICTURES.map((p) => p.name);

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const git = (args: string[]) => spawnSync('git', args, { cwd: REPO, encoding: 'buffer', maxBuffer: 1 << 28, timeout: 300_000 }); // deadline: a git read or fetch that hangs stops, so the run reads BLOCKED instead of waiting forever

function beside(source: Image, frame: Image): Image {
  const big = SIZE * SCALE;
  const out = blank(source.width + GAP + big, Math.max(source.height, big));
  const top = (h: number): number => (out.height - h) >> 1;
  for (let y = 0; y < source.height; y++) out.rgba.set(source.rgba.subarray(y * source.width * 4, (y + 1) * source.width * 4), (y + top(source.height)) * out.width * 4);
  const left = source.width + GAP;
  for (let y = 0; y < big; y++) for (let x = 0; x < big; x++) {
    const from = (Math.floor(y / SCALE) * frame.width + Math.floor(x / SCALE)) * 4;
    out.rgba.set(frame.rgba.subarray(from, from + 4), ((y + top(big)) * out.width + left + x) * 4);
  }
  return out;
}

function firstDifference(recorded: Image, drawn: Image, source: Image): string | null {
  if (recorded.width !== drawn.width || recorded.height !== drawn.height) return `the recorded picture is ${recorded.width} × ${recorded.height} px and this run's is ${drawn.width} × ${drawn.height} px`;
  for (let i = 0; i < drawn.rgba.length; i += 4) {
    if (recorded.rgba[i] === drawn.rgba[i] && recorded.rgba[i + 1] === drawn.rgba[i + 1] && recorded.rgba[i + 2] === drawn.rgba[i + 2] && recorded.rgba[i + 3] === drawn.rgba[i + 3]) continue;
    const [x, y] = [(i / 4) % drawn.width, Math.floor(i / 4 / drawn.width)];
    const left = source.width + GAP;
    const top = (drawn.height - SIZE * SCALE) >> 1;
    const where = x >= left ? `, the frame's cell (${Math.floor((x - left) / SCALE)}, ${Math.floor((y - top) / SCALE)})` : ', in the flat result';
    return `pixel (${x}, ${y})${where}, is rgba(${[...recorded.rgba.subarray(i, i + 4)].join(', ')}) in the recorded picture and rgba(${[...drawn.rgba.subarray(i, i + 4)].join(', ')}) in this run's`;
  }
  return null;
}

async function flatWorld(source: Buffer): Promise<World> {
  await registersPixelGrid();
  const w = await openWorld();
  const installed = await deep(w, ['install', ASSET_TOOLS]);
  expect(installed.code, `deep install packages/jobs/asset-tools beside meshgen: ${installed.out}`).toBe(0);
  w.provider.script = () => ({ files: { frame_0: source } });
  return w;
}

async function reducedFrame(w: World, outline: number | undefined): Promise<Image> {
  const pixel = { cell: 8, palette: PALETTE, from: 'flat', ...(outline === undefined ? {} : { outline }) };
  const params = { prompt: 'a round creature with two eyes and a mouth, flat shapes in a few tones, no outline', frames: 1, size: [SIZE, SIZE], pixel };
  const r = await job(w, { op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify(params), inputs: [] });
  const what = `the flat drawing${outline === undefined ? '' : ` with outline: ${outline}`}`;
  expect(statusOf(r), `${what} is done: ${r.text.slice(0, 1500)}`).toBe('done');
  const sha = shaOf(r, 'frame.0');
  const bytes = stored(w, sha);
  expect(bytes, `${what}'s frame.0 ${sha || '(no hash)'} is in the evidence store: ${show(r.value.outputs, 600)}`).not.toBeNull();
  const frame = unpng(bytes!);
  expect([frame.width, frame.height], `${what}'s frame.0 has the asked size`).toEqual([SIZE, SIZE]);
  return frame;
}

function recordedBytes(name: string, commit: string): Buffer {
  const path = `docs/evidence/2423/${name}`;
  if (git(['cat-file', '-e', `${commit}^{commit}`]).status !== 0) git(['fetch', '-q', 'origin', '+refs/evidence/2423:refs/evidence/2423']);
  if (git(['cat-file', '-e', `${commit}^{commit}`]).status !== 0) blocked(`the recorded call's ${name} is in commit ${commit} (docs/evidence/2423/media.json), which this checkout lacks even after git fetch origin refs/evidence/2423`);
  const blob = git(['cat-file', 'blob', `${commit}:${path}`]);
  if (blob.status !== 0) inconclusive(`commit ${commit}, which docs/evidence/2423/media.json names, holds no ${path}`);
  return blob.stdout;
}

describe(`${ID} the recorded flat result beside its reduced frame at 8 times its size, with and without the outline, and the one taste call on them`, () => {
  it(`${ID} the check run draws the recorded flat result beside the job's own frame.0 at 8 times its size, with and without outline: 0, and the recorded taste call on exactly those pictures says they look right`, async () => {
    const sourceBytes = readFileSync(SOURCE);
    expect(sha256(sourceBytes), 'flat-result.png is the recorded flat result this suite pins').toBe(SOURCE_SHA);
    const source = unpng(sourceBytes);
    expect([source.width, source.height], 'the recorded flat result is 1,024 × 1,024 px').toEqual([1024, 1024]);

    const w = await flatWorld(sourceBytes);
    const shots = process.env.DA2423_SHOTS ?? mkdtempSync(join(tmpdir(), 'da2423-shots-'));
    mkdirSync(shots, { recursive: true });
    const drawn: Record<string, Image> = {};
    const written: string[] = [];
    for (const p of PICTURES) {
      const picture = beside(source, await reducedFrame(w, p.outline));
      const bytes = png(picture);
      writeFileSync(join(shots, p.name), bytes);
      drawn[p.name] = picture;
      written.push(`  ${join(shots, p.name)}  ${sha256(bytes)}`);
    }
    const listed = written.join('\n');
    console.log(`${ID}: pictures drawn from the job's own frame.0:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the answer in tests/acceptance/2423/flat/TASTE.json`);
    let call: Record<string, unknown>;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>; } catch (e) { return inconclusive(`tests/acceptance/2423/flat/TASTE.json can't be read as JSON: ${(e as Error).message}`); }
    if (typeof call !== 'object' || call === null || Array.isArray(call)) inconclusive('tests/acceptance/2423/flat/TASTE.json is no object');
    if (call.issue !== 2423 || call.criterion !== ID) inconclusive(`the recorded call is for ${show(call.issue)} ${show(call.criterion)}, not 2423 ${ID}`);
    if (call.verdict !== 'looks_right' && call.verdict !== 'looks_wrong') inconclusive(`the recorded call holds no verdict, only ${show(call.verdict)}: show\n${listed}`);
    if (typeof call.who !== 'string' || !call.who.trim()) inconclusive('the recorded call doesn\'t say who made it');
    if (typeof call.when !== 'string' || Number.isNaN(Date.parse(call.when))) inconclusive(`the recorded call's when, ${show(call.when)}, is no time`);
    const named = (call.screenshots ?? {}) as Record<string, unknown>;
    if (JSON.stringify(Object.keys(named).sort()) !== JSON.stringify([...NAMES].sort())) inconclusive(`the recorded call names ${show(Object.keys(named))}, not the two pictures ${NAMES.join(' and ')}`);

    const rows = existsSync(MEDIA) ? (JSON.parse(readFileSync(MEDIA, 'utf8')) as { name?: unknown; sha256?: unknown; commit?: unknown }[]) : [];
    for (const name of NAMES) {
      const sha = String(named[name]);
      const row = (Array.isArray(rows) ? rows : []).find((r) => r.name === name && r.sha256 === sha);
      if (!row || typeof row.commit !== 'string') inconclusive(`docs/evidence/2423/media.json attaches no ${name} with the SHA-256 ${sha} the call names`);
      const bytes = recordedBytes(name, String(row!.commit));
      if (sha256(bytes) !== sha) inconclusive(`commit ${String(row!.commit)}'s ${name} is ${sha256(bytes)}, not the ${sha} the call names`);
      let recorded: Image;
      try { recorded = unpng(bytes); } catch (e) { return inconclusive(`the recorded ${name} doesn't read as a PNG: ${(e as Error).message}`); }
      const differs = firstDifference(recorded, drawn[name]!, source);
      if (differs) inconclusive(`the recorded call (${call.who as string}, ${call.when as string}) was made on another ${name} than this run draws from the job's own output: ${differs}`);
    }

    if (call.verdict === 'looks_wrong') expect.fail(`the taste call (${call.who as string}, ${call.when as string}) says the frame doesn't look right${typeof call.note === 'string' ? `: ${call.note}` : ''}`);
    console.log(`${ID}: the taste call by ${call.who as string} at ${call.when as string} on exactly these pictures: looks right`);
  }, TIMEOUT); // deadline: one real hub, two drawing jobs and two git reads, bounded so a stuck hub reads as a failure, not a hang
});
