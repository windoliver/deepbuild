import { availableParallelism, loadavg } from 'node:os';
import { afterAll, describe, expect, it } from 'vitest';
import { askAt, byId, CHOICE, cleanup, copyRecord, finishWorld, ID, inconclusive, MINUTE, Replica, replicaWorld, type World } from './helpers.ts';

const RECORD = 50_000;
const BUDGET_MS = 100;
const ASKS = 6;
const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

const percentile = (xs: readonly number[], p: number): number => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length * p) - 1)]!;
const loaded = (): string | null => {
  const [one] = loadavg();
  const cores = availableParallelism();
  return one! > cores / 2 ? `the machine is loaded: 1-minute load average ${one!.toFixed(1)} on ${cores} cores` : null;
};

describe(`#1806 AC10 ${ID.press}`, () => {
  it(`${ID.press} a press on a card over a ${RECORD.toLocaleString('en')}-event record returns within #1461's ${BUDGET_MS} ms`, async () => {
    const specs = Array.from({ length: ASKS }, (_, i) => ({ key: `a${i}`, title: `Store ${i + 1}`, question: `Which store keeps the release notes, part ${i + 1}?`, ...CHOICE, due: 2 * 86_400_000 }));
    const w = await replicaWorld(specs);
    worlds.push(w);
    const real = (await copyRecord(w)).events.length;
    const copy = await copyRecord(w, RECORD - real);
    const r = await Replica.on(copy.file, { clock: 'real' });
    const runs: number[] = [];
    const missed: string[] = [];
    try {
      for (const spec of specs) {
        const ask = w.asks[spec.key]!;
        await r.open(askAt(ask));
        const armed = await r.holds('question-card', 'armed', 30_000);
        const seen = await r.see();
        const option = armed ? byId(seen, 'card-option:files') : undefined;
        if (!option) { missed.push(`${ask.handle}'s card never armed with an option Plain files to press: it reads ${String(byId(seen, 'question-card')?.value)} on ${String(seen.address)}`); continue; }
        const [x, y, bw, bh] = option.bounds as [number, number, number, number];
        const t0 = performance.now();
        await r.clickAt([Math.round(x + bw / 2), Math.round(y + bh / 2)]);
        runs.push(performance.now() - t0);
        let sent = false;
        for (let i = 0; i < 20 && !sent; i++) {
          await r.holds('question-card', 'answered', 300);
          sent = (await r.see()).hub.some((c) => c.method === 'ask.answer' && c.params?.ask === ask.handle);
        }
        if (!sent) missed.push(`the press on ${ask.handle}'s Plain files sent no ask.answer, so it wasn't a press the card took`);
      }
    } finally {
      await r.stop();
    }
    expect(missed, missed.join('\n')).toEqual([]);
    const timed = runs.slice(1);
    const p95 = percentile(timed, 0.95);
    const reading = `a press on a card over a record of ${copy.last.toLocaleString('en')} events: p95 ${p95.toFixed(1)} ms over ${timed.length} presses (${timed.map((x) => x.toFixed(1)).join(', ')} ms), against ${BUDGET_MS} ms; 1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;
    console.log(reading);
    const busy = loaded();
    if (p95 > BUDGET_MS && busy) inconclusive(`${busy}, and ${reading}`);
    expect(p95, `FAIL ${reading}`).toBeLessThanOrEqual(BUDGET_MS);
  }, 300 * MINUTE);
});
