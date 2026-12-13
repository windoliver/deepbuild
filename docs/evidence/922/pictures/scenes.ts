import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { PATH, RUNS, SEED, STRONG, WALL_SOLIDS, WEAK, WIN, WIN_BAND, fighter, rangeArena, waveArena, wallArena } from '../../tests/acceptance/922/fixtures.ts';
import {
  DRIVE_PLANTS, TIMEOUT, blockedAt, fighterRuns, fireStamps, keep, locked, logicBin, ownPlay, planted, playtest, prebuild, shotsOf, stage, stateOfReply, won,
  type RunPlay, type Stage,
} from '../../tests/acceptance/922/helpers.ts';

prebuild(() => { logicBin(); });

const OUT = new URL('./scenes.json', import.meta.url);
const out: Record<string, unknown> = {};
const r2 = (v: number): number => Math.round(v * 100) / 100;
const outcome = (r: { outcome: string; failures: { message: string }[] }) => ({ outcome: r.outcome, failures: r.failures.map((f) => f.message) });

async function track(s: Stage, at: string, x: RunPlay, every: number) {
  const reply = await ownPlay(s.pool, at, { seed: x.seed, span: { steps: Number(x.run.reply['steps']) }, track: x.run.reply['entries'], values: Object.values(PATH), frames: [] });
  const st = stateOfReply(reply);
  const hp = ((reply['values']?.[PATH.hp] as unknown[]) ?? []).map((v) => Number((v as number[])[0]));
  const kept = (k: number) => k % every === 0;
  return {
    seed: x.seed,
    fires: fireStamps(x.run.reply, 60),
    pos: st.pos.filter((_, k) => kept(k)).map((u) => u.map((p) => [r2(p[0]), r2(p[2])])),
    yaw: st.yaw.filter((_, k) => kept(k)).map(r2),
    alive: st.alive.filter((_, k) => kept(k)),
    hp: hp.filter((_, k) => kept(k)),
    wave: st.wave.filter((_, k) => kept(k)),
    left: st.enemiesAlive.filter((_, k) => kept(k)),
    errors: shotsOf(st).map((x) => r2(x.error)),
    won: won(reply),
    blocked: every === 1 ? st.pos.map((_, k) => blockedAt(st, k, WALL_SOLIDS)) : [],
  };
}

async function wall(s: Stage, runs: number) {
  const { at, b } = await keep(wallArena(60));
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [fighter()], runs, seed: SEED, span: { steps: 600 }, play: await locked(b) });
  return { result: outcome(r), runs: await Promise.all(fighterRuns(s, at, from, runs).map((x) => track(s, at, x, 1))) };
}

async function waves(s: Stage) {
  const { at, b } = await keep(waveArena());
  const from = s.plays.length;
  const bots = [fighter(STRONG, { share: { win: [...WIN_BAND] } }), fighter(WEAK, { expect: { win: 'miss' } })];
  const r = await playtest(s, { piece: at, bots, runs: RUNS, seed: SEED, span: { steps: 1800 }, goals: WIN, play: await locked(b) });
  const side = async (reaction: number) => {
    const xs = fighterRuns(s, at, from, RUNS, reaction);
    return { won: xs.map((x) => won(x.run.reply)), first: await Promise.all(xs.slice(0, 4).map((x) => track(s, at, x, 6))) };
  };
  return { result: outcome(r), strong: await side(Number(STRONG['reaction'])), weak: await side(Number(WEAK['reaction'])) };
}

async function range(s: Stage) {
  const { at, b } = await keep(rangeArena());
  const from = s.plays.length;
  await playtest(s, { piece: at, bots: [fighter()], runs: RUNS, seed: SEED, span: { steps: 600 }, play: await locked(b) });
  return (await Promise.all(fighterRuns(s, at, from, RUNS).map((x) => track(s, at, x, 600)))).flatMap((t) => t.errors);
}

it('plays the fighter scenes the pictures draw', async () => {
  const s = await stage();
  out['wall'] = await wall(s, 3);
  out['wallSkips'] = await wall(await planted(DRIVE_PLANTS.skipsSight), 1);
  writeFileSync(OUT, JSON.stringify(out));
  out['errors'] = await range(s);
  writeFileSync(OUT, JSON.stringify(out));
  out['waves'] = await waves(s);
  writeFileSync(OUT, JSON.stringify(out));
}, TIMEOUT);
