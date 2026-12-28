import { beforeAll, expect, test } from 'vitest';
import { AC, HELD_OUT_SEED, Pool, TIMEOUT, cleanCrawler, crawlerPlaytest, gateRun, heldOutOf, heldOutRun, macOnly, openHub, runSeed, shown, type Obj } from './helpers.ts';
import { pieceOf } from '../555/helpers.ts';

let pool: Pool;
beforeAll(async () => { macOnly(); pool = await Pool.open(2); }, TIMEOUT);

const HELD_OUT = 3;

test(`${AC[4]} each held-out run replays from its listed seed to its track's hash`, async () => {
  const hub = await openHub(pool);
  const piece = cleanCrawler();
  const gate = await gateRun(hub, crawlerPlaytest(piece, { runs: 2, held_out: HELD_OUT }));
  for (const [i, listed] of heldOutOf(gate, 1, HELD_OUT).entries()) {
    const played = pool.log.find((p) => p.call['bot'] && p.call['seed'] === listed.seed && p.reply['track'] === listed.track);
    expect(played, `${heldOutRun(0, i)} lists the track a replica recorded on its listed seed ${listed.seed}`).toBeDefined();
    const { bot: _bot, ...again } = played!.call;
    const replayed = await pool.play({ ...again, seed: listed.seed, track: played!.reply['entries'], piece: pieceOf(piece) });
    expect([replayed['track'], listed.replay], `${heldOutRun(0, i)} replays from seed ${listed.seed} to its track's hash`).toEqual([listed.track, listed.track]);
    expect(replayed['final'], `${heldOutRun(0, i)} replays to the state it ended in`).toBe(played!.reply['final']);
  }
  expect(gate.failures.filter((f) => f.message.startsWith('playtest.replay')), shown(gate)).toEqual([]);
}, TIMEOUT);

test(`${AC[4]} twin: a result that lists a seed other than the one played fails playtest.replay, naming the run`, async () => {
  const lied = runSeed(HELD_OUT_SEED, 1);
  const other = runSeed(HELD_OUT_SEED, 1000);
  const playsAnother = { hub: (call: Obj) => pool.hub(call['bot'] && call['seed'] === lied ? { ...call, seed: other } : call) } as unknown as Pool;
  const hub = await openHub(playsAnother);
  const gate = await gateRun(hub, crawlerPlaytest(cleanCrawler(), { runs: 2, held_out: HELD_OUT }));
  expect(gate.outcome, shown(gate)).toBe('failed');
  const replay = gate.failures.filter((f) => f.message.startsWith('playtest.replay'));
  expect([...new Set(replay.map((f) => f.test))], shown(gate)).toEqual([heldOutRun(0, 1)]);
  expect(replay[0]!.message).toContain(String(lied));
}, TIMEOUT);
