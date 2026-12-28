import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { checks } from '../../../scripts/lanes.mjs';
import { CHECKOUT, CRITERIA, DIST, HOUR, git, gitText, linesStarting, node, plantTree, sha256, wasmPath } from './helpers.mjs';

const sizeNamed = (line, size) => new RegExp(`(?<![\\d,.])(?:${size}|${size.toLocaleString('en-US')})(?![\\d,.])`).test(line);

test(`${CRITERIA.lint} main's checkout tracks no player_bg.wasm under ${DIST}, and a change that adds one fails the lint lane's repo rules with a player-sets line naming the file, its size in bytes and its SHA-256`, { timeout: HOUR }, () => {
  const tracked = gitText(CHECKOUT, ['ls-files', '--', DIST]).split('\n').filter((path) => path.endsWith('/player_bg.wasm'));
  assert.deepEqual(tracked, [], `the checkout tracks no player_bg.wasm under ${DIST}`);

  const lint = checks.find(({ name }) => name === 'lint');
  assert.ok(lint?.commands.some((command) => command[0] === process.execPath && command[1] === 'scripts/repo-rules.mjs'), 'the lint lane in scripts/lanes.mjs runs scripts/repo-rules.mjs');

  const root = plantTree('lint');
  const clean = node(CHECKOUT, ['scripts/player-sets.mjs', '--root', root]);
  assert.equal(clean.status, 0, `the planted copy of the checkout, nothing added: player-sets exits 0\n${clean.shown}`);
  assert.ok(linesStarting(clean.stdout, 'PASS player-sets:').length > 0, `the planted copy of the checkout, nothing added: a PASS player-sets line\n${clean.shown}`);
  assert.deepEqual([...linesStarting(clean.stdout, 'FAIL player-sets:'), ...linesStarting(clean.stdout, 'BLOCKED player-sets:')], [], `the planted copy of the checkout, nothing added: no FAIL or BLOCKED player-sets line\n${clean.shown}`);

  const added = wasmPath('figure');
  const bytes = readFileSync(join(root, added));
  git(root, ['add', '--force', '--', added]);
  const lane = node(root, ['scripts/repo-rules.mjs']);
  const findings = linesStarting(lane.stdout, 'FAIL player-sets:').filter((line) => line.includes(added));
  assert.notEqual(lane.status, 0, `the lint lane's repo rules fail the change that adds ${added}\n${lane.shown}`);
  assert.equal(findings.length, 1, `one FAIL player-sets line names ${added}\n${lane.shown}`);
  assert.ok(findings[0].includes(sha256(bytes)), `the line names the file's SHA-256 ${sha256(bytes)}: ${findings[0]}`);
  assert.ok(sizeNamed(findings[0], bytes.length), `the line names the file's size, ${bytes.length} bytes: ${findings[0]}`);
});
