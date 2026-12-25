import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const LANE = join(REPO, 'scripts', 'import-lane.mjs');
const LANE_READS = 'target/debug/deep-show';
const IMPORTER = 'stub-importer';
const FIXTURE = 'parity/io/import-settings.scene';
const LANE_ENDS_WITHIN = 300_000;
const TEST_LIMIT = 420_000;
const IMPORT_WORD = /(?<![\w-])import(?![\w-])/;

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

function laneDeepShow(): string {
  const dir = process.env['CARGO_TARGET_DIR'];
  return dir ? join(dir, 'debug', 'deep-show') : join(REPO, LANE_READS);
}

function stubSource(pidFile: string, asked: string): string {
  return [
    `#!${process.execPath}`,
    `const { appendFileSync, writeFileSync } = require('node:fs');`,
    `const { createInterface } = require('node:readline');`,
    `writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));`,
    `createInterface({ input: process.stdin }).on('line', (line) => {`,
    `  let request = {};`,
    `  try { request = JSON.parse(line); } catch { return; }`,
    `  appendFileSync(${JSON.stringify(asked)}, String(request.op) + '\\n');`,
    `  if (request.op === 'import') return;`,
    `  const reply = request.op === 'describe' ? { importer: { name: ${JSON.stringify(IMPORTER)}, version: '1.0' }, runner: ${JSON.stringify(IMPORTER)}, options: [] } : { ok: true };`,
    `  process.stdout.write(JSON.stringify(reply) + '\\n');`,
    `});`,
    `setInterval(() => {}, 3_600_000);`,
    '',
  ].join('\n');
}

function alive(pid: number): boolean {
  const ps = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
  const stat = (ps.stdout ?? '').trim();
  return stat !== '' && !stat.startsWith('Z');
}

function readPid(file: string): number | null {
  if (!existsSync(file)) return null;
  const pid = Number(readFileSync(file, 'utf8').trim());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

it('#6241.d8f36a19 an importer that answers describe and never answers import reads BLOCKED naming it and import, and has ended when the lane exits', async () => {
  if (!existsSync(laneDeepShow())) throw Error(`BLOCKED: the import lane reads deep-show at ${LANE_READS} and finds none; build it with cargo build --locked -p deep-show --bin deep-show; this is not a pass`);
  const world = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6241-')));
  const pidFile = join(world, 'importer.pid');
  const asked = join(world, 'asked.log');
  const importer = join(world, IMPORTER);
  writeFileSync(importer, stubSource(pidFile, asked));
  chmodSync(importer, 0o755);
  const gltf = join(world, 'import-settings.json');
  copyFileSync(join(REPO, 'parity', 'io', 'import-settings.json'), gltf);
  writeFileSync(join(world, 'import-settings.import.json'), '{}');
  const suite = join(world, 'suite.json');
  writeFileSync(suite, JSON.stringify({
    lanes: { import: { runner: ['node', 'scripts/import-lane.mjs'], importer } },
    fixtures: [{ name: FIXTURE, lanes: ['import'], backends: [], owner: 'you', gltf, comparisons: ['counts'], twins: [] }],
    waivers: [], expected_failures: [],
  }));
  const store = join(world, 'store');
  mkdirSync(store);
  const request = { lane: 'import', fixture: FIXTURE, twin: null, suite, store, commit: 'a'.repeat(40), planted: null, base: null };

  const lane = spawn(process.execPath, [LANE], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  lane.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
  lane.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  lane.stdin.on('error', () => {});
  lane.stdin.end(`${JSON.stringify(request)}\n`);
  let timer: NodeJS.Timeout | undefined;
  try {
    const ended = await new Promise<boolean>((done) => {
      timer = setTimeout(() => done(false), LANE_ENDS_WITHIN); // deadline: bounds the wait for the lane to end, so a lane that never ends fails here at its assertion
      lane.on('close', () => done(true));
    });
    clearTimeout(timer);
    const pid = readPid(pidFile);
    const ops = existsSync(asked) ? readFileSync(asked, 'utf8').split('\n').filter(Boolean) : [];
    expect(ended, `the import lane ends within ${LANE_ENDS_WITHIN / 1000} s of an importer that never answers import; the importer was asked ${JSON.stringify(ops)}, the lane said: ${stdout.slice(-1500)} ${stderr.slice(-1500)}`).toBe(true);
    expect(pid, 'the stub importer was started and wrote its PID').not.toBeNull();
    expect(ops.slice(0, 1), 'the lane asks the importer describe first').toEqual(['describe']);
    expect(ops, 'the lane asks the importer to import the fixture').toContain('import');
    expect(alive(pid!), `the importer's process ${String(pid)} has ended when the lane exits`).toBe(false);
    const lines = stdout.split('\n').filter((line) => line.trim());
    expect(lines.length, `the lane answers its one request with one line; stderr: ${stderr.slice(-1500)}`).toBe(1);
    const answer = JSON.parse(lines[0]!) as JsonObject;
    expect(answer['verdict'], `the answer: ${lines[0]!.slice(0, 2000)}`).toBe('BLOCKED');
    const reason = String(answer['reason'] ?? '');
    expect(reason, 'the BLOCKED reason names the importer').toContain(IMPORTER);
    expect(reason, 'the BLOCKED reason names the request it did not answer, import').toMatch(IMPORT_WORD);
  } finally {
    clearTimeout(timer);
    if (lane.exitCode === null && lane.signalCode === null) lane.kill('SIGKILL');
    const pid = readPid(pidFile);
    if (pid !== null && alive(pid)) {
      try { process.kill(pid, 'SIGKILL'); } catch {}
    }
    rmSync(world, { recursive: true, force: true });
  }
}, TEST_LIMIT); // deadline: the test's own limit, above the lane's bound so a lane that never ends fails at its assertion
