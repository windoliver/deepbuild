import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';

const ID = '#1554.ca0647f1';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const crate = join(root, 'crates/deep-cpu-time');
const nodeReader = join(root, 'scripts/thread-instructions.mjs');
const RUNS = 200;
const PROCESSES = 5;
const WITHIN = 0.005;
const SEED = 2463534242;
const cores = cpus().length;

const rustMain = `use std::hint::black_box;

fn region(seed: u64) -> u64 {
    let mut x = seed;
    for _ in 0..1_500_000u32 {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
    }
    x
}

fn main() {
    let mut sink = 0u64;
    let mut counts = Vec::with_capacity(${RUNS});
    for _ in 0..${RUNS} {
        let before = deep_cpu_time::thread_instructions();
        sink ^= region(black_box(${SEED}u64));
        let after = deep_cpu_time::thread_instructions();
        match (before, after) {
            (Some(b), Some(a)) if a > b => counts.push(a - b),
            other => {
                println!("missing {other:?}");
                std::process::exit(3);
            }
        }
    }
    eprintln!("{}", black_box(sink));
    println!("{}", counts.iter().map(u64::to_string).collect::<Vec<_>>().join(" "));
}
`;

const nodeMain = (runs: number) => `const { threadInstructions } = await import(${JSON.stringify(pathToFileURL(nodeReader).href)});
const read = () => {
  const value = threadInstructions();
  const n = typeof value === 'bigint' ? Number(value) : value;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
function region(seed) {
  let x = seed | 0;
  for (let i = 0; i < 1500000; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
  }
  return x;
}
let sink = 0;
for (let i = 0; i < 100; i++) sink ^= region(${SEED});
const counts = [];
for (let i = 0; i < ${runs}; i++) {
  const before = read();
  sink ^= region(${SEED});
  const after = read();
  if (before === null || after === null || after <= before) {
    console.log('missing ' + String(before) + ' ' + String(after));
    process.exit(3);
  }
  counts.push(after - before);
}
process.stderr.write(String(sink));
console.log(counts.join(' '));
`;

const childEnv = (): NodeJS.ProcessEnv => {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  delete env.NODE_TEST_CONTEXT;
  return env;
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
};

interface Reading { median: number; start: number; end: number }

function readOnce(what: string, command: string, args: string[], runs = RUNS): Reading {
  const start = loadavg()[0]!;
  // deadline: 200 regions of about 10M instructions each end in seconds even with every core taken; past five minutes the process hangs
  const ran = spawnSync(command, args, { cwd: root, env: childEnv(), encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * 1024 * 1024 });
  const end = loadavg()[0]!;
  const out = (ran.stdout ?? '').trim();
  expect(ran.status, `${what}: a fresh process runs the region ${runs} times and prints each count (stdout ${JSON.stringify(out.slice(0, 300))}, stderr ${JSON.stringify((ran.stderr ?? '').slice(-600))}, error ${String(ran.error ?? '')})`).toBe(0);
  const counts = out.split(/\s+/).map(Number);
  expect(counts.length === runs && counts.every((n) => Number.isSafeInteger(n) && n > 0), `${what}: ${runs} positive counts, read ${JSON.stringify(out.slice(0, 300))}`).toBe(true);
  return { median: median(counts), start, end };
}

function judge(what: string, readings: Reading[]): void {
  const medians = readings.map((r) => r.median);
  const low = Math.min(...medians), high = Math.max(...medians);
  const spread = (high - low) / low;
  const shown = `${what}: medians ${medians.join(', ')}; spread ${(spread * 100).toFixed(3)}%; 1-minute load at each start and end ${readings.map((r) => `${r.start.toFixed(1)}/${r.end.toFixed(1)}`).join(', ')} on ${cores} cores`;
  console.log(`${ID} ${shown}`);
  expect(readings.every((r) => r.start > cores && r.end > cores), `every process ran at load above the cores: ${shown}`).toBe(true);
  expect(spread, `the ${PROCESSES} fresh processes' medians are within ${WITHIN * 100}% of each other: ${shown}`).toBeLessThanOrEqual(WITHIN);
}

function buildRust(dir: string): string {
  writeFileSync(join(dir, 'Cargo.toml'), `[package]\nname = "region-1554"\nversion = "0.0.0"\nedition = "2021"\npublish = false\n\n[dependencies]\ndeep-cpu-time = { path = ${JSON.stringify(crate)} }\n\n[workspace]\n`);
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src/main.rs'), rustMain);
  // deadline: a cold release build of deep-cpu-time and one small binary takes well under a minute; past fifteen it hangs
  const built = spawnSync('cargo', ['build', '--release', '--offline', '--manifest-path', join(dir, 'Cargo.toml')], { cwd: root, env: { ...childEnv(), CARGO_TARGET_DIR: join(dir, 'target'), RUSTC_WRAPPER: '' }, encoding: 'utf8', timeout: 900_000, maxBuffer: 64 * 1024 * 1024 });
  expect(built.status, `a Rust program builds against crates/deep-cpu-time's pub fn thread_instructions() -> Option<u64>: ${(built.stderr ?? '').slice(-1500)} ${String(built.error ?? '')}`).toBe(0);
  const binary = join(dir, 'target/release/region-1554');
  expect(existsSync(binary), `cargo built ${binary}`).toBe(true);
  return binary;
}

test.skipIf(process.platform !== 'darwin')(`${ID} a fixed region run ${RUNS} times in each of ${PROCESSES} fresh processes, at load above the cores, gives medians within 0.5%, through the Rust reader (deep_cpu_time::thread_instructions) and the Node reader (threadInstructions of scripts/thread-instructions.mjs)`, () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1554-region-'));
  const spinners: ChildProcess[] = [];
  try {
    const binary = buildRust(dir);
    readOnce('the Node reader, before any load', process.execPath, ['--input-type=module', '-e', nodeMain(2)], 2);

    for (let i = 0; i < 2 * cores; i++) spinners.push(spawn('/bin/sh', ['-c', 'while kill -0 $PPID 2>/dev/null; do :; done'], { stdio: 'ignore' }));
    // deadline: with twice the cores spinning, the 1-minute load passes the core count in about 45 s; past five minutes it never will
    const until = Date.now() + 300_000;
    while (loadavg()[0]! <= cores && Date.now() < until) readOnce('the Rust reader, while the load climbs', binary, []);
    expect(loadavg()[0]!, `the 1-minute load climbed above the ${cores} cores with ${spinners.length} spinning processes`).toBeGreaterThan(cores);

    const rust = Array.from({ length: PROCESSES }, (_, i) => readOnce(`the Rust reader, process ${i + 1}`, binary, []));
    const node = Array.from({ length: PROCESSES }, (_, i) => readOnce(`the Node reader, process ${i + 1}`, process.execPath, ['--input-type=module', '-e', nodeMain(RUNS)]));
    judge('Rust', rust);
    judge('Node', node);
  } finally {
    for (const spinner of spinners) spinner.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
// deadline: the build, the climb to load and ten processes take a few minutes; past twenty-five something hangs
}, 1_500_000);
