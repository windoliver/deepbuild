import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AC, GROWTH, MIX_AT, NETWORK, NETWORK_AT, PETERSEN, REPO, SEED, TIMEOUT, apng, appearOf, brief, centre, docId, evalAt, film, fl, graphItem, inconclusive, inked, isObject,
  keyed, levels, lines, memoryOf, obj, pinned, placed, present, presented, readPng, run, scenario, sha256, useBins, useFolders, useShow, viewDoc,
  type JsonObject, type JsonValue, type Places, type Point,
} from './helpers.ts';

const show = useShow();
const render = useBins(['deep-canvas-render']);
const folder = useFolders();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '227');
const TASTE = join(HERE, 'TASTE.json');
const DOC = docId(8);
const FPS = 20;
const SECONDS = 9;
const MARGIN = 40;
const STILLS = ['petersen-circular.png', 'petersen-force.png'] as const;
const GLIDES: [string, number][] = [['glide-25.png', 6.5], ['glide-50.png', 7], ['glide-75.png', 7.5]];
const NAMES = [...STILLS, ...GLIDES.map(([name]) => name), 'glide.apng'];

function still(id: string, title: string, places: Places): JsonObject {
  const boxes = Object.values(places);
  const size: [number, number] = [Math.ceil(Math.max(...boxes.map((b) => b[0] + b[2]))) + 2 * MARGIN, Math.ceil(Math.max(...boxes.map((b) => b[1] + b[3]))) + 2 * MARGIN];
  return viewDoc(id, title, size, PETERSEN, { layout: { algo: 'pinned', seed: SEED }, memory: memoryOf(places), route: { mode: 'straight' } }, { pos: [MARGIN, MARGIN] });
}
function growthThenGlide(ringed: Places): JsonObject {
  const at = PETERSEN.nodes.map((n) => centre(ringed[n.id]!, n));
  const middle: Point = [at.reduce((s, p) => s + p[0], 0) / at.length, at.reduce((s, p) => s + p[1], 0) / at.length];
  const later = GROWTH.slice(1);
  return viewDoc('growth-then-glide', 'A graph that grows node by node, then re-lays itself circular', [520, 340], PETERSEN,
    { layouts: { a: pinned(memoryOf(levels(middle[0], middle[1]))), b: pinned(memoryOf(ringed)) }, layout: { mix: { from: 'a', to: 'b', at: 0 } } },
    {
      columns: Object.fromEntries(later.map((id) => [id, { appear: 0 }])),
      channels: {
        ...Object.fromEntries(later.map((id, k) => [`enter_${id}`, keyed(appearOf(PETERSEN, id), [[0, 0, 'hold'], [0.5 * (k + 1), 0, 'linear'], [0.5 * (k + 1) + 0.25, 1, 'hold']])])),
        glide: keyed(MIX_AT, [[0, 0, 'hold'], [6, 0, 'linear'], [8, 1, 'hold']]),
      },
      span: SECONDS, pos: [260 - middle[0], 170 - middle[1]],
    });
}

describe(`${AC[8]} the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[8]} the run draws the Petersen graph in circular and force layouts and a graph gliding between two layouts from the canvas's own frames, records the glide, and the call recorded on exactly those says they look right`, () => {
    const readers = readdirSync(HERE).filter((f) => f.endsWith('.ts') && f !== 'taste.test.ts').filter((f) => /TASTE\.json|acceptance', '227'|\.png|\.apng/.test(readFileSync(join(HERE, f), 'utf8')));
    expect(readers, 'no other test of this suite reads a picture or the taste call').toEqual([]);

    const laid = film('The Petersen graph on a ring and by its springs', [graphItem('ring', PETERSEN, { algo: 'circular', seed: SEED }), graphItem('springs', PETERSEN, { algo: 'force', seed: SEED })], { packs: [NETWORK_AT] });
    const [shown, frame] = run(show(), scenario(folder(), [present(DOC, laid), evalAt(DOC, 0, ['ring', 'springs'])], { packs: [NETWORK] }));
    presented(shown!, 'the Petersen graph laid out circular and force');
    const ringed = placed(frame!, 'ring', PETERSEN, 'the Petersen graph laid out circular');
    const sprung = placed(frame!, 'springs', PETERSEN, 'the Petersen graph laid out force');

    const dir = folder();
    const stills = [still('petersen-circular', 'The Petersen graph on a ring', ringed), still('petersen-force', 'The Petersen graph by its springs', sprung)];
    const moving = growthThenGlide(ringed);
    const count = FPS * SECONDS + 1;
    const requests = [
      ...stills.map((doc, k) => ({ out: join(dir, STILLS[k]!), doc, look: 'clean', t: 0 })),
      ...Array.from({ length: count }, (_, k) => ({ out: join(dir, `frame-${k}.png`), doc: moving, look: 'clean', t: fl(k / FPS) })),
    ];
    lines(render('deep-canvas-render'), ['raster'], requests).forEach((answer, k) => {
      expect(answer['ok'], `the canvas draws ${requests[k]!.out.split('/').pop()}: ${brief(answer, 800)}`).toBe(true);
      const image = readPng(requests[k]!.out);
      expect([image.width, image.height], `${requests[k]!.out.split('/').pop()} is its document's size`).toEqual(requests[k]!.doc['size']);
      expect(inked(image), `${requests[k]!.out.split('/').pop()} carries ink beside its ground`).toBeGreaterThan(0);
    });
    const frames = Array.from({ length: count }, (_, k) => readFileSync(join(dir, `frame-${k}.png`)));
    const files: Record<string, Buffer> = {
      ...Object.fromEntries(STILLS.map((name) => [name, readFileSync(join(dir, name))])),
      ...Object.fromEntries(GLIDES.map(([name, at]) => [name, frames[Math.round(at * FPS)]!])),
      'glide.apng': apng(frames, 1000 / FPS),
    };
    rmSync(SHOTS, { recursive: true, force: true });
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const name of NAMES) { writeFileSync(join(SHOTS, name), files[name]!); hashes[name] = sha256(files[name]!); }
    const listed = NAMES.map((name) => `  ${join('target', 'acceptance', '227', name)}  ${hashes[name]}`).join('\n');
    console.log(`${AC[8]}: written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner in the session\n${listed}\nand record the answer in tests/acceptance/227/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([227, AC[8]]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const [who, when] = [call['who'], call['when']];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${brief(when)}`).toBe(true);
    expect(isObject(call['screenshots']), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = call['screenshots'] as JsonObject;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the five screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${brief(recorded[name])}, drawn ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC[8]}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  }, TIMEOUT);
});
