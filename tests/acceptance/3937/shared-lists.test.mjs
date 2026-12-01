import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { block, changed, copyTree, entry, ID, jsonFiles, listed, namedList, node, read, remove, reset, settle, show, unitOf, write } from './helpers.mjs';

let copy;
let units;
before(() => {
  copy = copyTree();
  units = [...new Set(listed(copy).map(unitOf).filter((unit) => unit.includes('/')))];
});
after(() => copy && remove(copy));

const others = (own) => units.filter((unit) => unit !== own);
const naming = (copy, lists, own) => lists.flatMap((list) => others(own).filter((unit) => read(copy, list).includes(`"${unit}/`)).map((unit) => `${list} names ${unit}/`));

test(`${ID} comment ceilings: a comment removed in each of two disjoint packages, each change run through scripts/comment-ratchet.mjs --write, edits no list file in common and no list naming the other package`, () => {
  node(copy, 'scripts/comment-ratchet.mjs', '--write');
  settle(copy, 'seed comment ceilings');
  const marker = /^\s*\/\/\s*(?:deadline|cache|copy-exception|blocking call|size-literal-exception|color-literal-exception)\s*:|Copyright|Licensed under|SPDX-License-Identifier/;
  const byPackage = new Map();
  for (const path of listed(copy).sort()) {
    if (!/^packages\/[^/]+\/src\/.+\.(?:ts|mts|tsx|js|mjs)$/.test(path)) continue;
    const unit = unitOf(path);
    if ((byPackage.get(unit) ?? []).length < 3) byPackage.set(unit, [...(byPackage.get(unit) ?? []), path]);
  }
  const done = [];
  let tries = 0;
  for (const [unit, paths] of byPackage) {
    if (done.length === 2 || tries >= 16) break;
    for (const path of paths) {
      if (tries >= 16) break;
      const text = read(copy, path);
      const lines = text.split('\n');
      const at = lines.findIndex((line) => /^\s*\/\/(?!\/)/.test(line) && !marker.test(line));
      if (at === -1) continue;
      tries++;
      write(copy, path, [...lines.slice(0, at), ...lines.slice(at + 1)].join('\n'));
      const written = node(copy, 'scripts/comment-ratchet.mjs', '--write');
      const lists = changed(copy).filter((file) => file !== path);
      if (!lists.length) {
        reset(copy);
        continue;
      }
      write(copy, path, text);
      const back = node(copy, 'scripts/comment-ratchet.mjs');
      assert.notEqual(back.status, 0, `with ${path}'s comment put back after --write lowered its ceiling, the ratchet still passed:\n${show(back)}\n--write said:\n${show(written)}`);
      assert.ok(block(back.stdout, path), `with ${path}'s comment put back after --write lowered its ceiling, no FAIL line names it:\n${show(back)}`);
      done.push({ unit, path, lists });
      reset(copy);
      break;
    }
  }
  assert.equal(done.length, 2, `two packages each with a comment line --write records were not found (tried ${tries} files): ${JSON.stringify(done)}`);
  const [a, b] = done;
  const common = a.lists.filter((file) => b.lists.includes(file));
  assert.deepEqual(common, [], `lowering a comment in ${a.path} (${a.unit}) edits ${a.lists.join(', ')}; lowering one in ${b.path} (${b.unit}) edits ${b.lists.join(', ')}: two parallel PRs collide on ${common.join(', ')}`);
  assert.deepEqual([...naming(copy, a.lists, a.unit), ...naming(copy, b.lists, b.unit)], [], 'a comment-ceiling list one package edits holds entries of other packages');
});

function throughFix(script, unitPattern, pick) {
  const byUnit = new Map();
  for (const path of listed(copy).sort()) {
    if (!unitPattern.test(path) || path.startsWith('tests/acceptance/')) continue;
    const unit = unitOf(path);
    if (!unit.includes('/') || (byUnit.get(unit) ?? []).length >= 3) continue;
    let text;
    try {
      text = read(copy, path);
    } catch {
      continue;
    }
    const next = pick(path, text);
    if (next !== null) byUnit.set(unit, [...(byUnit.get(unit) ?? []), { path, next }]);
  }
  const done = [];
  const notes = [];
  let tries = 0;
  for (const [unit, found] of byUnit) {
    if (done.length === 2 || tries >= 16) break;
    for (const { path, next } of found) {
      if (tries >= 16) break;
      tries++;
      write(copy, path, next);
      const first = node(copy, script);
      const finding = block(first.stdout, path);
      const list = finding && namedList(finding.split('\n').slice(1).join('\n') || finding);
      if (!list) {
        notes.push(`${path}: ${finding ?? 'no finding'}`);
        reset(copy);
        continue;
      }
      let settled = false;
      for (let step = 1; step <= 4 && !settled; step++) {
        reset(copy);
        write(copy, path, next);
        let json;
        try {
          json = JSON.parse(read(copy, list));
        } catch (error) {
          notes.push(`${path}: the named list ${list} can't be read: ${error.message}`);
          break;
        }
        const entries = entry(json, path, list);
        if (entries.length !== 1) {
          notes.push(`${path}: the named list ${list} holds ${entries.length} entries for it`);
          break;
        }
        const [{ holder, key, value }] = entries;
        if (value - step > 0) holder[key] = value - step;
        else delete holder[key];
        write(copy, list, `${JSON.stringify(json, null, 2)}\n`);
        settled = !block(node(copy, script).stdout, path);
      }
      if (!settled) {
        notes.push(`${path}: following its Fix line in ${list} didn't clear its finding:\n${finding}`);
        reset(copy);
        continue;
      }
      done.push({ unit, path, lists: changed(copy).filter((file) => file !== path) });
      reset(copy);
      break;
    }
  }
  assert.equal(done.length, 2, `two units each with a ${script} finding whose Fix line names its list were not found (tried ${tries} files): ${JSON.stringify(done)}\n${notes.join('\n')}`);
  return done;
}

const SOURCE = /\.(?:rs|ts|tsx|mts|cts|js|jsx|mjs|cjs|swift|py|wgsl|c|h|cc|cpp|m|mm|lean|sh)$/;

test(`${ID} size ceilings: a file over 1,500 lines shrunk in each of two disjoint crates or packages, each followed by scripts/size-ratchet.mjs's Fix line, edits no list file in common and no list naming the other`, () => {
  const done = throughFix('scripts/size-ratchet.mjs', SOURCE, (path, text) => {
    if (/(?:^|\/)vendor\//.test(path) || /@generated|auto-generated|do not edit/i.test(text.split('\n', 5).join('\n'))) return null;
    const lines = text.split('\n');
    if (lines.length < 1503) return null;
    const at = lines.length - 2;
    return [...lines.slice(0, at), ...lines.slice(at + 1)].join('\n');
  });
  const [a, b] = done;
  const common = a.lists.filter((file) => b.lists.includes(file));
  assert.deepEqual(common, [], `shrinking ${a.path} (${a.unit}) edits ${a.lists.join(', ')}; shrinking ${b.path} (${b.unit}) edits ${b.lists.join(', ')}: two parallel PRs collide on ${common.join(', ')}`);
  assert.deepEqual([...naming(copy, a.lists, a.unit), ...naming(copy, b.lists, b.unit)], [], 'a size-ceiling list one unit edits holds entries of other units');
});

test(`${ID} wait ceilings: a fixed wait removed from a test file in each of two disjoint crates or packages, each followed by scripts/wait-ratchet.mjs's Fix line, edits no list file in common and no list naming the other`, () => {
  const wait = /\bset(?:Timeout|Interval)\s*\(|\bsleep\s*\(/;
  const done = throughFix('scripts/wait-ratchet.mjs', /^(?:packages\/[^/]+\/test\/|crates\/[^/]+\/tests\/).+\.(?:ts|mts|js|mjs|rs)$/, (path, text) => {
    const lines = text.split('\n');
    const at = lines.findIndex((line, index) => wait.test(line) && !/deadline:/.test(line) && !/deadline:/.test(lines[index - 1] ?? '') && !/^\s*(?:\/\/|\*|\/\*)/.test(line));
    if (at === -1) return null;
    return [...lines.slice(0, at), '', ...lines.slice(at + 1)].join('\n');
  });
  const [a, b] = done;
  const common = a.lists.filter((file) => b.lists.includes(file));
  assert.deepEqual(common, [], `removing a wait in ${a.path} (${a.unit}) edits ${a.lists.join(', ')}; removing one in ${b.path} (${b.unit}) edits ${b.lists.join(', ')}: two parallel PRs collide on ${common.join(', ')}`);
  assert.deepEqual([...naming(copy, a.lists, a.unit), ...naming(copy, b.lists, b.unit)], [], 'a wait-ceiling list one unit edits holds entries of other units');
});

const suiteOf = (id) => {
  const head = id.split(' › ')[0];
  const cargoSuite = head.match(/^cargo\b.*--test\s+acceptance_(\d+)/);
  if (cargoSuite) return `suite ${cargoSuite[1]}`;
  const crate = head.match(/^cargo\b.*-p\s+(\S+)/);
  if (crate) return `crate ${crate[1]}`;
  const suite = head.match(/^tests\/acceptance\/(\d+)/);
  if (suite) return `suite ${suite[1]}`;
  const unit = unitOf(head);
  return unit.includes('/') ? unit : head.split('/')[0];
};

test(`${ID} known failures: every file that lists a known failure or skip, as scripts/lanes.mjs's readRun reads them, lists those of one suite or package only`, async () => {
  reset(copy);
  const { readRun } = await import(pathToFileURL(join(copy, 'scripts/lanes.mjs')).href);
  const files = jsonFiles(copy, (path) => !path.startsWith('node_modules/'));
  const ids = new Set();
  const collect = (node) => {
    if (typeof node === 'string') {
      if (/^\S[^\n]* › \S/.test(node) && node.length < 2000) ids.add(node);
    } else if (node && typeof node === 'object') for (const [key, child] of Object.entries(node)) {
      collect(key);
      collect(child);
    }
  };
  for (const { text } of files) {
    if (!text.includes(' › ')) continue;
    try {
      collect(JSON.parse(text));
    } catch {}
  }
  const listedNow = (candidates) => {
    const run = readRun({ failures: candidates.map((id) => ({ id, state: 'FAIL', message: '' })), passed: [], skips: candidates.map((id) => ({ id, note: '' })) }, 1, copy, []);
    return new Set(run.tests.filter(({ state }) => state === 'LISTED').map(({ id }) => id));
  };
  const known = [...listedNow([...ids])];
  const governs = new Map();
  for (const id of known) {
    const needle = JSON.stringify(id).slice(1, -1);
    for (const { path, text } of files) {
      if (!text.includes(needle)) continue;
      write(copy, path, text.split(needle).join(`${needle} (moved)`));
      const still = listedNow([id]).has(id);
      write(copy, path, text);
      if (!still) governs.set(path, [...(governs.get(path) ?? []), id]);
    }
  }
  const suites = new Set([...governs.values()].flat().map(suiteOf));
  assert.ok(suites.size >= 2, `readRun lists failures or skips of ${suites.size} suites or packages (${[...suites].join(', ')}); ${known.length} listed IDs found, governed by ${[...governs.keys()].join(', ') || 'no file'}`);
  const mixed = [...governs].map(([path, held]) => [path, [...new Set(held.map(suiteOf))]]).filter(([, held]) => held.length > 1);
  assert.deepEqual(mixed.map(([path, held]) => `${path} lists failures of ${held.length} suites or packages: ${held.slice(0, 8).join(', ')}${held.length > 8 ? ', …' : ''}`), [], 'a known-failures list two parallel PRs on disjoint suites would both edit');
});

const TASKS = ['hook-startup', 'evidence-put-5mb', 'canvas-patch-apply', 'wiki-build', 'record-append-20k', 'asks-raise-answer'];

test(`${ID} budget task definitions: the frozen tasks of six disjoint benchmarks (${TASKS.join(', ')}) are each defined, and no two of them in a common file`, () => {
  const where = new Map(TASKS.map((task) => [task, []]));
  for (const { path, text } of jsonFiles(copy, (path) => !/^(?:node_modules|tests|docs|reports)\//.test(path))) {
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      continue;
    }
    const base = path.split('/').pop().replace(/\.jsonc?$/, '');
    const found = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (!Array.isArray(node) && Array.isArray(node.command)) {
        if (typeof node.id === 'string') found.add(node.id);
        else if (where.has(base)) found.add(base);
      }
      for (const child of Object.values(node)) walk(child);
    };
    walk(value);
    for (const task of TASKS) if (found.has(task)) where.get(task).push(path);
  }
  assert.deepEqual(TASKS.filter((task) => !where.get(task).length), [], `budget tasks defined nowhere outside tests/, docs/ and reports/: ${JSON.stringify(Object.fromEntries(where))}`);
  const shared = [];
  for (const [i, a] of TASKS.entries()) for (const b of TASKS.slice(i + 1)) {
    const common = where.get(a).filter((path) => where.get(b).includes(path));
    if (common.length) shared.push(`${a} and ${b} are both defined in ${common.join(', ')}`);
  }
  assert.deepEqual(shared, [], 'budget tasks of disjoint benchmarks share a definition file that two parallel PRs would both edit');
});
