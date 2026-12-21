import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FAITHFUL, importsIn, installImporter, requestsSent } from '../../141/helpers.ts';
import { CAMERA, exportReplies, markBox, receiptOf, sceneOf } from '../../434/export/helpers.ts';
import {
  AC, TIMEOUT, askLane, asksOf, brief, checkOf, deepShow, emptyRunner, fileFor, importFixture, isObject, laneOf, outputsFor, removeTemps, said,
  shippedProfiles, tempDir, waitsOnYou, writesGltf, type JsonObject, type JsonValue, type Profile,
} from './helpers.ts';

afterAll(removeTemps);

interface Shipped { dir: string; profiles: Profile[]; reply: JsonObject; receipt: JsonObject; fbx: string[] }
let shipped: Shipped;
beforeAll(() => {
  const bin = deepShow();
  const profiles = shippedProfiles(bin);
  const dir = tempDir();
  const outputs: JsonObject = {
    ...outputsFor(dir, profiles),
    ...Object.fromEntries(profiles.filter((p) => !writesGltf(p)).map((p) => [p.name, { profile: p.name, file: join(dir, `${p.name}.fbx`) }])),
    asked_fbx: { profile: profiles[0]!.name, file: join(dir, 'asked.fbx'), format: 'fbx' },
  };
  const doc = sceneOf('box-436', { cam: CAMERA, box: markBox([1, 1, 1], [0, 0.5, 0]) });
  const [reply] = exportReplies(bin, tempDir(), doc, [{ out: join(dir, 'box.glb'), gltf: { keep: { ids: 'extras' }, outputs } }]);
  const fbx = [...profiles.filter((p) => !writesGltf(p)).map((p) => p.name), 'asked_fbx'];
  shipped = { dir, profiles, reply: reply!, receipt: receiptOf(reply!, 'the box exported for every shipped profile and one FBX output'), fbx };
}, 7_200_000);

const definitionAsks = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['asks']) ? reply['asks'].filter(isObject) : []).filter((a) => a['kind'] === 'definition');
const asksFor = (reply: JsonObject, output: string): JsonObject[] => definitionAsks(reply).filter((a) => a['output'] === output);

describe(`${AC[7]} paid and signed-in import checks and FBX wait on your decision`, () => {
  it(`${AC[7]} exporting for every shipped profile and one FBX output writes no FBX and runs no paid or signed-in import check: each waits as one question in the asset's definition of done`, () => {
    const waiting = shipped.profiles.filter(waitsOnYou);
    expect(waiting.map((p) => p.name), `some shipped profile's import check needs a paid seat, an account or a signed-in install: ${shipped.profiles.map((p) => `${p.name} ${JSON.stringify(p.value['check'])}`).join('; ')}`).not.toEqual([]);
    for (const p of waiting) {
      const out = isObject(shipped.receipt['outputs']) ? shipped.receipt['outputs'][p.name] : undefined;
      expect(isObject(out) ? out['import'] ?? null : null, `${p.name}'s import check (${checkOf(p).tool}) didn't run: ${brief(out as JsonValue)}`).toBeNull();
      const asked = asksFor(shipped.reply, p.name);
      expect(asked.length, `${p.name}'s ${checkOf(p).tool} check waits as one question in the definition of done: ${brief(shipped.reply['asks'] ?? null, 2000)}`).toBe(1);
      expect(JSON.stringify(asked[0]), `the question names the tool ${checkOf(p).tool}`).toContain(checkOf(p).tool);
    }
    const files = isObject(shipped.receipt['files']) ? Object.keys(shipped.receipt['files']) : [];
    for (const name of shipped.fbx) {
      expect(existsSync(join(shipped.dir, name === 'asked_fbx' ? 'asked.fbx' : `${name}.fbx`)), `no FBX is written for ${name} before you decide it`).toBe(false);
      expect(asksFor(shipped.reply, name).length, `the FBX for ${name} waits as one question in the definition of done: ${brief(shipped.reply['asks'] ?? null, 2000)}`).toBe(1);
    }
    expect(files.filter((f) => f.endsWith('.fbx')), 'receipt.files names no FBX').toEqual([]);
  }, TIMEOUT);

  it(`${AC[7]} a paid or signed-in profile's import check never runs in the free importer: through a private runner without its tool, and with no runner at all, the lane answers BLOCKED with an unblock ask naming what is missing`, () => {
    const waiting = shipped.profiles.filter((p) => waitsOnYou(p) && writesGltf(p));
    expect(waiting.length, 'some shipped profile writes glTF for an importer that needs a paid seat, an account or a signed-in install').toBeGreaterThan(0);
    const fixtures = waiting.map((p) => importFixture(`436/paid/${p.name}`, fileFor(shipped.dir, p), p.name));
    const names = fixtures.map((f) => String(f['name']));
    const free = join(tempDir(), 'bin', 'importer');
    installImporter(free, FAITHFUL);
    const lane = laneOf(fixtures, free);

    const toolless = askLane(lane, names, { DEEP_PRIVATE_RUNNER: emptyRunner(lane.dir) });
    for (const [i, r] of toolless.entries()) expect(r['verdict'], `${names[i]} through a private runner that lacks its tool: ${said(r)}`).toBe('BLOCKED');
    const toolAsks = JSON.stringify(asksOf(toolless));
    for (const p of waiting) expect(toolAsks, `an unblock ask names ${checkOf(p).tool}, the tool the runner lacks`).toContain(checkOf(p).tool);

    const nowhere = join(lane.dir, 'no-private-runner');
    const runnerless = askLane(lane, names, { DEEP_PRIVATE_RUNNER: nowhere });
    for (const [i, r] of runnerless.entries()) expect(r['verdict'], `${names[i]} with no private runner: ${said(r)}`).toBe('BLOCKED');
    const runnerAsks = asksOf(runnerless);
    expect(runnerAsks.length, `one unblock ask for the missing runner: ${brief(runnerAsks as JsonValue, 1500)}`).toBe(1);
    expect(JSON.stringify(runnerAsks[0]), 'the ask names the private runner it needs').toMatch(/no-private-runner|DEEP_PRIVATE_RUNNER/);

    expect(importsIn(requestsSent(free)).length, 'the free importer is never asked to import a paid or signed-in profile\'s file').toBe(0);
  }, TIMEOUT);
});
