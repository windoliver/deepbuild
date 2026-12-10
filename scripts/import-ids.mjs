import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const CORPUS_FILE = 'scripts/import-ids.json';
const CORPUS = JSON.parse(readFileSync(new URL('./import-ids.json', import.meta.url), 'utf8'));
const CACHE = join(homedir(), '.cache', 'deepbuild-acceptance', 'khronos');
const SHOWN_CACHE = '~/.cache/deepbuild-acceptance/khronos';
const USAGE = 'usage: node scripts/import-ids.mjs record --gpu <deep-gpu> --out <file.json> [--planted <name>]\n'
  + '       node scripts/import-ids.mjs diff --previous <file.json> --gpu <deep-gpu> [--planted <name>] [--break <file.json>]';
const OPTIONS = {
  record: { gpu: { type: 'string' }, out: { type: 'string' }, planted: { type: 'string' } },
  diff: { previous: { type: 'string' }, gpu: { type: 'string' }, planted: { type: 'string' }, break: { type: 'string' } },
};
const NEEDED = { record: ['gpu', 'out'], diff: ['previous', 'gpu'] };

class Ended extends Error {
  constructor(state, message, code) {
    super(message);
    this.state = state;
    this.code = code;
  }
}
const blocked = (message) => new Ended('BLOCKED', message, 3);
const failed = (message) => new Ended('FAIL', message, 1);
const say = (line) => process.stderr.write(`${line}\n`);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function cached({ path, sha256: pin, size }) {
  const file = join(CACHE, pin);
  if (existsSync(file) && sha256(readFileSync(file)) === pin) return file;
  const url = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/${CORPUS.commit}/${path}`;
  let bytes;
  try {
    const response = await fetch(url);
    if (!response.ok) throw blocked(`fetching ${path} at ${CORPUS.commit.slice(0, 10)} answered HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    if (error instanceof Ended) throw error;
    throw blocked(`${path} isn't in ${SHOWN_CACHE} and the network is unreachable (${error.cause?.code ?? error.message}); run once with the network, or place the file at ${SHOWN_CACHE}/${pin}`);
  }
  if (bytes.length !== size || sha256(bytes) !== pin) throw failed(`${url} gave ${bytes.length} bytes that hash to ${sha256(bytes)}, not ${CORPUS_FILE}'s pinned ${size} bytes that hash to ${pin}`);
  mkdirSync(CACHE, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, file);
  return file;
}

function probed(gpu, files, planted) {
  const out = mkdtempSync(join(tmpdir(), 'import-ids-'));
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  try {
    const run = spawnSync(gpu, args, { input: `${JSON.stringify({ out, calls: [{ call: 'probe', files }] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (run.error) throw blocked(`${gpu} can't run: ${run.error.message}`);
    const line = run.stdout.split('\n').find(Boolean) ?? '';
    let answer;
    try { answer = JSON.parse(line); } catch { answer = null; }
    const probes = answer?.ok === true ? answer.replies?.[0]?.probes : undefined;
    if (run.status !== 0 || !Array.isArray(probes) || probes.length !== Object.keys(files).length) {
      throw failed(`deep-gpu ${args.join(' ')} exited ${run.signal ?? run.status} and its probe call answered no probe for each of the ${Object.keys(files).length} files: ${(line || run.stderr).slice(0, 2000)}`);
    }
    return probes;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

async function probeCorpus(gpu, planted) {
  const files = {};
  for (const sample of CORPUS.samples) files[sample.sha256] = await cached(sample);
  return probed(gpu, files, planted);
}

const keysSorted = (key, value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : value);
const same = (a, b) => JSON.stringify(a, keysSorted) === JSON.stringify(b, keysSorted);

function nodesOf(report) {
  const mesh = report?.probe?.mesh;
  const instances = new Map((mesh?.instances ?? []).map(({ node, ...rows }) => [node, rows]));
  return new Map((mesh?.ids ?? []).map(({ id, node, ...held }) => [node, { id, held: { ...held, instances: instances.get(id) ?? null } }]));
}

function heldBeyondNodes(report) {
  const { probe, ...rest } = report ?? {};
  const { ids, instances, ...mesh } = probe?.mesh ?? {};
  return { ...rest, ...Object.fromEntries(Object.entries(mesh).map(([key, value]) => [`probe.mesh.${key}`, value])) };
}

function changesOf(asset, before, now) {
  const found = [];
  const [was, is] = [nodesOf(before), nodesOf(now)];
  for (const node of new Set([...was.keys(), ...is.keys()])) {
    const [a, b] = [was.get(node), is.get(node)];
    const what = !a ? ['added'] : !b ? ['removed'] : [
      ...(a.id === b.id ? [] : ['id']),
      ...Object.keys({ ...a.held, ...b.held }).filter((key) => !same(a.held[key], b.held[key])),
    ];
    if (what.length) found.push({ asset, id: a?.id ?? null, now: b?.id ?? null, what });
  }
  const [heldBefore, heldNow] = [heldBeyondNodes(before), heldBeyondNodes(now)];
  const what = Object.keys({ ...heldBefore, ...heldNow }).filter((key) => !same(heldBefore[key], heldNow[key]));
  if (what.length) found.push({ asset, id: '', now: '', what });
  return found;
}

function readJson(path, what) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw blocked(`${what} ${path} can't be read: ${error.code ?? error.message}`);
  }
}

function reviewedBreaks(path) {
  const file = readJson(path, 'the break file');
  const listed = Array.isArray(file?.breaks) && file.breaks.every((b) => typeof b?.asset === 'string' && (typeof b.id === 'string' || b.id === null) && (typeof b.now === 'string' || b.now === null));
  if (typeof file?.reviewed !== 'string' || !file.reviewed.trim() || !listed) {
    throw failed(`the break file ${path} isn't {reviewed: "<who>", breaks: [{asset, id, now}]} with a reviewer named, so it passes no change`);
  }
  return file;
}

const breakKey = ({ asset, id, now }) => JSON.stringify([asset, id, now]);

async function record({ gpu, out, planted }) {
  const reports = await probeCorpus(gpu, planted);
  writeFileSync(out, `{"assets": [\n${reports.map((report) => JSON.stringify(report)).join(',\n')}\n]}\n`);
  const ids = reports.reduce((n, report) => n + nodesOf(report).size, 0);
  say(`PASS import ids: recorded ${ids} import IDs and the probe results of ${CORPUS.samples.length} assets in ${out}`);
  return 0;
}

async function diff({ previous, gpu, planted, break: breakFile }) {
  const before = readJson(previous, 'the recorded import IDs')?.assets;
  if (!Array.isArray(before)) throw blocked(`the recorded import IDs ${previous} aren't {assets: [<a probe entry for each asset>]}`);
  const reviewed = breakFile ? reviewedBreaks(breakFile) : null;
  const probes = await probeCorpus(gpu, planted);
  const now = new Map(CORPUS.samples.map(({ sha256: asset }, i) => [asset, probes[i]]));
  const changes = before.flatMap((report) => changesOf(report?.sha256, report, now.get(report?.sha256)));
  if (!changes.length) {
    say(`PASS import ids: the ${before.length} recorded assets import to the IDs and probe results ${previous} holds`);
    return 0;
  }
  const listed = new Set((reviewed?.breaks ?? []).map(breakKey));
  const changed = new Set(changes.map(breakKey));
  const unlisted = changes.filter((change) => !listed.has(breakKey(change)));
  const stale = (reviewed?.breaks ?? []).filter((entry) => !changed.has(breakKey(entry)));
  for (const change of unlisted) console.log(JSON.stringify(change));
  for (const entry of stale) say(`the break file lists ${JSON.stringify({ asset: entry.asset, id: entry.id, now: entry.now })}, which is no change of this diff`);
  if (!unlisted.length && !stale.length) {
    say(`PASS import ids: ${changes.length} changes against ${previous}, each listed in ${breakFile}, reviewed by ${reviewed.reviewed}`);
    return 0;
  }
  const why = reviewed ? `${breakFile} leaves ${unlisted.length} of them out and lists ${stale.length} that aren't changes` : 'no reviewed break file lists them';
  say(`FAIL import ids: ${changes.length} import IDs or probe results differ from ${previous}, and ${why}`);
  say('  Fix: Undo the importer change each line above names, or, when it is meant, pass a break file {reviewed: "<who>", breaks: [{asset, id, now}, …]} listing exactly the lines above.');
  return 1;
}

async function main(argv) {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(OPTIONS, command ?? '')) throw new Ended('INVALID', `no command ${command ?? ''}\n${USAGE}`, 2);
  let values;
  try {
    ({ values } = parseArgs({ args: rest, options: OPTIONS[command], strict: true, allowPositionals: false }));
  } catch (error) {
    throw new Ended('INVALID', `${error.message}\n${USAGE}`, 2);
  }
  const missing = NEEDED[command].filter((name) => !values[name]);
  if (missing.length) throw new Ended('INVALID', `${command} needs ${missing.map((name) => `--${name}`).join(' and ')}\n${USAGE}`, 2);
  return command === 'record' ? record(values) : diff(values);
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Ended)) throw error;
  say(`${error.state} import ids: ${error.message}`);
  process.exitCode = error.code;
}
