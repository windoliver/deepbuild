import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { CHECKOUT, ID, cleanEnv, sectionHash, sectionOrFail } from './helpers.mjs';

const ISSUE = 1445;

function taste(args) {
  const r = spawnSync(process.execPath, ['scripts/taste.mjs', ...args], { cwd: CHECKOUT, env: cleanEnv(), encoding: 'utf8', timeout: 300_000, maxBuffer: 1 << 28 });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`node scripts/taste.mjs ${args[0]} gave no JSON (exit ${r.status}): ${r.stderr.trim().split('\n').slice(-3).join(' ')}`);
  }
}

const hashesIn = (text) => new Set(text.match(/\b[0-9a-f]{64}\b/g) ?? []);

function judged(file, hash) {
  const { verdict, reads_as: readsAs } = taste(['verdict', '--record', file, '--now', new Date().toISOString()]);
  const onText = hashesIn(readFileSync(resolve(CHECKOUT, file), 'utf8')).has(hash);
  const why = verdict !== 'PASS' ? `taste.mjs gives it ${verdict}, read as ${readsAs}` : !onText ? `it names no sha256 ${hash} of the section's text as it stands` : null;
  return { file, why };
}

function recordsOfIssue() {
  return (taste(['lane']).records ?? []).filter((entry) => entry.issue === ISSUE).map((entry) => entry.file);
}

test(`${ID.taste} one taste call on the new section's text as it stands, by a person on the project, reads PASS in scripts/taste.mjs`, { timeout: 600_000 }, () => {
  const section = sectionOrFail(assert);
  const hash = sectionHash(section);
  const files = recordsOfIssue();
  assert.ok(files.length, `INCONCLUSIVE: git tracks no taste record for #${ISSUE}; record one person's call on ${section.doc}:${section.line} "${section.heading}", naming its text's sha256 ${hash}`);
  const results = files.map((file) => judged(file, hash));
  assert.ok(results.some(({ why }) => !why), `no taste record for #${ISSUE} is a passing call on the section's text: ${results.map(({ file, why }) => `${file}: ${why}`).join('; ')}`);
});

test(`${ID.taste} planted records for #1445, an agent's unapproved reading and a person's call on other text, each fail the check, naming why`, { timeout: 600_000 }, (t) => {
  const section = sectionOrFail(assert);
  const hash = sectionHash(section);
  const folder = mkdtempSync(join(tmpdir(), 'deep-1445-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const plant = (name, record) => {
    const file = join(folder, name, 'TASTE.json');
    mkdirSync(join(folder, name));
    writeFileSync(file, JSON.stringify({ issue: ISSUE, criterion: ID.taste, verdict: 'looks_right', ...record }));
    return file;
  };
  const reading = judged(plant('reading', { maker: { agent: { model: 'planted', session: null } }, text: { [hash]: section.heading } }), hash);
  const other = judged(plant('other-text', { maker: { person: 'a planted person' }, text: { ['0'.repeat(64)]: section.heading } }), hash);
  assert.match(reading.why ?? 'passed', /INCONCLUSIVE, read as reading/);
  assert.match(other.why ?? 'passed', /names no sha256/);
});
