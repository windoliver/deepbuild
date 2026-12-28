import assert from 'node:assert/strict';
import test from 'node:test';
import { assertTheRunWasGranted, checkoutOfTheChange, describeRun, git, mustGit, root, runUnderBuildGrant, withHomeAsTilde, workspacePackages } from './helpers.mjs';

const CODE = [':(glob)**/*.rs', ':(glob)**/*.ts', ':(glob)**/*.tsx', ':(glob)**/*.js', ':(glob)**/*.mjs', ':(glob)**/*.cjs', ':(glob)**/*.wgsl', ':(exclude)reports/**', ':(exclude)docs/**'];
const ITEM = /^FAIL api: (\S+): (\w+) ([\w:]+) is gone from its public API, or changed$/;
const LINT = /^FAIL api: (\S+): (\w+): (.+)$/;

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function definitionPatterns(name) {
  const n = escape(name);
  return [
    new RegExp(`^\\s*(?:pub(?:\\([^)]*\\))?\\s+)?(?:(?:const|async|unsafe|extern\\s+"[^"]*")\\s+)*(?:fn|struct|enum|trait|const|static(?:\\s+mut)?|type|mod|union)\\s+${n}\\b`),
    new RegExp(`^\\s*macro_rules!\\s*${n}\\b`),
    new RegExp(`^\\s*pub(?:\\([^)]*\\))?\\s+${n}\\s*:`),
    new RegExp(`^\\s*${n}\\s*(?:[,({=]|$)`),
  ];
}

function itemEnd(lines, start) {
  let depth = 0;
  let opened = false;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if ('([{'.includes(ch)) depth++, (opened ||= ch === '{');
      else if (')]}'.includes(ch)) {
        depth--;
        if (depth === 0 && ch === '}' && opened) return i;
      } else if ((ch === ';' || ch === ',') && depth === 0) return i;
    }
    if (depth === 0 && !opened && i > start) return i - 1;
  }
  return lines.length - 1;
}

function definitionSpans(base, crateDir, name) {
  const spans = [];
  const files = new Map();
  const found = git(['grep', '-n', '-I', '-w', '-e', name, base, '--', `${crateDir}/`]).stdout.split('\n').filter(Boolean);
  for (const pattern of definitionPatterns(name)) {
    for (const line of found) {
      const [, path, at, text] = line.match(/^[^:]+:([^:]+):(\d+):(.*)$/) ?? [];
      if (!path || !pattern.test(text)) continue;
      if (!files.has(path)) files.set(path, mustGit(['show', `${base}:${path}`]).split('\n'));
      const lines = files.get(path);
      let from = Number(at) - 1;
      while (from > 0 && /^\s*(?:\/\/\/|#\[|#!\[)/.test(lines[from - 1])) from--;
      spans.push({ path, from: from + 1, to: itemEnd(lines, Number(at) - 1) + 1 });
    }
    if (spans.length) break;
  }
  return spans;
}

function occurrencesBeyondTheDefinition(base, crateDir, name) {
  const spans = definitionSpans(base, crateDir, name);
  if (!spans.length) return { spans, beyond: null };
  const hits = git(['grep', '-n', '-I', '-w', '-e', name, base, '--', ...CODE]).stdout.split('\n').filter(Boolean);
  const beyond = hits
    .map((line) => line.match(/^[^:]+:([^:]+):(\d+):(.*)$/))
    .filter(Boolean)
    .filter(([, path, at, text]) => !spans.some((s) => s.path === path && s.from <= Number(at) && Number(at) <= s.to))
    .filter(([, path, , text]) => !(path.startsWith(`${crateDir}/`) && new RegExp(`^\\s*pub(?:\\([^)]*\\))?\\s+use\\b.*\\b${escape(name)}\\b`).test(text)))
    .map(([, path, at, text]) => `${path}:${at}: ${text.trim()}`);
  return { spans, beyond };
}

test('#1908.9335b950 scripts/api-surface.mjs over the change (the merge base with origin/main as HEAD, this checkout\'s files as the tree) reports exactly the removed items, each a public item with no occurrence beyond its definition at the merge base, and no other change', { timeout: 3_600_000 }, (t) => { // deadline: cargo-semver-checks builds rustdoc of 21 crates twice; the run ends inside an hour on a loaded machine
  const change = checkoutOfTheChange(t);
  const run = runUnderBuildGrant([process.execPath, `${root}/scripts/api-surface.mjs`, '--root', change.dir], { cwd: change.dir });
  const report = `${run.stdout}`.split('\n').filter((line) => /^(?:PASS|FAIL|BLOCKED) api:/.test(line));
  const blocked = report.find((line) => line.startsWith('BLOCKED api:'));
  assert.ok(!blocked, `BLOCKED: scripts/api-surface.mjs could not compare the change: ${withHomeAsTilde(blocked)}\n${describeRun(run)}`);
  assertTheRunWasGranted(run);

  const crates = new Map(workspacePackages().map((pkg) => [pkg.name, pkg.dir]));
  const failures = report.filter((line) => line.startsWith('FAIL api:'));
  const items = failures.map((line) => line.match(ITEM)).filter((m) => m && crates.has(m[1])).map(([line, crate, kind, path]) => ({ line, crate, kind, path, name: path.split('::').at(-1) }));
  const lints = failures.filter((line) => !ITEM.test(line)).map((line) => ({ line, match: line.match(LINT) }));
  const other = lints.filter(({ match }) => !match || !crates.has(match[1]) || !/_missing$/.test(match[2])).map(({ line }) => line);
  const unread = failures.filter((line) => ITEM.test(line) && !crates.has(line.match(ITEM)[1]));

  assert.deepEqual([...other, ...unread], [], `scripts/api-surface.mjs reports a change other than a removed item (merge base ${change.base.slice(0, 9)}):\n  ${[...other, ...unread].join('\n  ')}`);
  assert.ok(items.length > 0, `scripts/api-surface.mjs reports no removed item between the merge base ${change.base.slice(0, 9)} and this checkout (exit ${run.status}): the issue's dead public items in the semver-checked crates (eight, as the issue counts them) are still there or were not removed\n  ${report.join('\n  ')}`);
  assert.equal(run.status, 1, `scripts/api-surface.mjs names ${items.length} removed items but exits ${run.status}, not 1\n${describeRun(run)}`);

  const alive = [];
  for (const item of items) {
    const { spans, beyond } = occurrencesBeyondTheDefinition(change.base, crates.get(item.crate), item.name);
    if (!spans.length) alive.push(`${item.kind} ${item.path}: no definition of ${item.name} in ${crates.get(item.crate)}/ at the merge base`);
    else if (beyond.length) alive.push(`${item.kind} ${item.path} (defined at ${spans.map((s) => `${s.path}:${s.from}-${s.to}`).join(', ')}) occurs beyond its definition at the merge base:\n      ${beyond.slice(0, 10).join('\n      ')}${beyond.length > 10 ? `\n      ... and ${beyond.length - 10} more` : ''}`);
  }
  assert.deepEqual(alive, [], `scripts/api-surface.mjs reports removed items that were not dead at the merge base ${change.base.slice(0, 9)}:\n  ${alive.join('\n  ')}`);
});
