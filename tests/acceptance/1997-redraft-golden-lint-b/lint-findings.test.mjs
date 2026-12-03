import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import test from 'node:test';
import { CRATES, assertTheRunWasGranted, crateOfFinding, describeRun, knownFailureKey, lintLines, root, runCanvasLint, withHomeAsTilde } from './helpers.mjs';

const ISSUE_NOTE = /\(#\d+, added \d{4}-\d{2}-\d{2}\)$/;
const CLIPPY_FINDING = /^(\S+\.rs):\d+:\d+ .*\((clippy::\w+|static_mut_refs)\)$/;

function cratesUpstreamOfTheFive() {
  const result = spawnSync('cargo', ['metadata', '--format-version', '1', '--offline'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  assert.equal(result.status, 0, `BLOCKED: cargo metadata did not run\n${withHomeAsTilde(result.stderr)}`);
  const metadata = JSON.parse(result.stdout);
  const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const upstream = new Map();
  const walk = (id, top) => {
    for (const dep of nodes.get(id).deps) {
      if (!dep.dep_kinds.some((kind) => kind.kind === null)) continue;
      const pkg = packages.get(dep.pkg);
      if (pkg.source || upstream.has(pkg.name)) continue;
      upstream.set(pkg.name, { root: relative(root, join(pkg.manifest_path, '..')).split(sep).join('/'), top });
      walk(dep.pkg, top);
    }
  };
  for (const pkg of metadata.packages) if (CRATES.includes(pkg.name)) walk(pkg.id, pkg.name);
  return upstream;
}

test('#1997.8a4b28f2 the canvas lint findings for deep-canvas, deep-canvas-scene3d, deep-scene3d-render, deep-codecs and deep-gpu-layer are zero or each is listed in scripts/known-failures.json with an issue', () => {
  const run = runCanvasLint(root);
  assertTheRunWasGranted(run);
  const lines = lintLines(run.stdout);
  assert.ok(lines.length, `BLOCKED: the canvas lint printed no verdict line\n${describeRun(run)}`);
  const unsure = lines.filter(({ state }) => state === 'BLOCKED' || state === 'INVALID');
  assert.deepEqual(unsure.map(({ state, message }) => `${state} ${message}`), [], `${unsure[0]?.state}: the canvas lint could not read every crate, so its findings for these crates are not known\n${describeRun(run)}`);
  const upstream = cratesUpstreamOfTheFive();
  const hiding = lines.filter(({ state, message }) => state === 'FAIL' && !crateOfFinding(message)).map(({ message }) => ({ message, path: CLIPPY_FINDING.exec(message)?.[1] })).filter(({ path }) => path).map(({ message, path }) => ({ message, owner: [...upstream].find(([, { root: dir }]) => path.startsWith(`${dir}/`)) })).filter(({ owner }) => owner);
  assert.deepEqual(hiding.map(({ message }) => message), [], hiding.length ? `INCONCLUSIVE: ${hiding[0].owner[0]}, which ${hiding[0].owner[1].top} depends on, fails to compile under the lint (${hiding[0].message}), so clippy never read the crates past it` : '');
  const known = JSON.parse(readFileSync(join(root, 'scripts/known-failures.json'), 'utf8'));
  const counts = new Map();
  const unlisted = [];
  for (const { state, message } of lines) {
    if (state !== 'FAIL' || !crateOfFinding(message)) continue;
    const key = knownFailureKey(state, message);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const allowed = known.lint?.[key] ?? 0;
    const issue = known.lintIssues?.[key];
    if (counts.get(key) > allowed) unlisted.push(`${crateOfFinding(message)}: ${message} (not listed in scripts/known-failures.json lint${allowed ? ` past its count of ${allowed}` : ''})`);
    else if (!ISSUE_NOTE.test(issue ?? '')) unlisted.push(`${crateOfFinding(message)}: ${message} (listed with no issue: lintIssues gives ${JSON.stringify(issue ?? null)})`);
  }
  assert.deepEqual(unlisted, [], `${unlisted.length} canvas lint finding(s) in these crates are neither zero nor listed with an issue:\n${unlisted.join('\n')}\n${describeRun(run)}`);
});
