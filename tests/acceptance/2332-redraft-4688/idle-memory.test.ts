import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ID = '#2332.c3784d34';
const REPO = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const MAIN_CHECKOUT = 'DEEP_2332_MAIN';
const ROUNDS = 5;
const ONE_CORE = 1000;

interface Kernel { loadavg: () => number[]; cpus: () => unknown[]; homedir: () => string }
interface Load { start: number; end: number }
interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
interface Verdict { status: string; reason?: string }
interface Bench {
  references: Reference[];
  fingerprint: () => Machine;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }) => Verdict;
}
type Side = 'main' | 'change';

const kernel = createRequire(import.meta.url)('node:os') as Kernel;
const PINNED_LOAD = kernel.cpus().length * 3 + 1;
kernel.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

const tilde = (text: string): string => text.split(kernel.homedir()).join('~');
const oneMinuteLoad = (): number => kernel.loadavg()[0] ?? Number.NaN;

const onReferenceHardware = (bench: Bench, machine: Machine): boolean =>
  bench.references.some((reference) => reference.model === machine.model && reference.chip === machine.chip && reference.memoryBytes === machine.memoryBytes);

const fitReferenceMac = (bench: Bench, machine: Machine): boolean =>
  onReferenceHardware(bench, machine) && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);

function mainCheckout(): { path: string } | { blocked: string } {
  const named = process.env[MAIN_CHECKOUT];
  if (named === undefined || named.trim() === '') return { blocked: `${MAIN_CHECKOUT} names no built checkout of main, so there is no main reading to compare with (README: Run)` };
  const path = resolve(named);
  if (path === REPO) return { blocked: `${MAIN_CHECKOUT} names this checkout itself, not main's` };
  for (const file of ['benchmarks/hub.mjs', 'packages/cli/dist/main.js'])
    if (!existsSync(join(path, file))) return { blocked: `${MAIN_CHECKOUT}'s ${tilde(path)} has no ${file}: it must be a built checkout of main` };
  return { path };
}

function hubIdleRssBytes(checkout: string, what: string): Promise<number> {
  return new Promise((done, fail) => {
    execFile(process.execPath, [join(checkout, 'benchmarks', 'hub.mjs'), 'idle'], {
      cwd: checkout,
      encoding: 'utf8',
      maxBuffer: 1 << 24,
      timeout: 180_000, // deadline: one idle run is a hub start, 35 s of waits and a stop; three times that is a hub that hangs
    }, (error, stdout, stderr) => {
      if (error) {
        fail(Error(`BLOCKED: ${what}: node benchmarks/hub.mjs idle failed: ${tilde(error.message)}; ${tilde(stderr.slice(-1500))}`));
        return;
      }
      const lines = stdout.trim().split('\n').reverse();
      let rssBytes: unknown;
      for (const text of lines) {
        try {
          const line = JSON.parse(text) as { bench?: unknown; mode?: unknown; rssBytes?: unknown };
          if (line.bench === 'hub' && line.mode === 'idle') { rssBytes = line.rssBytes; break; }
        } catch {
          continue;
        }
      }
      if (typeof rssBytes !== 'number' || !Number.isSafeInteger(rssBytes) || rssBytes <= 0) {
        fail(Error(`BLOCKED: ${what}: benchmarks/hub.mjs idle printed no rssBytes: ${tilde(stdout.slice(-1500))}`));
        return;
      }
      done(rssBytes);
    });
  });
}

const mib = (bytes: number): string => `${(bytes / 2 ** 20).toFixed(2)} MiB`;

describe('benchmarks/hub.mjs idle reads no more resident memory than on main', () => {
  it(`${ID} benchmarks/hub.mjs idle's rssBytes over five runs alternated with main's checkout, after a warm-up, is within main's reading by judgeLimit with each run's idle cores, on a reference Mac`, async (ctx) => {
    const main = mainCheckout();
    if ('blocked' in main) {
      expect.fail(`BLOCKED: ${main.blocked}`);
      return;
    }
    if (!existsSync(join(REPO, 'packages', 'cli', 'dist', 'main.js'))) expect.fail('BLOCKED: this checkout has no packages/cli/dist/main.js: run npm run build --workspaces first');

    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
    const first = bench.fingerprint();
    if (!onReferenceHardware(bench, first)) {
      ctx.skip(`INCONCLUSIVE: a reading, not a budget result: ${JSON.stringify({ model: first.model, chip: first.chip, memoryBytes: first.memoryBytes })} is none of ${bench.references.map(({ name }) => name).join(' or ')}`);
      return;
    }

    const checkouts: Record<Side, string> = { main: main.path, change: REPO };
    for (const side of ['main', 'change'] as Side[]) await hubIdleRssBytes(checkouts[side], `warm-up, ${side}`);

    const readings: Record<Side, number[]> = { main: [], change: [] };
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    for (let round = 1; round <= ROUNDS; round++) {
      const order: Side[] = round % 2 === 1 ? ['main', 'change'] : ['change', 'main'];
      for (const side of order) {
        if (side === 'main') {
          readings.main.push(await hubIdleRssBytes(checkouts.main, `round ${round}, main`));
          continue;
        }
        const start = oneMinuteLoad();
        const mark = bench.idleMark();
        readings.change.push(await hubIdleRssBytes(checkouts.change, `round ${round}, change`));
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: oneMinuteLoad() });
      }
    }

    const limit = Math.max(...readings.main);
    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit, runs: readings.change, fingerprint: machine, loads, idle });
    const shown = `the change's rssBytes ${readings.change.map(mib).join(', ')} against main's ${readings.main.map(mib).join(', ')} (limit, main's highest: ${mib(limit)}); idle ${JSON.stringify(idle)} thousandths of a core; one-minute loads ${loads.map(({ start, end }) => `${start}→${end}`).join(', ')} on ${kernel.cpus().length} cores`;
    console.log(`${ID} hub idle memory: ${verdict.status}${verdict.reason ? ` (${tilde(verdict.reason)})` : ''}; ${shown}`);

    if (verdict.status === 'BLOCKED') expect.fail(`BLOCKED: ${tilde(verdict.reason ?? '')}; ${shown}`);
    const fit = fitReferenceMac(bench, machine) && idle.every((cores) => cores !== null && cores >= ONE_CORE);
    if (verdict.status === 'INCONCLUSIVE' && !fit) {
      ctx.skip(`INCONCLUSIVE: ${tilde(verdict.reason ?? '')}; ${shown}`);
      return;
    }
    expect(verdict.status, `on a fit reference Mac with every run leaving a core or more idle, benchmarks/hub.mjs idle reads no more resident memory than main in each of five runs: ${tilde(verdict.reason ?? '')}; ${shown}`).toBe('PASS');
  }, 900_000); // deadline: twelve idle hub runs of about 37 s each, with room for slow hub starts
});
