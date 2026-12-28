import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { done, isObj, openWorld, outputsOf, parse, stored, type Line, type Outcome, type World } from '../2388/helpers.ts';
import {
  REPO, TIMEOUT, arr, inconclusive, isObject, obj, present, presented, putEvidence, runShow, scenarioOf, sha256, show, str, type JsonObject, type JsonValue,
} from '../169/helpers.ts';
import { AC9, CRITERION, DOC, MOLECULE_TOOL, SCENE_TOOL, benzeneSdf, chairsDocument, chairsUsda, waterXyz } from './fixtures.ts';

const PICTURES = join(REPO, 'docs', 'evidence', '517');
const TASTE = join(REPO, 'tests', 'acceptance', '517-redraft-ac9', 'TASTE.json');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

const temps: string[] = [];
afterEach(() => { for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true }); });
function tempEvidence(): string {
  const d = mkdtempSync(join(tmpdir(), 'deep-517-evidence-'));
  temps.push(d);
  return d;
}

async function importDone(w: World, what: string, tool: string, from: string, file: string, bytes: Buffer): Promise<Outcome> {
  const path = join(w.work, file);
  writeFileSync(path, bytes);
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'run', kind: 'import', tool, params: JSON.stringify({ from }), inputs: [{ name: 'file', path }] } });
  const result: Line = isObj(reply['result']) ? reply['result'] : {};
  const text = Array.isArray(result['content']) ? String(result['content'].find((c: Line) => c?.['type'] === 'text')?.['text'] ?? '') : '';
  const value = (result['structuredContent'] ?? parse(text) ?? {}) as Line;
  const outcome: Outcome = { isError: reply['error'] !== undefined || result['isError'] === true, value, text: text || JSON.stringify(reply['error'] ?? value) };
  expect(done(outcome), `${what}: deep_job runs ${tool} on ${file} to done: ${outcome.text.slice(0, 1500)}`).toBe(true);
  return outcome;
}

function keptOutputs(w: World, o: Outcome, what: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  for (const [name, sha] of Object.entries(outputsOf(o))) {
    const bytes = stored(w, sha);
    expect(bytes, `${what}: the hub's evidence store holds the ${name} output ${sha}`).not.toBeNull();
    out.set(name, bytes!);
  }
  return out;
}

function shownFragment(bytes: Buffer | undefined, doc: string, what: string): JsonObject {
  expect(bytes, `${what}: the import wrote a fragment output`).toBeDefined();
  const fragment = obj(parse(bytes!.toString('utf8')), `${what}: the fragment output`) as JsonObject;
  const shown = JSON.parse(JSON.stringify(fragment)) as JsonObject;
  delete shown['layers'];
  for (const item of Object.values(isObject(shown['items']) ? shown['items'] : {})) if (isObject(item)) delete item['layer'];
  shown['id'] = doc;
  return shown;
}

function builtShow(): string {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const args = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
  });
  expect(r.error?.message ?? '', 'cargo runs').toBe('');
  const said = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000);
  expect(r.status, `cargo ${args.join(' ')} builds deep-show:\n${said}`).toBe(0);
  return join(TARGET, 'debug', 'deep-show');
}

function picture(bin: string, doc: string, document: JsonObject, kept: Iterable<Buffer>, what: string): Buffer {
  const evidence = tempEvidence();
  for (const bytes of kept) putEvidence(evidence, bytes);
  const r = runShow(bin, scenarioOf({ evidence, docs: [doc], calls: [present(doc, document), { call: 'eval', doc, t: 0, pixels: true }] }), `the picture of ${what}`);
  presented(r[0], what);
  const drawn = obj(r[1], `the eval of ${what}`);
  expect(drawn['outcome'], `the eval of ${what} is evaluated: ${show(drawn, 3000)}`).toBe('evaluated');
  const snapshot = obj(arr(drawn['snapshots'], `the eval of ${what}: its snapshots`)[0], `the eval of ${what}: its first snapshot`);
  const sha = str(snapshot['sha256'], `the eval of ${what}: its first snapshot's sha256`);
  return readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)));
}

function readTaste(): JsonObject | null {
  if (!existsSync(TASTE)) return null;
  let v: JsonValue;
  try { v = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
  return obj(v, 'TASTE.json');
}

describe(`${AC9} screenshots of the chairs, water and benzene imports, judged only by the recorded taste call`, () => {
  it(`${AC9} the check run imports the three instanced chairs, the XYZ water and the Kekulé benzene SDF on one hub, takes one picture of each from the renderer's own output, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE`, async () => {
    const w = await openWorld();
    if (typeof w === 'string') return expect.fail(w);
    const chairs = await importDone(w, 'the three instanced chairs', SCENE_TOOL, 'scene', 'chairs.usda', chairsUsda());
    const water = await importDone(w, 'the water molecule', MOLECULE_TOOL, 'molecule', 'water.xyz', waterXyz());
    const benzene = await importDone(w, 'the benzene molecule', MOLECULE_TOOL, 'molecule', 'benzene.sdf', benzeneSdf());
    const chairsKept = keptOutputs(w, chairs, 'the chairs');
    const waterKept = keptOutputs(w, water, 'the water');
    const benzeneKept = keptOutputs(w, benzene, 'the benzene');
    const mesh = chairsKept.get('mesh');
    expect(mesh, `the chairs: the import wrote a mesh output: ${show(chairs.value['outputs'] as JsonValue, 600)}`).toBeDefined();
    const bin = builtShow();
    const shots: Record<string, Buffer> = {
      'chairs.png': picture(bin, DOC.chairs, chairsDocument(sha256(mesh!)), [mesh!], 'the chairs'),
      'water.png': picture(bin, DOC.water, shownFragment(waterKept.get('fragment'), DOC.water, 'the water'), waterKept.values(), 'the water fragment'),
      'benzene.png': picture(bin, DOC.benzene, shownFragment(benzeneKept.get('fragment'), DOC.benzene, 'the benzene'), benzeneKept.values(), 'the benzene fragment'),
    };
    mkdirSync(PICTURES, { recursive: true });
    const files: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(shots)) {
      writeFileSync(join(PICTURES, name), bytes);
      files[name] = sha256(bytes);
    }
    const listed = Object.entries(files).map(([f, h]) => `  docs/evidence/517/${f}  ${h}`).join('\n');
    const taste = readTaste();
    if (!taste) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the call in tests/acceptance/517-redraft-ac9/TASTE.json (README: The taste call)`);
    expect(taste['issue'], 'TASTE.json: issue').toBe(517);
    expect(taste['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    const recorded = isObject(taste['screenshots']) ? taste['screenshots'] : {};
    if (JSON.stringify(Object.entries(recorded).sort()) !== JSON.stringify(Object.entries(files).sort())) inconclusive(`the recorded call is on other pictures (${show(recorded)}) than this run's:\n${listed}`);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(taste['verdict']);
    expect(taste['verdict'], `the recorded taste call says they look wrong: ${String(taste['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
