import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CROSS_MACHINE_ASK, INSTALLED_GALLERY, REPO, blocked, corpusRun, examplesOf, galleryOfOne, ladderOf, logicCalls, none, obj, runFor, show, str,
  useTemp, type JsonObject, type JsonValue,
} from '../helpers.ts';
import { firstTwelveFailures } from '../judges.ts';
import { pieceWithFloorPathsOf } from './helpers.ts';

const temp = useTemp();
const LANE_DEADLINE_MS = 3_300_000;

describe('Scope: logic.determinism\'s cross_machine mode, run by the linux/amd64 container lane', () => {
  it('Scope: the linux/amd64 container lane (#1983) runs cross_machine: each example\'s golden, recorded on this machine, replays there with a PASS record on the other architecture, and its run and its row then list cross_machine as passed', () => {
    const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery');
    none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
    const ran = corpusRun({}, {}, 'the installed ladder');

    const unblock = `the one ask is ${CROSS_MACHINE_ASK}'s`;
    if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`cross_machine has not run: the container lane of #1983 runs on the reference Mac (macOS arm64), and this is ${process.platform} ${process.arch}; ${unblock}: run this file there`);
    const pin = obj(JSON.parse(readFileSync(join(REPO, 'scripts', 'lane-x86.json'), 'utf8')) as JsonValue, 'scripts/lane-x86.json');
    const image = `${str(pin['image'], 'the lane\'s image')}@${str(pin['digest'], 'the lane\'s digest')}`;
    const runtime = spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], { encoding: 'utf8' });
    if (runtime.error || runtime.status !== 0) blocked(`cross_machine has not run: no container runtime answers docker here; ${unblock}: start the runtime, then docker pull --platform linux/amd64 ${image}`);
    const held = spawnSync('docker', ['image', 'inspect', image], { encoding: 'utf8' });
    if (held.status !== 0) blocked(`cross_machine has not run: the runtime holds no image ${image}; ${unblock}: docker pull --platform linux/amd64 ${image}`);

    const home = temp('lane-home');
    const env: NodeJS.ProcessEnv = {
      ...process.env, HOME: home,
      DOCKER_CONFIG: process.env['DOCKER_CONFIG'] ?? join(homedir(), '.docker'),
      CARGO_HOME: process.env['CARGO_HOME'] ?? join(homedir(), '.cargo'),
      RUSTUP_HOME: process.env['RUSTUP_HOME'] ?? join(homedir(), '.rustup'),
    };
    const lanes = join(home, '.deepbuild', 'lanes');
    const failures: string[] = [];
    for (const example of examples) {
      const track = runFor(ran, example, 'the installed ladder').bot.track;
      const piece = pieceWithFloorPathsOf(example);
      const [recorded] = logicCalls([{ call: 'golden', piece, track, steps: example.steps }], null, `${example.name}'s golden, recorded on this machine`);
      expect(recorded!['ok'], `the logic module records ${example.name}'s golden: ${show(recorded, 600)}`).toBe(true);
      const golden = obj(recorded!['golden'], `${example.name}'s golden`);
      const call: JsonObject = { call: 'golden_verify', piece, track, steps: example.steps, golden };
      const lane = spawnSync(process.execPath, ['scripts/lane-x86.mjs'], { cwd: REPO, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: LANE_DEADLINE_MS, killSignal: 'SIGKILL', env });
      expect(lane.error?.message ?? '', `the lane ran for ${example.name}`).toBe('');
      const records = existsSync(lanes) ? readdirSync(lanes).filter((file) => file.endsWith('-x86_64.json')) : [];
      expect(records.length, `the lane leaves one record of its tree: ${show(records)}; its output: ${(lane.stdout ?? '').slice(-600)} ${(lane.stderr ?? '').slice(-600)}`).toBe(1);
      const record = obj(JSON.parse(readFileSync(join(lanes, records[0]!), 'utf8')) as JsonValue, `the lane's record for ${example.name}`);
      if (record['state'] === 'BLOCKED') blocked(`cross_machine has not run for ${example.name}: the lane's record is BLOCKED (${show(record['ask'] ?? null, 400)}); ${unblock}`);
      const machine = obj(record['recording_machine'], 'the record\'s recording_machine');
      if (record['state'] !== 'PASS' || record['lane_arch'] === machine['arch'] || record['network'] !== 'none') {
        failures.push(`${example.name}: the lane's record reads ${show(record['state'])} on ${show(record['lane_arch'])} against ${show(machine['arch'])}, network ${show(record['network'])}: ${show(record['report'] ?? null, 400)}`);
        continue;
      }
      const one = galleryOfOne(temp('one'), example);
      const world = { gallery: one, home };
      const again = corpusRun(world, { tree: str(record['tree'], 'the record\'s tree') }, `${example.name}, after the lane's replay`);
      const run = runFor(again, example, `${example.name}, after the lane's replay`);
      if (run.crossMachine.verdict !== 'PASS') failures.push(`${example.name}: after the lane's PASS record, its run's cross_machine reads ${show(run.crossMachine.verdict ?? null)}: ${run.failures.join(' | ')}`);
      const row = ladderOf({ ...world, corpusRuns: [run.raw] }, `the listing of ${example.name} after the lane's replay`).find((r) => r.name === example.name);
      if (row?.crossMachine.verdict !== 'PASS') failures.push(`${example.name}: its row lists cross_machine as ${show(row?.crossMachine.verdict ?? null)}`);
    }
    none(failures, 'each example\'s cross_machine replay');
  });
});
