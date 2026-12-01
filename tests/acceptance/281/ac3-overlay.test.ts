import { describe, expect, it } from 'vitest';
import {
  FULL, Script, TIMEOUT, copyOf, failsNaming, isObject, none, obj, presented, putEvidence, rendersOf, runShow, scenario, show, useBuilds, useChildren, useTemp, type Copy, type JsonObject,
} from '../549/helpers.ts';
import { messageFailures, refusedNaming } from '../552/helpers.ts';
import { DELAY, DOC, EARLY_STEPS, LAG_READ, LATENCY_MS, LOGIC, OVERLAY_STEPS, RATE, STEP_MS, paddle, programs, rally, withRead } from './fixtures.ts';
import { AC, median, overlayOf, showAndCall, type Lag } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const temp = useTemp();
useChildren();

const PLAYERS = 3;
const SEED = 281;
const RENDER_AT_S = 10;
const LOG_STEPS = 300;
const trio = (): JsonObject => paddle(DOC.trio, { players: PLAYERS });
const copies = (reply: JsonObject, what: string): Copy[] => (Array.isArray(reply['copies']) ? reply['copies'] : []).map((c, i) => copyOf(c, `${what}: copies[${i}]`)).sort((a, b) => a.player - b.player);
const delayed = (what: string, o: { steps: number; log?: boolean; renderBack?: { player: number; t: number }[]; planted?: string }): Promise<JsonObject> => showAndCall(builds.show(), temp(), what, {
  document: trio(), programs: programs(), ...(o.planted ? { planted: o.planted } : {}),
  call: { call: 'match', steps: o.steps, plays: rally(PLAYERS, EARLY_STEPS) as unknown as JsonObject, relay: { seed: SEED, latency: [...LATENCY_MS], ...(o.log ? { log: true } : {}) }, ...(o.renderBack ? { render_back: o.renderBack } : {}) },
});

function clocksOf(all: readonly Copy[], what: string): number[][] {
  return all.map((c) => {
    expect(c.ranAt, `${what}: copy ${c.player} reports when it ran each step (ran_at)`).not.toBeNull();
    return c.ranAt!.map((t) => t * 1000 + LATENCY_MS[c.player - 1]!);
  });
}
function lagsByClocks(all: readonly Copy[], what: string): Lag[] {
  const clocks = clocksOf(all, what);
  const mine = clocks[0]!;
  return all.slice(1).map((peer) => {
    const theirs = clocks[peer.player - 1]!;
    const upTo = Math.min(mine.length, theirs.length);
    expect(upTo, `${what}: copies 1 and ${peer.player} each ran at least a second of match steps`).toBeGreaterThanOrEqual(RATE);
    const behind = median(Array.from({ length: RATE }, (_, i) => mine[upTo - RATE + i]! - theirs[upTo - RATE + i]!));
    return { player: peer.player, lag: LATENCY_MS[0] + LATENCY_MS[peer.player - 1]! - behind };
  });
}
function lagsByArrivals(reply: JsonObject, all: readonly Copy[], what: string): Lag[] {
  const mine = clocksOf(all, what)[0]!;
  const log = (isObject(reply['relay']) && Array.isArray(reply['relay']['log']) ? reply['relay']['log'] : []).filter(isObject);
  expect(log.length, `${what}: relay.log holds every frame the test relay carried`).toBeGreaterThan(0);
  return all.slice(1).map((peer) => {
    const arrived = new Map<number, number>();
    for (const row of log) {
      if (row['player'] !== peer.player || row['to'] !== 1 || typeof row['delivered'] !== 'number') continue;
      for (let k = Number(row['first']); k < Number(row['first']) + Number(row['count']); k++) if (!(arrived.get(k)! <= row['delivered'] * 1000)) arrived.set(k, row['delivered'] * 1000);
    }
    const last = Array.from({ length: RATE }, (_, i) => mine.length - RATE + i).filter((k) => arrived.has(k) && k >= DELAY);
    expect(last.length, `${what}: the relay's log shows when player ${peer.player}'s messages for copy 1's last second of steps arrived`).toBeGreaterThanOrEqual(RATE / 2);
    return { player: peer.player, lag: median(last.map((k) => arrived.get(k)! - mine[k - DELAY]!)) };
  });
}

describe(`${AC[3]} the match overlay shows each peer's lag, the app's own, and a peer's lag never reaches the piece, logic or a message`, () => {
  it(`${AC[3]} with the test relay delaying player 2's messages by 80 ms and player 3's by 20 ms, copy 1's match overlay shows each peer's lag as the relay's delay less how far copy 1's match clock runs behind that peer's, within one step length`, async () => {
    const what = 'AC3 the delayed match';
    const reply = await delayed(what, { steps: OVERLAY_STEPS, log: true });
    const all = copies(reply, what);
    expect(all.map((c) => [c.player, c.ran, c.end]), `${what}: three copies each run ${OVERLAY_STEPS} match steps`).toEqual([[1, OVERLAY_STEPS, null], [2, OVERLAY_STEPS, null], [3, OVERLAY_STEPS, null]]);
    const shown = overlayOf(all[0]!.raw['overlay'], `${what}: copy 1`);
    const want = lagsByClocks(all, what);
    const arrivals = lagsByArrivals(reply, all, what);
    const f: string[] = [];
    if (JSON.stringify(shown.map((l) => l.player)) !== JSON.stringify([2, 3])) f.push(`copy 1's overlay names players ${show(shown.map((l) => l.player))}, not its peers 2 and 3`);
    for (const w of want) {
      const got = shown.find((l) => l.player === w.player);
      const arrived = arrivals.find((l) => l.player === w.player)!;
      if (got && Math.abs(got.lag - w.lag) > STEP_MS) f.push(`copy 1's overlay shows player ${w.player}'s lag as ${got.lag.toFixed(1)} ms, not within one step length (${STEP_MS.toFixed(1)} ms) of ${w.lag.toFixed(1)} ms, the relay's ${LATENCY_MS[w.player - 1]} ms delay less how far copy 1's clock runs behind copy ${w.player}'s`);
      if (got && Math.abs(got.lag - arrived.lag) > STEP_MS) f.push(`copy 1's overlay shows player ${w.player}'s lag as ${got.lag.toFixed(1)} ms, not within one step length of ${arrived.lag.toFixed(1)} ms, the median over its last second of how long after it ran step k - ${DELAY} that player's message for step k arrived in the relay's log`);
      if (Math.abs(arrived.lag - w.lag) > STEP_MS) f.push(`the harness's two readings of player ${w.player}'s lag differ: ${w.lag.toFixed(1)} ms by the copies' clocks, ${arrived.lag.toFixed(1)} ms by the relay's log`);
    }
    if (want.length === 2 && !(want[0]!.lag - want[1]!.lag > STEP_MS)) f.push(`the harness's own reading gives player 2 a lag of ${want[0]!.lag.toFixed(1)} ms and player 3 ${want[1]!.lag.toFixed(1)} ms, too close to tell a peer's lag from another's`);
    for (const c of all) if ('lag' in (c.record?.raw ?? {}) || JSON.stringify(c.record?.track ?? []).includes('"lag"')) f.push(`copy ${c.player}'s record holds a lag`);
    console.log(`${AC[3]} copy 1's overlay ${JSON.stringify(shown)} beside the harness's reading ${JSON.stringify(want.map((w) => ({ player: w.player, lag: Math.round(w.lag * 10) / 10 })))}`);
    none(f, 'copy 1\'s match overlay beside the test relay\'s delays');
  }, TIMEOUT);

  it(`${AC[3]} a render-back of the piece's own layer while the overlay shows each peer's lag is the layer of the same step in a match with no delay: it shows no overlay`, async () => {
    const what = 'AC3 the render-back';
    const during = await delayed(what, { steps: OVERLAY_STEPS, renderBack: [{ player: 1, t: RENDER_AT_S }] });
    const row = rendersOf(during, `${what}: the delayed match`)[0];
    expect(row, `${what}: one render-back came back`).toBeDefined();
    const raw = obj((during['renders'] as JsonObject[])[0], `${what}: renders[0]`);
    const shown = overlayOf(raw['overlay'], `${what}: renders[0] (the app's overlay at ${RENDER_AT_S} s)`);
    expect(shown.map((l) => l.player), `${what}: at ${RENDER_AT_S} s the app's overlay shows both peers' lags`).toEqual([2, 3]);
    expect(shown[0]!.lag - shown[1]!.lag, `${what}: the overlay shows player 2 later than player 3: ${show(shown)}`).toBeGreaterThan(STEP_MS);
    const plain = await showAndCall(builds.show(), temp(), `${what}: the match with no delay`, {
      document: trio(), programs: programs(),
      call: { call: 'match', steps: OVERLAY_STEPS, plays: rally(PLAYERS, EARLY_STEPS) as unknown as JsonObject, relay: { seed: SEED }, render_back: [{ player: 1, t: (row!.step + 0.5) / RATE }] },
    });
    const same = rendersOf(plain, `${what}: the match with no delay`)[0]!;
    expect(same.step, `${what}: the match with no delay is drawn at the same step`).toBe(row!.step);
    expect(row!.sha256, `${what}: the piece's own layer at step ${row!.step}, while the app's overlay showed ${show(shown)}, is pixel for pixel the layer of a match with no delay`).toBe(same.sha256);
  }, TIMEOUT);

  it(`${AC[3]} a logic item that names a peer's lag is refused at check, naming the item, where the same piece without that read is presented`, async () => {
    const what = 'AC3 the logic item that reads a peer\'s lag';
    const evidence = temp();
    for (const p of programs()) putEvidence(evidence, p.bytes);
    const s = new Script();
    const honest = s.present(DOC.trio, trio());
    const planted = s.present(DOC.lagging, withRead(paddle(DOC.lagging, { players: PLAYERS }), LAG_READ));
    const r = await runShow(builds.show(), scenario({ evidence, docs: [{ id: DOC.trio }, { id: DOC.lagging }], calls: s.calls }), what);
    presented(r[honest], `${what}: the piece without that read`);
    const f = refusedNaming(r[planted], LOGIC, what);
    if (!JSON.stringify(r[planted]?.['issues'] ?? []).includes(LAG_READ)) f.push(`${what}: no issue names the read ${LAG_READ}: ${show(r[planted]?.['issues'], 600)}`);
    none(f, 'the logic item that names a peer\'s lag is refused at check, naming it');
  }, TIMEOUT);

  it(`${AC[3]} a planted module that puts its lag readings into its messages fails on the relay's log, naming the field, where the shipped module's messages hold none`, async () => {
    const what = 'AC3 the relay\'s log';
    none(messageFailures(await delayed(`${what}: the shipped module`, { steps: LOG_STEPS, log: true }), `${what}: the shipped module`), 'no message of the shipped module holds a lag');
    const planted = await delayed(`${what}: the planted module`, { steps: LOG_STEPS, log: true, planted: 'net_sends_lag' });
    failsNaming(messageFailures(planted, `${what}: the planted module`), [/the field lag\b/], 'the module that puts its lag readings into its messages');
  }, TIMEOUT);
});
