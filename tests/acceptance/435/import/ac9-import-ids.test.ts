import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, failsNaming, none, useDir, useGpu } from '../../423/helpers.ts';
import { DOOR_IDS, doorsGlb } from './fixtures.ts';
import { AC, TIMEOUT, admittedMesh, arr, idsOf, obj, probeCall, probedOf, putFile, runGpu, str, type JsonValue, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function doorFailures(planted?: Planted): string[] {
  const file = putFile(dir(), doorsGlb());
  const first = runGpu(gpu(), dir(), [probeCall({ [file.sha]: file.path }), probeCall({ [file.sha]: file.path })], planted).replies;
  const second = runGpu(gpu(), dir(), [probeCall({ [file.sha]: file.path })], planted).replies;
  const imports = [...first, ...second].map((r, n) => idsOf(admittedMesh(probedOf(r, [file.sha], `import ${n + 1}`).entries[0]!, `import ${n + 1}`), `import ${n + 1}`));
  const failures: string[] = [];
  for (const [node, want] of Object.entries(DOOR_IDS)) {
    const got = imports[0]!.find((r) => r.node === Number(node))?.id;
    if (got !== want) failures.push(`node ${node} imports as ${JSON.stringify(got)}, not ${want}`);
  }
  const ids = imports[0]!.map((r) => r.id);
  for (const id of new Set(ids)) if (ids.filter((x) => x === id).length > 1) failures.push(`two nodes share the import ID ${id}`);
  imports.slice(1).forEach((again, n) => {
    if (JSON.stringify(again.map((r) => [r.node, r.id])) !== JSON.stringify(imports[0]!.map((r) => [r.node, r.id]))) failures.push(`import ${n + 2} gives other IDs than the first: ${JSON.stringify(again.map((r) => r.id))}`);
  });
  return failures;
}

interface Ran { code: number | null; stdout: string; stderr: string }
function importIds(args: string[]): Ran {
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'import-ids.mjs'), ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  return { code: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}
const told = (r: Ran): string => `exit ${r.code}; stdout ${r.stdout.slice(0, 1500)}; stderr ${r.stderr.slice(-1500)}`;

interface Recorded { asset: string; node: number; id: string }
function recorded(path: string): Recorded[] {
  expect(existsSync(path), `import-ids.mjs record wrote ${path}`).toBe(true);
  const json = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, 'the record');
  return arr(json['assets'], 'the record: assets').flatMap((a, i) => {
    const entry = obj(a, `assets[${i}]`);
    const asset = str(entry['sha256'], `assets[${i}].sha256`);
    return idsOf(admittedMesh(entry, `assets[${i}]`), `assets[${i}]`).map((r) => ({ asset, node: r.node, id: r.id }));
  });
}

describe(`${AC[9]} import IDs are unique and kept, and the preflight diffs a pinned corpus's import IDs`, () => {
  it(`${AC[9]} two sibling doors and an unnamed sibling import with three distinct IDs, the same on every import`, () => {
    none(doorFailures(), 'the doors import as gate/door~0, gate/door~1 and gate/~0 every time');
  }, TIMEOUT);

  it(`${AC[9]} the preflight's diff lists a planted rename of one path segment, naming the asset and the ID, and passes it only with a reviewed break file`, () => {
    const previous = join(dir(), 'previous.json');
    const now = join(dir(), 'now.json');
    const before = importIds(['record', '--gpu', gpu(), '--out', previous]);
    expect(before.code, `import-ids.mjs record of the pinned corpus exits 0: ${told(before)}`).toBe(0);
    const renamed = importIds(['record', '--gpu', gpu(), '--out', now, '--planted', 'renames_segment']);
    expect(renamed.code, `import-ids.mjs record under renames_segment exits 0: ${told(renamed)}`).toBe(0);
    const was = recorded(previous);
    const is = recorded(now);
    expect(was.length, 'the pinned corpus holds import IDs').toBeGreaterThan(0);
    const breaks = was.flatMap((w) => { const n = is.find((r) => r.asset === w.asset && r.node === w.node); return n && n.id === w.id ? [] : [{ asset: w.asset, id: w.id, now: n ? n.id : null }]; });
    expect(breaks.length, 'the planted rename changes import IDs in the corpus').toBeGreaterThan(0);

    const same = importIds(['diff', '--previous', previous, '--gpu', gpu()]);
    expect(same.code, `the diff of an unchanged importer passes: ${told(same)}`).toBe(0);

    const listed = importIds(['diff', '--previous', previous, '--gpu', gpu(), '--planted', 'renames_segment']);
    expect(listed.code, `the diff of the planted rename fails without a break file: ${told(listed)}`).toBe(1);
    const lines = listed.stdout.split('\n').filter((l) => l.trim() !== '');
    for (const b of breaks) expect(lines.some((l) => l.includes(b.asset) && l.includes(b.id)), `a line names asset ${b.asset} and ID ${b.id}`).toBe(true);
    expect(lines.length, 'one line per change').toBe(breaks.length);

    const reviewed = join(dir(), 'break.json');
    writeFileSync(reviewed, JSON.stringify({ reviewed: 'the owner', breaks }));
    const passed = importIds(['diff', '--previous', previous, '--gpu', gpu(), '--planted', 'renames_segment', '--break', reviewed]);
    expect(passed.code, `the diff passes with a break file listing exactly those changes: ${told(passed)}`).toBe(0);

    const short = join(dir(), 'short-break.json');
    writeFileSync(short, JSON.stringify({ reviewed: 'the owner', breaks: breaks.slice(1) }));
    const missing = importIds(['diff', '--previous', previous, '--gpu', gpu(), '--planted', 'renames_segment', '--break', short]);
    expect(missing.code, `the diff fails with a break file that leaves out ${breaks[0]!.asset} ${breaks[0]!.id}: ${told(missing)}`).toBe(1);
  }, TIMEOUT);

  it(`${AC[9]} a planted importer that joins duplicate names with no index fails, naming the node`, () => {
    failsNaming(doorFailures('duplicate_names_joined'), ['gate/door~0'], 'the doors under duplicate_names_joined');
  }, TIMEOUT);
});
