import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect } from 'vitest';
import {
  Chrome, FLICKS, LICENSE_OF, REPO, Server, arr, blocked, obj, present, presented, putEvidence, runShow, scenarioOf, sha256, str, webExport,
  webReceiptOf, type JsonObject,
} from '../172/helpers.ts';
import { WRITES, type Program } from './program.ts';

export const AC = { 1: 'AC1 #6298.dbc1bdee', 2: 'AC2 #6298.ded7e909' } as const;
export const RATE = 10;
export const SPAN_SECONDS = 200;
export const STEPS = SPAN_SECONDS * RATE;
const ITEM = 'gears';
const GUSTS: readonly [step: number, value: number][] = [[4, 1], [5, 2], [61, 1], [128, 2], [400, 1], [655, 2], [1024, 1], [1500, 2], [1749, 1], [1990, 2]];
const LOAD_DEADLINE_MS = 1_800_000;

const DOC = `01JB6298${'1'.padStart(18, '0')}`;
const track = (): JsonObject[] => GUSTS.map(([step, value], seq) => ({ t: step * (FLICKS / RATE), seq, control: 'gust', value, writer: 'you', player: 1 }));
const piece = (program: Program): JsonObject => ({
  format: 1, id: DOC, profile: 'figure', title: 'Gears', description: 'A piece whose logic keeps its state in nine pages of memory and two globals.',
  size: [320, 180], seed: 6298, camera: 'cam', transport: { span: `${SPAN_SECONDS}s`, frame_rate: [RATE, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
  controls: { gust: { kind: 'slider', class: 'document', label: 'Gust', role: 'slider', range: [0, 2], default: 0, increment: 1 } },
  items: {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
    back: { id: 'back', kind: 'rect@1', name: 'Back', role: 'decoration', order: 'a1', params: { box: [0, 0, 320, 180], paint: { fill: { role: 'ground' } } }, at: { pos: [0, 0, 0] } },
    dot: { id: 'dot', kind: 'rect@1', name: 'Dot', role: 'part', order: 'a2', params: { box: [0, 0, 60, 60], paint: { fill: { role: 'accent' } } }, at: { pos: [10, 60, 0] } },
    [ITEM]: {
      id: ITEM, kind: 'logic@1', name: 'Gears', order: 'a3',
      params: { program: program.sha, step_rate: RATE, reads: ['gust'], writes: Object.fromEntries(WRITES.map((name) => [name, { type: 'i32' }])), budget: { fuel: 10_000_000, memory: 16 }, checkpoint: { every: 6000 } },
    },
  },
  assets: { gears_program: { sha256: program.sha, license: LICENSE_OF('Made by the #6298 acceptance tests at test time.') } },
});

export interface Page { out: string; app: string[] }
export function exportPage(show: string, program: Program, folder: string, what: string): Page {
  const [evidence, out] = [join(folder, 'evidence'), join(folder, 'web')];
  putEvidence(evidence, program.bytes);
  const [shown, logic, exported] = runShow(show, scenarioOf({
    evidence, docs: [DOC],
    calls: [present(DOC, piece(program)), { call: 'logic', doc: DOC, steps: STEPS, track: track() }, webExport(DOC, out, { track: track() })],
  }), what);
  presented(shown, what);
  webReceiptOf(exported, what);
  const app = arr(logic!['steps'], `${what}: the app's steps`).map((row, k) => str(obj(obj(row, `${what}: step ${k}`)['hash'], `${what}: step ${k}'s hashes`)[ITEM], `${what}: step ${k}'s hash`));
  expect(app.length, `${what}: the app hashes every step`).toBe(STEPS);
  return { out, app };
}

export interface Shown { step: number; hash: string; state: number[] }
const seekInTurn = (steps: readonly number[]): string => `(async () => {
  const player = document.querySelector('deep-player');
  const shown = [];
  const from = performance.now();
  for (const step of ${JSON.stringify(steps)}) {
    player.currentTime = step / ${RATE};
    let held = await player.probe();
    while (held.step !== step) { await scheduler.yield(); held = await player.probe(); }
    shown.push({ step, hash: held.step_hash.${ITEM}, state: ${JSON.stringify(WRITES.map((name) => `${ITEM}.${name}`))}.map((name) => held.values[name]) });
    await scheduler.yield();
  }
  return { ms: performance.now() - from, shown };
})()`;

export async function seekOnFreshPage(chrome: Chrome, out: string, steps: readonly number[], what: string): Promise<{ ms: number; shown: Shown[] }> {
  const server = new Server();
  try {
    const tab = await chrome.open(`${await server.start(out)}/index.html`);
    try {
      await tab.mustBeReady(what, LOAD_DEADLINE_MS);
      return await tab.evaluate(seekInTurn(steps), LOAD_DEADLINE_MS);
    } finally { await tab.close(); }
  } finally { await server.stop(); }
}
export async function inChrome<T>(run: (chrome: Chrome) => Promise<T>): Promise<T> {
  const chrome = await Chrome.open();
  try { return await run(chrome); } finally { await chrome.close(); }
}

const BASE = {
  commit: '708434bda8710fb3ffb4e7a5db777e3471e406ca',
  player: 'b39a2b7a43b01cd9e8e674a153ab8fa8395bb6ac',
  wasm: '55e01450532d45e7756c94af41e55972556c3856e34726015ad0815f74b9d9f2',
  glue: 'd6928f256cac1ff542504509c51ac434b49200e65d5035c2362caea97cc73ad3',
  element: ['figure', 'refusals', 'view', 'gate', 'bundle', 'host', 'element'],
} as const;
function committed(commit: string, path: string): Buffer {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const read = spawnSync('git', ['cat-file', 'blob', `${commit}:${path}`], { cwd: REPO, env, maxBuffer: 256 * 1024 * 1024 });
  if (read.status !== 0) blocked(`this repository doesn't hold ${path} at ${commit}. Unblock: git fetch origin refs/player/game2d:refs/player/game2d`);
  return read.stdout;
}
const integrity = (bytes: Buffer | string): string => `sha256-${createHash('sha256').update(bytes).digest('base64')}`;
const between = (text: string, open: string, close: string): string => {
  const from = text.indexOf(open) + open.length;
  expect(text.includes(open), `the index page holds ${open}`).toBe(true);
  return text.slice(from, text.indexOf(close, from));
};
interface Manifest { player: { wasm: string }; files: { path: string; sha256: string; inflated?: { bytes: number; sha256: string } }[] }

export function onBasePlayer(out: string, to: string): string {
  cpSync(out, to, { recursive: true });
  const dist = 'crates/deep-player/web/dist/game2d';
  const wasm = committed(BASE.player, `${dist}/player_bg.wasm`);
  const glue = committed(BASE.player, `${dist}/player.js`);
  const element = Buffer.concat(BASE.element.map((part) => committed(BASE.commit, `crates/deep-player/web/${part}.js`)));
  expect([sha256(wasm), sha256(glue)], 'the base\'s player and its glue by hash').toEqual([BASE.wasm, BASE.glue]);
  const put = (bytes: Buffer, extension: string): string => { const path = `${sha256(bytes)}.${extension}`; writeFileSync(join(to, path), bytes); return path; };

  const index = join(to, 'index.html');
  const html = readFileSync(index, 'utf8');
  const map = between(html, '<script type="importmap">', '</script>');
  const script = between(html, '<script type="module" ', ' blocking="render">');
  const listed = between(html, 'id="deep-bundle">', '</script>');

  const manifest = JSON.parse(listed) as Manifest;
  const player = manifest.files.find((file) => file.inflated?.sha256 === manifest.player.wasm);
  expect(player, 'the index page lists the player it names').toBeDefined();
  const stored = gzipSync(wasm);
  Object.assign(player!, { path: put(stored, 'gz'), sha256: sha256(stored), inflated: { bytes: wasm.length, sha256: BASE.wasm } });
  manifest.player.wasm = BASE.wasm;
  const glueAt = `./${put(glue, 'js')}`;
  const baseMap = JSON.stringify({ imports: { 'deep-player-glue': glueAt }, integrity: { [glueAt]: integrity(glue) } });

  const swaps: [string, string][] = [
    [integrity(map), integrity(baseMap)], [map, baseMap], [script, `src="./${put(element, 'js')}" integrity="${integrity(element)}"`],
    [listed, JSON.stringify(manifest).replaceAll('</', '<\\/')],
  ];
  writeFileSync(index, swaps.reduce((text, [was, now]) => text.replace(was, () => now), html));
  return to;
}
