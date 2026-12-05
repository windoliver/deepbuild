import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BODY, Chrome, DOC, JOULES, STORES, Server, TIMEOUT, WORLD, arr, bakeCall, bakeOf, brief, evalAt, isObject, lesson, obj, onPiece, requireReferenceMac, spanOf, stepOf, str,
  track, useFolders, useShow, valuesOf, type JsonObject, type JsonValue, type Tab,
} from '../687/helpers.ts';

const ID = AC[15];
const bin = useShow();
const folder = useFolders();
const PATHS = [...STORES.map(JOULES), `items/${BODY}/at/pos`];

function sampled(steps: number): number[] {
  let a = 687;
  const out = new Set<number>();
  while (out.size < 20) { a = (a * 1103515245 + 12345) % 2147483648; out.add(1 + (a % steps)); }
  return [...out].sort((x, y) => x - y);
}
interface Exported { out: string; fallback: JsonValue; player: string; files: { path: string; sha256: string }[] }
function exported(piece: JsonObject): Exported {
  const out = join(folder(), 'bundle');
  const [r] = onPiece(bin(), folder(), piece, [{ call: 'export', doc: DOC, out, video: { codec: 'web' }, track: track() }], 'the web export');
  expect(r!['outcome'], `the web export: ${brief(r, 1500)}`).toBe('exported');
  const receipt = obj(r!['receipt'], 'the receipt');
  const player = obj(receipt['player'], 'receipt.player');
  return { out, fallback: receipt['fallback'] ?? null, player: str(player['hash'], 'receipt.player.hash'), files: arr(receipt['files'], 'receipt.files').map((f) => { const o = obj(f, 'a file'); return { path: str(o['path'], 'path'), sha256: str(o['sha256'], 'sha256') }; }) };
}
const probe = (tab: Tab): Promise<JsonObject> => tab.evaluate<JsonObject>(`(async () => JSON.parse(JSON.stringify(await document.querySelector('deep-player').probe())))()`);
async function ready(tab: Tab): Promise<boolean> {
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    if (await tab.evaluate<boolean>(`!!(document.querySelector('deep-player') && document.querySelector('deep-player').ready === true)`).catch(() => false)) return true;
    await new Promise((d) => setTimeout(d, 100));
  }
  return false;
}

describe(`${ID} the web player in headless Chrome equals the app, stays offline, and falls back without WebGPU`, () => {
  it(`${ID} driven by the recorded track on WebGPU, the player's evaluated data and step hashes equal the app's at 20 sampled times, with no network request, no record write and no ask`, async () => {
    const piece = lesson();
    requireReferenceMac();
    const list = track();
    const step = stepOf(piece);
    const steps = Math.floor(spanOf(piece) / step);
    const at = sampled(steps);
    const r = onPiece(bin(), folder(), piece, [bakeCall(list), ...at.map((k) => evalAt(k * step, { paths: PATHS, track: list }))], 'the app');
    const app = bakeOf(r[0], 'the app\'s bake');
    const e = exported(piece);
    const server = new Server();
    const origin = await server.start(e.out);
    const chrome = await Chrome.open(true);
    try {
      const tab = await chrome.open(`${origin}/index.html`);
      expect(await ready(tab), 'the player is ready within 60 s').toBe(true);
      const failures: string[] = [];
      for (const [i, k] of at.entries()) {
        await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${(k * step) / 705_600_000})`);
        const p = await probe(tab);
        const stepHash = obj(p['step_hash'], 'probe().step_hash')[WORLD];
        if (stepHash !== app.hashes[k]) failures.push(`step ${k}: the player's ${WORLD} step hash ${String(stepHash)}, the app's ${app.hashes[k]}`);
        const want = valuesOf(r[1 + i], `the app at step ${k}`);
        const got = obj(p['values'], 'probe().values');
        for (const path of PATHS) if (JSON.stringify(got[path]) !== JSON.stringify(want[path])) failures.push(`step ${k}: ${path} is ${brief(got[path] ?? null, 200)} in the player, ${brief(want[path] ?? null, 200)} in the app`);
      }
      expect(failures, 'the player against the app at 20 sampled times').toEqual([]);
      const own = new Map(e.files.map((f) => [f.path, f.sha256]));
      const stray = [...tab.requests.filter((u) => u && !u.startsWith(origin) && !u.startsWith('about:') && !u.startsWith('data:') && !u.startsWith('blob:')), ...server.served().filter((s) => s.path !== 'favicon.ico' && own.get(s.path) !== s.sha).map((s) => `${s.path} ${s.sha}`)];
      expect(stray, 'the page asks only for the bundle\'s own files').toEqual([]);
      const held = e.files.filter((f) => f.path.endsWith('.json')).flatMap((f) => {
        const v = JSON.parse(readFileSync(join(e.out, f.path), 'utf8')) as JsonValue;
        return isObject(v) ? ['asks', 'records', 'record'].filter((k) => k in v).map((k) => `${f.path} holds ${k}`) : [];
      });
      expect(held, 'the bundle holds no record write or ask').toEqual([]);
    } finally {
      await chrome.close();
      await server.stop();
    }
  }, TIMEOUT);

  it(`${ID} with WebGPU switched off, the index page opens the fallback page and never starts the player, and the receipt names the fallback`, async () => {
    const piece = lesson();
    const e = exported(piece);
    expect(['page', 'tour_only'], 'the receipt names the fallback, page or tour_only').toContain(e.fallback);
    const server = new Server();
    const origin = await server.start(e.out);
    const chrome = await Chrome.open(false);
    try {
      const tab = await chrome.open(`${origin}/index.html`);
      const off = await tab.evaluate<string>(`(async () => !navigator.gpu ? 'off' : (await navigator.gpu.requestAdapter()) === null ? 'off' : 'an adapter')()`);
      if (off !== 'off') expect.fail(`BLOCKED: Chrome at ${process.env['CHROME_BIN'] ?? 'its default path'} still gives a WebGPU adapter with WebGPU switched off; this is not a pass`);
      await new Promise((d) => setTimeout(d, 5_000));
      const at = await tab.evaluate<string>('location.pathname');
      expect(at, 'the index page opens the fallback page').not.toBe('/index.html');
      expect(e.files.map((f) => f.path), 'the page it opens is one of the bundle\'s files').toContain(at.replace(/^\/+/, ''));
      expect(server.served().some((s) => s.sha === e.player), 'the player is never loaded').toBe(false);
      expect(await tab.evaluate<boolean>(`!!(document.querySelector('deep-player') && document.querySelector('deep-player').ready)`), 'no player reports ready').toBe(false);
    } finally {
      await chrome.close();
      await server.stop();
    }
  }, TIMEOUT);
});
