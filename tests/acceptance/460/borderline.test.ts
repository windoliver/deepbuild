import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, it } from 'vitest';
import {
  AC, MODEL, SETTINGS, TIMEOUT, TOOL, asksOf, failsNaming, fixtureHash, fixtureName, none, obj, perceptualOf, perceptualOracleBuilt, perceptualRow,
  perceptualWorld, reasonOf, runOracleLane, show, softTool, studioDoc, studioPicture, toolResult, writeWorld, type JsonObject, type PerceptualWorld,
} from './helpers.ts';

const BORDER = fixtureName('borderline');
const MOVED = fixtureName('moved-baseline');
const DIFFERS = studioPicture({ patches: [{ box: [16, 16, 32, 48], color: [0.1, 0.8, 0.1] }] });

function borderlineWorld(): PerceptualWorld {
  const doc = studioDoc('borderline');
  const w = perceptualWorld();
  writeWorld(w, [perceptualRow(w, {
    slug: 'borderline', doc,
    perceptual: { pooling: 'subject', subject: 'subject', baseline: { fixture_hash: fixtureHash(doc, SETTINGS), flip: 0, gmsd: 0, delta_e: 0 } },
  })], { ours: { [BORDER]: DIFFERS }, tool: { [BORDER]: studioPicture() } }, { lane: { review: [process.execPath, MODEL] } });
  return w;
}

function borderlineFaults(record: JsonObject): string[] {
  const tool = softTool(record, BORDER);
  const p = (tool['perceptual'] ?? {}) as JsonObject;
  const flip = Number(p['flip']);
  const failures: string[] = [];
  if (!(flip > 0.03 && flip < 0.95)) failures.push(`${BORDER}: its FLIP ${String(p['flip'])} isn't between its baseline's 0 + 0.03 and its ceiling 0.95`);
  if (tool['verdict'] !== 'FAIL' || p['verdict'] !== 'FAIL') failures.push(`${BORDER}: reads ${String(tool['verdict'])} (${reasonOf(tool)}), its frame ${String(p['verdict'])}, not FAIL with the model's reading attached`);
  if (!String(((p['reading'] ?? {}) as JsonObject)['says'] ?? '').includes('acceptable')) failures.push(`${BORDER}: no model reading of "acceptable" is attached: ${show(p['reading'])}`);
  return failures;
}

it(`${AC[10]} a frame whose FLIP sits between its baseline and its ceiling stays FAIL with a stub model's reading of "acceptable" attached`, () => {
  const w = borderlineWorld();
  perceptualOracleBuilt();
  none(borderlineFaults(runOracleLane(w)), 'the borderline frame');
}, TIMEOUT);

it(`${AC[10]} planted review_decides: a lane that lets a reading of "acceptable" pass the borderline frame fails this test, naming the fixture`, () => {
  const w = borderlineWorld();
  perceptualOracleBuilt();
  failsNaming(borderlineFaults(runOracleLane(w, { planted: 'review_decides' })), BORDER, 'the planted lane');
}, TIMEOUT);

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=acceptance', '-c', 'user.email=acceptance@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout.trim();
}

it(`${AC[10]} a change that edits a fixture's document and also replaces its baseline is judged on the merge base's baseline, fails on it and raises one ask to move the baseline`, () => {
  const w = perceptualWorld({ repo: true });
  const repo = dirname(w.suite);
  const before = studioDoc('moved-baseline');
  const kept = { fixture_hash: fixtureHash(before, SETTINGS), flip: 0, gmsd: 0, delta_e: 0 };
  const row = perceptualRow(w, { slug: 'moved-baseline', doc: before, perceptual: { pooling: 'subject', subject: 'subject', baseline: kept } });
  writeWorld(w, [row], { ours: { [MOVED]: DIFFERS }, tool: { [MOVED]: studioPicture() } });
  git(repo, ['init', '-q', '-b', 'main']);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'the merge base']);
  const base = git(repo, ['rev-parse', 'HEAD']);

  const after = studioDoc('moved-baseline', [0.25, 0.5, 0.8, 1]);
  writeFileSync(String(row['document']), JSON.stringify(after, null, 2));
  const hash = fixtureHash(after, SETTINGS);
  const replaced = { fixture_hash: hash, flip: 0.9, gmsd: 0.9, delta_e: 50 };
  const suite = JSON.parse(readFileSync(w.suite, 'utf8')) as { fixtures: JsonObject[] };
  const fixture = suite.fixtures.find((f) => f['name'] === MOVED) as JsonObject;
  fixture['perceptual'] = { ...(fixture['perceptual'] as JsonObject), baseline: replaced };
  writeFileSync(w.suite, `${JSON.stringify(suite, null, 2)}\n`);
  git(repo, ['checkout', '-q', '-b', 'change']);
  git(repo, ['commit', '-q', '-am', 'the change: a document edit and a replaced baseline']);

  perceptualOracleBuilt();
  const record = runOracleLane(w, { base });
  const tool = toolResult(record, MOVED);
  const p = perceptualOf(tool, MOVED);
  expect(tool['verdict'], `judged on the merge base's baseline: ${show(p, 1200)}`).toBe('FAIL');
  expect(p['baseline'], 'the baseline that judged is the merge base\'s').toEqual(kept);
  const moves = asksOf(record).filter((a) => String(a['id']).startsWith('oracle:baseline-move:'));
  expect(moves.length, `one ask to move the baseline: ${show(record['asks'], 1500)}`).toBe(1);
  expect(obj(moves[0], 'the move ask')).toMatchObject({ id: `oracle:baseline-move:${hash}`, tool: TOOL, what: expect.any(String), fixtures: [MOVED], fixture_hash: hash, from: kept, to: replaced });
}, TIMEOUT);
