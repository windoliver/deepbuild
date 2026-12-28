import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const REPO = resolve(HERE, '../../..');
export const ID = '#900.10b92785';

const PROBE = join(HERE, 'probe');
const TARGET = 'target/acceptance-900-redraft-4688';
const COPY = `${TARGET}/probe`;
const NAME = 'acceptance-900-match-probe';
const BINARY = join(REPO, TARGET, 'release', NAME);
const FROM_HERE = 'path = "../../../../crates/deep-canvas-marks"';
const FROM_COPY = 'path = "../../../crates/deep-canvas-marks"';
const tail = (text, n = 3000) => String(text ?? '').slice(-n);

function lay() {
  const put = (path, text) => {
    const to = join(REPO, COPY, path);
    mkdirSync(dirname(to), { recursive: true });
    if (!existsSync(to) || readFileSync(to, 'utf8') !== text) writeFileSync(to, text);
  };
  const manifest = readFileSync(join(PROBE, 'Cargo.toml'), 'utf8');
  if (!manifest.includes(FROM_HERE)) return `BLOCKED: probe/Cargo.toml no longer names the marks crate as ${FROM_HERE}`;
  put('Cargo.toml', manifest.replace(FROM_HERE, FROM_COPY));
  put('src/main.rs', readFileSync(join(PROBE, 'src', 'main.rs'), 'utf8'));
  if (!existsSync(join(REPO, COPY, 'Cargo.lock'))) put('Cargo.lock', readFileSync(join(REPO, 'Cargo.lock'), 'utf8'));
  return null;
}

let built = null;

export function build() {
  if (built) return built;
  let laid;
  try {
    laid = lay();
  } catch (error) {
    laid = `BLOCKED: the probe could not be laid under ${COPY}: ${error.message}`;
  }
  if (laid) return (built = { blocked: laid });
  const args = ['build', '--release', '--quiet', '--manifest-path', `${COPY}/Cargo.toml`, '--target-dir', TARGET];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', timeout: 2_400_000, maxBuffer: 1 << 26 }); // deadline: a release build of the marks crate and its text stack, stopped if it hangs
  if (r.error) return (built = { blocked: `BLOCKED: cargo ${args.join(' ')} did not run: ${r.error.message}` });
  if (r.status !== 0) return (built = { blocked: `BLOCKED: the probe does not build against this checkout's marks crate (cargo ${args.join(' ')} exited ${r.status}):\n${tail(r.stderr)}` });
  if (!existsSync(BINARY)) return (built = { blocked: `BLOCKED: the build left no ${TARGET}/release/${NAME}` });
  return (built = { binary: BINARY });
}

export function rankOnce(binary) {
  const r = spawnSync(binary, [], { cwd: REPO, encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 26 }); // deadline: one run ranks for about 300 ms after building its 5,000 rows; ten minutes means it hung
  if (r.error) return { blocked: `BLOCKED: the probe did not run: ${r.error.message}` };
  if (r.status !== 0) return { blocked: `BLOCKED: the probe exited ${r.status}:\n${tail(r.stderr)}` };
  const line = String(r.stdout).trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
  if (!line) return { blocked: `BLOCKED: the probe printed no report:\n${tail(r.stdout)}` };
  return { report: JSON.parse(line) };
}
