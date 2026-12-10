import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { seedAsks } from '../34/helpers.ts';
import {
  appConfig, axProbe, binaries, CARD_RECORD, cleanup, Confirmer, confirmEnv, counts, FRAME_MS, fillerRecord, fromZero, ID, launchApp, noFailures, p95,
  press, referenceMac, relay, say, settled, startHub, stepStall, stopHub, tellApp, TICK_MS, waitFor, type Call, type Relay,
} from './helpers.ts';

afterAll(cleanup, 120_000);

const STEPS = 20;
const TAKEN_MS = 30_000;

const addressOf = (handle: string): string => `ask/${handle.replace(/^ask:/, '')}`;
const zeroReads = (r: Relay, from: number, to: number): Call[] => r.calls.filter((c) => c.at >= from && c.at <= to && fromZero(c));
const answered = (r: Relay, from: number): boolean => r.calls.some((c) => c.at >= from && (c.method === 'ask.answer' || c.method === 'device.pair'));
interface Step { ms: number; held: number; call: string; zero: number }
const worst = (steps: readonly Step[]): string => steps.slice().sort((a, b) => b.held - a.held)[0]?.call ?? 'nothing';

describe('the question card on a record of 200,000 events', () => {
  it(`${ID.card} presenting a card and pressing an option each paint within 100 ms at the 95th percentile on the reference Mac, and neither reads from position 0`, async (ctx) => {
    const off = referenceMac();
    if (off) ctx.skip(`INCONCLUSIVE: a budget on the reference Mac; ${off}; this is not a pass`);
    await binaries();
    const record = await fillerRecord(CARD_RECORD);
    const asks = await seedAsks(record.root, Array.from({ length: STEPS }, (_, i) => ({ source: 'deep_ask.taste', question: `Which header colour for card ${i + 1} of the 1578 run?` })));
    const confirmer = new Confirmer();
    confirmer.say(true);
    const hub = await startHub({ home: record.home, env: confirmEnv(confirmer) }, 600_000);
    const r = await relay(hub.socket);
    appConfig(record.home, r.path);
    const confirmed = join(record.home, 'confirmed');
    writeFileSync(confirmed, 'confirmed\n');
    const app = launchApp(record.home, { confirm: confirmed });
    try {
      await settled(r, 0, 'after launch');
      const presents: Step[] = [];
      for (const ask of asks) {
        let said = { reply: '', ms: 0 };
        let t0 = 0;
        const stall = await stepStall(app.pid, async () => {
          t0 = Date.now();
          said = await tellApp(record.home, addressOf(ask.handle));
        });
        expect(said.reply, `BLOCKED: the app didn't open ${ask.handle}: ${said.reply}`).toMatch(/^opened ask\//);
        presents.push({ ms: Math.max(0, said.ms - TICK_MS), held: stall.held, call: stall.call, zero: zeroReads(r, t0, Date.now()).length });
      }
      const presentP95 = p95(presents.map((p) => Math.max(p.ms, p.held)));
      const presentZero = presents.reduce((n, p) => n + p.zero, 0);
      say({ what: 'presenting a card', events: CARD_RECORD, p95: presentP95, fromZero: presentZero, steps: presents, calls: counts(r.calls).byMethod });
      noFailures([
        ...(presentZero ? [`presenting a card read the record from position 0: ${presentZero} events.read with after 0 over ${STEPS} presents`] : []),
        ...(presentP95 > FRAME_MS ? [`presenting a card held the window's thread ${presentP95.toFixed(0)} ms at the 95th percentile, over ${FRAME_MS} ms; it was in ${worst(presents)}`] : []),
      ]);

      const probe = await axProbe();
      const misses: number[] = [];
      for (let i = 0; i < 5; i++) misses.push((await press(probe, app.pid, 'no node is named this in the 1578 run', 'AXButton')).ms);
      const base = misses.sort((a, b) => a - b)[2]!;
      const presses: Step[] = [];
      let pressZero = 0;
      for (const ask of asks) {
        await tellApp(record.home, addressOf(ask.handle));
        const option = ask.options[0]!.label;
        const from = Date.now();
        const taken = await waitFor(async () => {
          let done = { pressed: false, ms: 0, said: '' };
          let t0 = 0;
          const stall = await stepStall(app.pid, async () => {
            t0 = Date.now();
            done = await press(probe, app.pid, option, 'AXButton');
          });
          pressZero += zeroReads(r, t0, Date.now()).length;
          return answered(r, t0) && { ms: Math.max(0, done.ms - base), held: stall.held, call: stall.call, zero: 0 };
        }, TAKEN_MS, `the card of ${ask.handle} taking a press of "${option}" and sending its answer`);
        presses.push({ ...taken, zero: zeroReads(r, from, Date.now()).length });
      }
      const pressP95 = p95(presses.map((p) => Math.max(p.ms, p.held)));
      say({ what: 'pressing an option', events: CARD_RECORD, p95: pressP95, fromZero: pressZero, probeBaseMs: base, steps: presses });
      noFailures([
        ...(pressZero ? [`pressing an option read the record from position 0: ${pressZero} events.read with after 0 over ${STEPS} presses`] : []),
        ...(pressP95 > FRAME_MS ? [`pressing an option held the window's thread ${pressP95.toFixed(0)} ms at the 95th percentile, over ${FRAME_MS} ms; it was in ${worst(presses)}`] : []),
      ]);
    } finally {
      await app.stop();
      await r.close();
      await stopHub(hub);
    }
  }, 1_800_000);
});
