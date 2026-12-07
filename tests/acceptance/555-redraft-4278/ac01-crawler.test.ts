import { describe, expect, it } from 'vitest';
import { played } from '../184/helpers.ts';
import {
  AC, DOC, Pool, STEP_60, TIMEOUT, canon, firstStep, kindOf, lockPlay, macOnly, none, openHub, pieceOf, putPiece, rowOf, runPlaytest,
  runSeed, scalar, shown, valuesOf, type Obj, type Played,
} from '../555/helpers.ts';
import {
  CLASS, DESCENDER_BAND, EXPLORER, FLOORS, LEGAL, PATH, RUNS, SEED, SIZE, SPAN_STEPS, WAITING_BAND, crawlerInput, crawlerPiece, crawlerPlay,
  crawlerProgram,
} from '../555/programs.ts';

const DEEP = (v: number): boolean => v >= 3;
const DEAD = (v: number): boolean => v >= 1;
const Z = 1.96;
const LOOKS = [RUNS, 2 * RUNS, 4 * RUNS, 8 * RUNS];

interface Run { b: number; i: number; seed: number; play: Played; replays: Played[] }

function wilson(k: number, n: number): [number, number] {
  const p = k / n;
  const z2 = Z * Z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (Z / (1 + z2 / n)) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

function runsPlayedByEachBot(log: Played[], input: Obj): Run[][] {
  const mine = log.filter((p) => p.piece === input['piece']);
  return (input['bots'] as Obj[]).map((bot, b) => {
    const runs: Run[] = [];
    for (let i = 0; i <= LOOKS[LOOKS.length - 1]!; i++) {
      const seed = runSeed(input['seed'] as number, i);
      const play = mine.find((p) => kindOf(p.call['bot']) === kindOf(bot) && p.call['seed'] === seed && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
      if (!play) continue;
      played(play.reply, `bot ${b} run ${i}`);
      const replays = mine.filter((p) => !p.call['bot'] && p.call['seed'] === seed && Array.isArray(p.call['track']) && canon(p.call['track']) === canon(play.reply['entries']));
      runs.push({ b, i, seed, play, replays });
    }
    return runs;
  });
}

const reaches = (r: Run, path: string, goal: (v: number) => boolean): boolean => firstStep(valuesOf(r.play.reply, path), goal) >= 0;

function looksTheDescenderOwes(runs: Run[], gaps: string[]): number {
  let before = 'none: it is read first at 20 runs';
  for (const n of LOOKS) {
    const first = runs.filter((r) => r.i < n);
    if (first.length < n) {
      gaps.push(`the descender played ${runs.length} runs, not runs 0 to ${n - 1}; its band on deep at the look before: ${before}, an interval that crosses 0.9, so it plays as many runs again`);
      return n;
    }
    const k = first.filter((r) => reaches(r, PATH.depth, DEEP)).length;
    const [lo, hi] = wilson(k, n);
    const band = `${k} of ${n} runs reach deep, interval ${lo.toFixed(3)} to ${hi.toFixed(3)} against [0.9, 1]`;
    if (lo >= 0.9 && hi <= 1) return n;
    before = band;
    if (hi < 0.9) { gaps.push(`the descender's band reads outside: ${band}, so the playtest can't pass`); return n; }
    if (n === LOOKS[LOOKS.length - 1]) { gaps.push(`the descender's band is still undecided at its last look: ${band}, which is INCONCLUSIVE, not a pass`); return n; }
  }
  return LOOKS[LOOKS.length - 1]!;
}

describe(`${AC[1]} the crawler passes its playtest of 20 runs each by the descender, the explorer, the seeded legal bot and the waiting policy, the descender's band read with its error (blind redraft for #4278)`, () => {
  it(`${AC[1]} the bands and the expectation hold, the descender plays a look more while its interval crosses 0.9, every run counts in testsRun, a run reaching no goal plays 4,000 steps, every run replays to the same hashes`, async () => {
    macOnly();
    const play = await lockPlay(crawlerPlay());
    const piece = putPiece(DOC.crawler, crawlerPiece(crawlerProgram('clean'), 'clean'));
    const input = crawlerInput(piece, play, [DESCENDER_BAND, EXPLORER, LEGAL, WAITING_BAND]);
    const pool = await Pool.open(2);

    const shape: string[] = [];
    for (let i = 0; i < RUNS; i++) {
      const seed = runSeed(SEED, i);
      const r = await pool.play({ piece: pieceOf(piece), seed, piece_seed: 'run', span: { steps: 1 }, values: [PATH.grid, PATH.rooms, PATH.depth], frames: [] });
      if (r['ok'] !== true) { shape.push(`seed ${seed}: the replica didn't play the crawler: ${canon(r).slice(0, 400)}`); continue; }
      const grid = (valuesOf(r, PATH.grid)?.[0] ?? []) as number[];
      const count = (v: number): number => grid.filter((x) => x === v).length;
      if (grid.length !== SIZE * SIZE) shape.push(`seed ${seed}: the floor holds ${grid.length} cells, not ${SIZE * SIZE}`);
      if (count(CLASS.locked) !== 1 || count(CLASS.key) !== 1 || count(CLASS.exit) !== 1) shape.push(`seed ${seed}: floor 1 holds ${count(CLASS.locked)} locked, ${count(CLASS.key)} key and ${count(CLASS.exit)} exit cells, not one each`);
      const rooms = (valuesOf(r, PATH.rooms)?.[0] ?? []) as number[];
      if (rooms.length !== FLOORS || rooms.some((n) => n < 6 || n > 10)) shape.push(`seed ${seed}: the floors' rooms are ${canon(rooms)}, not three counts of 6 to 10`);
      if (scalar(valuesOf(r, PATH.depth)?.[0]) !== 1) shape.push(`seed ${seed}: the hero doesn't start at depth 1`);
    }
    none(shape, 'the crawler\'s floors');

    const hub = await openHub(pool);
    const result = await runPlaytest(hub, input);
    expect(result.outcome, `the crawler's playtest passes: ${shown(result)}`).toBe('passed');

    const byBot = runsPlayedByEachBot(pool.log, input);
    const counts: string[] = [];
    const owed = [looksTheDescenderOwes(byBot[0]!, counts), RUNS, RUNS, RUNS];
    byBot.forEach((runs, b) => {
      const indexes = runs.map((r) => r.i);
      if (canon(indexes) !== canon(Array.from({ length: owed[b]! }, (_, i) => i))) counts.push(`bot ${b} (${kindOf((input['bots'] as Obj[])[b])}) played runs ${indexes.join(', ')}, not runs 0 to ${owed[b]! - 1} at hash(${SEED}, i)`);
    });
    const waiting = byBot[3]!;
    if (waiting.some((r) => !reaches(r, PATH.dead, DEAD))) counts.push(`the waiting policy's band [1, 1] on dead: only ${waiting.filter((r) => reaches(r, PATH.dead, DEAD)).length} of its ${waiting.length} runs die`);
    none(counts, 'the runs each bot played, read look by look');
    const total = owed.reduce((a, n) => a + n, 0);
    expect(result.testsRun, `testsRun counts every run the check played, the descender's added runs too: ${owed.join(' + ')}`).toBe(total);

    const runs = byBot.flat();
    const gaps: string[] = [];
    let noGoal = 0;
    for (const r of runs) {
      const name = `bot ${r.b} run ${r.i}`;
      const reply = r.play.reply;
      const depth = valuesOf(reply, PATH.depth);
      const dead = valuesOf(reply, PATH.dead);
      if (!depth || !dead) { gaps.push(`${name}: its play asked no values for ${PATH.depth} and ${PATH.dead}, which the goals read`); continue; }
      const steps = Number(reply['steps']);
      if (depth.length !== steps || dead.length !== steps) gaps.push(`${name}: values of ${depth.length} and ${dead.length} steps for a play of ${steps}`);
      const deepAt = firstStep(depth, DEEP);
      const deadAt = firstStep(dead, DEAD);
      if (r.b === 3 && deepAt >= 0) gaps.push(`${name}: the waiting policy's run reaches depth 3 at step ${deepAt}`);
      if (deepAt < 0 && deadAt < 0) noGoal++;
      if (deepAt < 0 && deadAt < 0 && (steps !== SPAN_STEPS || depth.length !== SPAN_STEPS)) gaps.push(`${name}: it reaches no goal and ends after ${steps} steps, not ${SPAN_STEPS}`);
      if (steps > SPAN_STEPS) gaps.push(`${name}: it plays ${steps} steps, past its span of ${SPAN_STEPS}`);
      if ((reply['entries'] as Obj[]).some((e) => e['writer'] !== 'bot')) gaps.push(`${name}: an entry of its track isn't the writer bot's`);
      if (!result.evidence.includes(String(reply['track']))) gaps.push(`${name}: its track ${String(reply['track'])} isn't in the result's evidence`);
      if (!r.replays.length) gaps.push(`${name}: its track ${String(reply['track'])} was never played again without its bot`);
      for (const rp of r.replays) {
        if (rp.reply['ok'] !== true) { gaps.push(`${name}: its replay answered ${canon(rp.reply).slice(0, 300)}`); continue; }
        if (rp.reply['track'] !== reply['track']) gaps.push(`${name}: its replay records track ${String(rp.reply['track'])}, not ${String(reply['track'])}`);
        if (canon(rp.reply['checkpoints']) !== canon(reply['checkpoints'])) gaps.push(`${name}: its replay's checkpoints differ from the run's`);
        if (rp.reply['final'] !== reply['final']) gaps.push(`${name}: its replay ends at ${String(rp.reply['final'])}, the run at ${String(reply['final'])}`);
      }
    }
    if (!noGoal) gaps.push('every run reached a goal, so the 4,000-step clause read no run (the legal bot\'s hero moves every step, never dies and rarely descends twice)');
    none(gaps, 'the crawler\'s runs, added ones too, as the replicas played and replayed them');

    const listed: string[] = [];
    for (const r of runs.filter((x) => x.b <= 2)) {
      const name = `bot ${r.b} run ${r.i}`;
      const reply = r.play.reply;
      const again = await pool.play({ piece: pieceOf(piece), seed: r.seed, piece_seed: r.play.call['piece_seed'] ?? 'own', span: { steps: Number(reply['steps']) }, track: reply['entries'], values: [PATH.legal, PATH.nlegal, PATH.refused], frames: [] });
      if (again['ok'] !== true || again['final'] !== reply['final']) { listed.push(`${name}: its track played again here doesn't reach its final hash: ${canon(again).slice(0, 300)}`); continue; }
      const rows = valuesOf(again, PATH.legal)!;
      const nRows = valuesOf(again, PATH.nlegal)!;
      const byStep = new Map<number, Obj[]>();
      for (const e of reply['entries'] as Obj[]) {
        const t = Number(e['t']);
        if (t % STEP_60 !== 0 || t < STEP_60) { listed.push(`${name}: an entry at t ${t} is stamped at no step after the first: ${canon(e)}`); continue; }
        byStep.set(t / STEP_60, [...(byStep.get(t / STEP_60) ?? []), e]);
      }
      for (const [k, es] of byStep) {
        const n = scalar(nRows[k - 1]);
        const list = Array.from({ length: n }, (_, j) => [0, 1, 2].map((c) => rowOf(rows[k - 1], 3 * j + c)).join(','));
        const row = rowMadeBy(es);
        if (!row) listed.push(`${name}: its entries at step ${k} are no one row's entry: ${canon(es)}`);
        else if (!list.includes(row)) listed.push(`${name}: its entries at step ${k} make row (${row}), which step ${k - 1} didn't list (${list.join(' | ')})`);
      }
      const refused = valuesOf(again, PATH.refused)!;
      if (scalar(refused[refused.length - 1]) !== 0) listed.push(`${name}: the crawler refused ${scalar(refused[refused.length - 1])} of its entries`);
      if (listed.length > 40) break;
    }
    none(listed, `the first-party bots' entries, added runs too, against the rows the crawler listed`);
  }, TIMEOUT);
});

function rowMadeBy(es: Obj[]): string | undefined {
  const on = (c: string): Obj[] => es.filter((e) => e['control'] === c);
  if (on('aim').length === es.length && es.length === 2) {
    const [press, release] = [...es].sort((a, b) => Number(a['seq']) - Number(b['seq']));
    const pv = press!['value'] as Obj;
    const rv = release!['value'] as Obj;
    if (pv?.['phase'] !== 'press' || rv?.['phase'] !== 'release' || pv['button'] !== 'primary' || rv['button'] !== 'primary') return undefined;
    if (!Array.isArray(pv['cell']) || canon(pv['cell']) !== canon(rv['cell'])) return undefined;
    return `0,${pv['cell'][0]},${pv['cell'][1]}`;
  }
  if (es.length === 1 && on('wait_key').length === 1) return '1,0,0';
  if (es.length === 1 && on('stairs').length === 1) return '2,0,0';
  return undefined;
}
