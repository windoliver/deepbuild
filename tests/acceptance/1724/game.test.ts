import { afterEach, describe, expect, it } from 'vitest';
import { t26 } from '../806/helpers.ts';
import { FINAL, PRESSES, SIZE as GAME_SIZE, game, program } from '../1164/helpers.ts';
import { AC, GAME_DOC, TEST_MS, cleanup, hubCanvasCore, judged, modulesOf, openRun, prerequisites, putEvidence, runsOn, specYaml, verdictsOf, type DocCheck, type Run } from './helpers.ts';

afterEach(cleanup, 120_000);

const policy = { kind: 'policy', presses: PRESSES.map((p) => ({ key: p.key, t: `${p.s}s` })) };
const checks = (board: readonly number[]): DocCheck[] => [
  { name: 'game-determinism', kind: 'logic.determinism', doc: GAME_DOC, input: { at_times: ['0s', '6s', '12s'], compare: 'same_machine' } },
  { name: 'game-playtest', kind: 'playtest', doc: GAME_DOC, input: { bot: policy, seeds: [1164], runs: 1, replay: true, expect: { 'rules.board': [...board], 'rules.winner': 1 } } },
];
const NAMES = ['game-determinism', 'game-playtest'];

async function gameRun(who: string, board: readonly number[], label: string): Promise<{ r: Run; claim: string; shown: t26.Outcome }> {
  prerequisites(who);
  const rules = program('rules');
  const r = await openRun(specYaml(checks(board)), label, (home) => { putEvidence(home, rules.bytes); });
  await t26.callTool(r.stand, 'deep_kinds', { op: 'sheet' }, 600_000);
  const shown = await t26.callTool(r.stand, 'deep_show', { doc: GAME_DOC, document: JSON.stringify(game(rules.sha)), t: '0s', size: GAME_SIZE, include: ['issues'] }, 900_000);
  const claimed = await t26.callTool(r.stand, 'deep_claim', { task_ref: `task:${t26.ulid()}`, attempt: 1, commit: r.commit, scope: 'session' }, 600_000);
  for (const name of NAMES) await t26.callTool(r.stand, 'deep_run', { check: name, claim: null }, 900_000);
  const v = (claimed.value ?? {}) as t26.Line;
  const claim = String(v['claim'] ?? v['handle'] ?? (v['id'] ? `claim:${String(v['id'])}` : ''));
  expect(claim, `${who} deep_claim of the game names its claim: ${JSON.stringify(claimed.reply).slice(0, 600)}`).toMatch(/^claim:/);
  return { r, claim, shown };
}

const logic = (): boolean => modulesOf(hubCanvasCore()!).includes('logic');

describe(`${AC.game} the game run reads BLOCKED naming #171 without logic, and PASS with it only on #1164's end state and the bot's replayed playtest runs`, () => {
  it(`${AC.game} in a build without logic the game run reads BLOCKED with one unblock ask naming #171, never PASS`, async () => {
    prerequisites(AC.game);
    if (logic()) throw Error(`BLOCKED: ${AC.game} this branch needs the hub's canvas core built without logic (cargo build --locked -p deep-show --features test-leave-out-logic); ${hubCanvasCore()} has it`);
    const { r, claim } = await gameRun(AC.game, FINAL, 'game-blocked');
    const { events, verdict } = await judged(r, claim, NAMES);
    expect(verdictsOf(events, claim).some((v) => v.data['outcome'] === 'PASS'), `${AC.game} ${claim} is never PASS without logic`).toBe(false);
    expect(String(verdict?.data['outcome']), `${AC.game} ${claim}'s verdict: ${JSON.stringify(verdict?.data ?? 'none').slice(0, 900)}`).toBe('BLOCKED');
    const asks = events.filter((e) => e.log_pos > r.since && e.kind === 'ask.created');
    expect(asks.map((e) => String(e.data['kind'])), `${AC.game} the run's asks: ${JSON.stringify(asks.map((e) => e.data)).slice(0, 900)}`).toEqual(['unblock']);
    expect(JSON.stringify(asks[0]!.data), `${AC.game} the unblock ask names #171`).toMatch(/#171\b/);
  }, TEST_MS);

  it(`${AC.game} with logic the game run reads PASS on #1164's board end state, its determinism and playtest runs each replayed`, async () => {
    prerequisites(AC.game);
    if (!logic()) throw Error(`BLOCKED: ${AC.game} this branch needs the hub's default canvas core, with logic; ${hubCanvasCore()} lacks it`);
    const { r, claim, shown } = await gameRun(AC.game, FINAL, 'game-pass');
    expect(shown.isError || shown.protocolError, `${AC.game} the game's deep_show is answered without isError: ${JSON.stringify(shown.value).slice(0, 600)}`).toBe(false);
    const { events, verdict } = await judged(r, claim, NAMES);
    const runs = runsOn(events, claim);
    for (const name of NAMES) {
      const mine = runs.filter((x) => x.check.includes(name));
      expect(mine.length > 0 && mine.every((x) => x.outcome === 'passed'), `${AC.game} ${claim}'s runs of ${name}: ${JSON.stringify(mine.map((x) => x.finished?.data ?? 'unfinished')).slice(0, 900)}`).toBe(true);
      expect(mine.every((x) => /replay/.test(JSON.stringify(x.finished?.data ?? {}))), `${AC.game} each run of ${name} is replayed, its finish naming the replay`).toBe(true);
    }
    const playtest = JSON.stringify(runs.filter((x) => x.check.includes('game-playtest')).map((x) => x.finished?.data ?? {}));
    expect(playtest, `${AC.game} the playtest run names #1164's board end state`).toContain(JSON.stringify(FINAL));
    expect(String(verdict?.data['outcome']), `${AC.game} ${claim}'s verdict`).toBe('PASS');
    expect(events.filter((e) => e.log_pos > r.since && e.kind === 'ask.created').length, `${AC.game} the passing game run raises no ask`).toBe(0);
  }, TEST_MS);

  it(`${AC.game} planted: with logic, a playtest expecting another end state reads FAIL, never PASS`, async () => {
    prerequisites(AC.game);
    if (!logic()) throw Error(`BLOCKED: ${AC.game} this twin needs the hub's default canvas core, with logic; ${hubCanvasCore()} lacks it`);
    const other = [1, 1, 0, 2, 2, 0, 0, 0, 1];
    const { r, claim } = await gameRun(AC.game, other, 'game-planted');
    const { events, verdict } = await judged(r, claim, NAMES);
    expect(verdictsOf(events, claim).some((v) => v.data['outcome'] === 'PASS'), `${AC.game} ${claim}, expecting ${JSON.stringify(other)}, is never PASS`).toBe(false);
    expect(String(verdict?.data['outcome']), `${AC.game} ${claim}'s verdict`).toBe('FAIL');
  }, TEST_MS);
});
