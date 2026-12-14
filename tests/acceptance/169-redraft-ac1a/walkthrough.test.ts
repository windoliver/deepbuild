// #169.b1f34a83: a walkthrough of four stages, an explode toggle and a three-color variant set exports a page of 24
// states, one per stage, explode and color, each still decoding to the raw frame hash the app's own png_seq still of
// that state recorded; Google Chrome, offline, clicks every target and presses every key in every state, reaches all
// 24 and requests nothing outside the page's folder. Fails a page that merges or splits states, shows a still another
// renderer drew or another state's, plays no edge for a target or key, or loads anything from the network.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ALL_COMBOS, Browser, CONTROL_KEYS, ID, TARGET_LABELS, TIMEOUT, actionName, comboName, comboOf, exportedHashes, manifestOf, none, obj,
  pageExport, presentCall, presented, rawFrameHashOf, runShow, scenario, show, stillExport, useShow, useTemp, walkthrough,
  type Action, type JsonObject, type Manifest,
} from './helpers.ts';

const bin = useShow();
const temp = useTemp();

interface Exported { folder: string; receipt: JsonObject; manifest: Manifest; app: Map<string, string> }
let exported: Exported | null = null;
function exportedPage(): Exported {
  if (exported) return exported;
  const evidence = temp();
  const dir = temp();
  const folder = join(dir, 'page');
  const replies = runShow(bin(), scenario(evidence, [
    presentCall(walkthrough()), pageExport(folder), ...ALL_COMBOS.map((c, k) => stillExport(join(dir, `app-${k}`), c)),
  ]), 'the walkthrough, its page and the app\'s still of each state');
  presented(replies[0]!, 'the walkthrough');
  expect(replies[1]!['outcome'], `the page export is exported: ${show(replies[1], 3000)}`).toBe('exported');
  const app = new Map(ALL_COMBOS.map((c, k): [string, string] => {
    const hashes = exportedHashes(replies[2 + k]!, `the app's still of ${comboName(c)}`);
    expect(hashes.length, `the app's still of ${comboName(c)} is one frame`).toBe(1);
    return [comboName(c), hashes[0]!];
  }));
  exported = { folder, receipt: obj(replies[1]!['receipt'], 'the page export: receipt'), manifest: manifestOf(folder, 'the page'), app };
  return exported;
}

describe(`${ID} the 24-state walkthrough page`, () => {
  it(`${ID} the walkthrough exports a page of 24 states, one per stage, explode and color, each still decoding to the raw frame hash the app's export of that state recorded`, () => {
    const { folder, receipt, manifest, app } = exportedPage();
    expect(new Set(app.values()).size, 'the fixture: the app draws the 24 states apart').toBe(24);
    expect(receipt['states'], `the page's receipt counts 24 states: ${show(receipt, 2000)}`).toBe(24);
    expect(manifest.states.length, 'the manifest lists 24 states').toBe(24);
    const failures: string[] = [];
    const seen = new Map<string, string>();
    for (const s of manifest.states) {
      const c = comboOf(s);
      if (!c) { failures.push(`state ${s.id}'s controls ${show(s.controls)} are not a stage, an explode and a color of the walkthrough`); continue; }
      const name = comboName(c);
      if (seen.has(name)) failures.push(`states ${seen.get(name)} and ${s.id} are both ${name}`);
      seen.set(name, s.id);
      const file = join(folder, s.still);
      if (!existsSync(file)) { failures.push(`state ${s.id} (${name}): its still ${s.still} is not in the page's folder`); continue; }
      let got: string;
      try { got = rawFrameHashOf(file); } catch (e) { failures.push(`state ${s.id} (${name}): its still ${s.still} doesn't decode: ${(e as Error).message}`); continue; }
      if (got !== app.get(name)) failures.push(`state ${s.id} (${name}): its still ${s.still} decodes to raw frame hash ${got}; the app's export of that state recorded ${app.get(name)}`);
    }
    for (const c of ALL_COMBOS) if (!seen.has(comboName(c))) failures.push(`no state of the page is ${comboName(c)}`);
    none(failures, 'each of the 24 states is on the page once, its still the app\'s frame of that state');
  }, TIMEOUT);

  it(`${ID} a browser with networking off clicks every target and presses every key in every state, reaches all 24 states and makes no network request`, async () => {
    const { folder, manifest } = exportedPage();
    const url = pathToFileURL(join(folder, 'index.html')).href;
    const own = `${pathToFileURL(folder).href}/`;
    const keys = [...new Set([...CONTROL_KEYS, ...manifest.edges.flatMap((e) => (Array.isArray(e['keys']) ? e['keys'].filter((k): k is string => typeof k === 'string') : []))])];
    const browser = await Browser.offline();
    try {
      const failures: string[] = [];
      const start = await browser.load(url);
      expect(start, 'the page opens on the manifest\'s start state').toBe(manifest.start);
      const paths = new Map<string, Action[]>([[start, []]]);
      const queue = [start];
      while (queue.length > 0) {
        const state = queue.shift()!;
        const path = paths.get(state)!;
        const reach = async (): Promise<string> => { let at = await browser.load(url); for (const a of path) at = await browser.act(a); return at; };
        const here = await reach();
        if (here !== state) { failures.push(`${path.map(actionName).join(', ')} from the start lands on ${here}, not ${state} as before`); continue; }
        const targets = await browser.targets();
        const missing = TARGET_LABELS.filter((l) => !targets.some((t) => t.name === l));
        if (missing.length > 0) failures.push(`state ${state} has no target named ${missing.join(', ')}; its targets: ${targets.map((t) => t.name).join(', ')}`);
        const actions: Action[] = [...targets.map((t) => ({ click: t.id, name: t.name })), ...keys.map((key) => ({ key }))];
        for (const [k, a] of actions.entries()) {
          if (k > 0) await reach();
          const to = await browser.act(a);
          if (!paths.has(to)) { paths.set(to, [...path, a]); queue.push(to); }
        }
      }
      const ids = manifest.states.map((s) => s.id);
      for (const s of manifest.states) if (!paths.has(s.id)) failures.push(`the browser never reaches state ${s.id} (${show(s.controls)})`);
      for (const s of paths.keys()) if (!ids.includes(s)) failures.push(`the browser reaches ${s}, which the manifest doesn't list`);
      if (paths.size !== 24) failures.push(`the browser reaches ${paths.size} states, not 24`);
      const outside = browser.requests.filter((u) => !u.startsWith(own) && !u.startsWith('data:') && !u.startsWith('blob:'));
      for (const u of [...new Set(outside)]) failures.push(`the page requests ${u}, outside its own folder`);
      none(failures, `every target and key from every state, offline (${browser.requests.length} requests logged)`);
    } finally {
      await browser.close();
    }
  }, TIMEOUT);
});
