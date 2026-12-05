import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { byHand, redrafted } from '../../../scripts/lanes.mjs';
import { BUILD_ENV, REPO, granted } from './helpers.mjs';

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const INCONCLUSIVE = /^(?:[\w$]*Error: )?INCONCLUSIVE\b/;
const BLOCKED = /^(?:[\w$]*Error: )?BLOCKED\b/;
const SUITE_HOURS = 4;
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const git = (args, input) => execFileSync('git', args, { cwd: REPO, env: gitEnv, encoding: 'utf8', input, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] });
const firstLine = (text = '') => String(text ?? '').split('\n').find((line) => line.trim()) ?? '';
const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-12).join('\n').slice(-2000);
const listedBy = (list, path) => list.some((entry) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry));

export function mergeBase() {
  try {
    return git(['merge-base', 'HEAD', 'origin/main']).trim();
  } catch (error) {
    return assert.fail(`BLOCKED: HEAD has no merge base with origin/main: ${firstLine(error.stderr)}`);
  }
}

const filesUnder = (folder) => [...new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', folder]).split('\0').filter(Boolean))];

export function suiteEdits(folder, base) {
  const then = new Map(git(['ls-tree', '-r', '-z', '--full-tree', base, '--', folder]).split('\0').filter(Boolean).map((row) => {
    const tab = row.indexOf('\t');
    return [row.slice(tab + 1), row.slice(0, tab).split(' ')[2]];
  }));
  const present = filesUnder(folder).filter((path) => existsSync(join(REPO, path)));
  const hashes = present.length ? git(['hash-object', '--stdin-paths'], `${present.join('\n')}\n`).trim().split('\n') : [];
  const now = new Map(present.map((path, i) => [path, hashes[i]]));
  return [...new Set([...then.keys(), ...now.keys()])].sort().flatMap((path) => {
    if (!then.has(path)) return [`${path} is not in the merge base`];
    if (!now.has(path)) return [`${path} is gone`];
    return then.get(path) === now.get(path) ? [] : [`${path} differs from the merge base's`];
  });
}

function wiredCargoTests(folder) {
  const out = [];
  for (const crate of readdirSync(join(REPO, 'crates'))) {
    const manifest = join(REPO, 'crates', crate, 'Cargo.toml');
    if (!existsSync(manifest)) continue;
    const text = readFileSync(manifest, 'utf8');
    const pkg = /^\[package\][^[]*?^name\s*=\s*"([^"]+)"/ms.exec(text)?.[1];
    for (const block of text.split(/^\[\[test\]\]\s*$/m).slice(1)) {
      const name = /^name\s*=\s*"([^"]+)"/m.exec(block)?.[1];
      const path = /^path\s*=\s*"([^"]+)"/m.exec(block)?.[1];
      if (!pkg || !name || !path) continue;
      const at = relative(REPO, resolve(REPO, 'crates', crate, path));
      if (at.startsWith(`${folder}/`)) out.push({ pkg, name, at });
    }
  }
  return out;
}

function vitestRun(folder, excluded, out) {
  const vitest = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
  if (!existsSync(vitest)) { out.blocked.push(`${folder}: vitest is not installed in this checkout; run npm ci and npm run build --workspaces`); return; }
  const dir = mkdtempSync(join(tmpdir(), 'deep-4372-suite-'));
  const report = join(dir, 'report.json');
  try {
    const run = spawnSync(process.execPath, [vitest, 'run', '--root', folder, '--no-file-parallelism', '--reporter=json', `--outputFile.json=${report}`, ...excluded.flatMap((path) => ['--exclude', relative(join(REPO, folder), join(REPO, path))])],
      { cwd: REPO, env: { ...process.env, ...BUILD_ENV, NO_COLOR: '1' }, encoding: 'utf8', timeout: SUITE_HOURS * 3_600_000, killSignal: 'SIGKILL', maxBuffer: 1 << 28 });
    if (run.error) { out.blocked.push(`${folder}: vitest did not finish: ${run.error.message}`); return; }
    if (!existsSync(report)) { out.blocked.push(`${folder}: vitest wrote no report (exit ${run.status}): ${tail(run.stderr)}`); return; }
    const { testResults = [] } = JSON.parse(readFileSync(report, 'utf8'));
    for (const file of testResults) {
      const at = relative(REPO, file.name);
      out.ran.push(at);
      const tests = file.assertionResults ?? [];
      if (file.status === 'failed' && !tests.some((t) => t.status === 'failed')) out.failed.push(`${at}: failed outside its tests: ${firstLine(file.message)}`);
      for (const t of tests) {
        const message = firstLine((t.failureMessages ?? []).join('\n'));
        if (t.status === 'passed') out.passed += 1;
        else if (t.status === 'failed') (INCONCLUSIVE.test(message) ? out.inconclusive : BLOCKED.test(message) ? out.blocked : out.failed).push(`${at} › ${t.fullName}: ${message.slice(0, 600)}`);
        else out.inconclusive.push(`${at} › ${t.fullName}: ${t.status}, so it ran nothing here`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(join(REPO, folder, 'node_modules', '.vite'), { recursive: true, force: true });
  }
}

function cargoRun({ pkg, name, at }, out) {
  const run = granted('test', ['cargo', 'test', '--locked', '-p', pkg, '--test', name]);
  out.ran.push(at);
  const counts = [...`${run.stdout}`.matchAll(/test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored/g)];
  const passed = counts.reduce((s, m) => s + Number(m[1]), 0);
  const ignored = counts.reduce((s, m) => s + Number(m[3]), 0);
  if (run.status !== 0) out.failed.push(`${at} (cargo test -p ${pkg} --test ${name}) exits ${run.status}: ${tail(run.stdout)}\n${tail(run.stderr)}`);
  else if (passed === 0) out.inconclusive.push(`${at} (cargo test -p ${pkg} --test ${name}) ran no test`);
  out.passed += passed;
  if (ignored) console.log(`${at}: ${ignored} ignored by the suite itself`);
}

export function runFolder(folder) {
  const files = filesUnder(folder).filter((path) => TEST_FILE.test(path) && !path.split('/').includes('node_modules')).sort();
  const handOnly = files.filter((path) => listedBy(byHand, `${path}`));
  const firstDrafts = files.filter((path) => redrafted[path]);
  const out = { ran: [], passed: 0, failed: [], blocked: [], inconclusive: [], byHand: handOnly };
  const vitestFiles = files.filter((path) => !handOnly.includes(path) && !firstDrafts.includes(path));
  if (vitestFiles.length) vitestRun(folder, [...handOnly, ...firstDrafts], out);
  for (const wired of wiredCargoTests(folder)) cargoRun(wired, out);
  out.expected = [...vitestFiles, ...wiredCargoTests(folder).map((w) => w.at)].sort();
  out.ran.sort();
  return out;
}
