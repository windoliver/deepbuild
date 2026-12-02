import { describe, expect, it } from 'vitest';
import {
  AC, PROBE, PROBES, TEST_MS, WIDTH, brief, codesOf, deepShowOf, drawBoard, flood, floodRound, isOverQuota, moveTo, newestRev, outcomeCounts,
  patchOf, retryAfterOf, t26, useWorld,
} from './helpers.ts';

describe('a scripted writer on the live path, through the hub', () => {
  const world = useWorld('writer');

  it(`${AC.rate} a session that sends patches through its deep mcp faster than any default rate, ${WIDTH} at once in rounds, is refused over_quota`, async () => {
    const [writer] = world().sessions;
    const doc = t26.ulid();
    await drawBoard(writer!, doc);
    const f = await flood(writer!, doc, 1);
    expect(f.refused.length, `of ${f.sent.length} patches sent in ${f.rounds} rounds of ${WIDTH} over ${(f.ms / 1000).toFixed(1)} s (${(f.sent.length / (f.ms / 1000)).toFixed(0)} a second), none was refused over_quota: ${outcomeCounts(f.sent)}`).toBeGreaterThan(0);
    for (const r of f.refused) expect(r.answer.reply['outcome'], `an over_quota answer is a refusal: ${brief(r.answer.reply)}`).toBe('refused');
  }, TEST_MS);

  it(`${AC.retry} the live over_quota refusal carries an integer retry_after_ms above 0, and the same patch sent after that wait is applied`, async () => {
    const [writer] = world().sessions;
    const doc = t26.ulid();
    await drawBoard(writer!, doc);
    let f = await flood(writer!, doc, 1);
    expect(f.refused.length, `there is a live over_quota refusal to read: of ${f.sent.length} patches sent over ${(f.ms / 1000).toFixed(1)} s none was refused over_quota: ${outcomeCounts(f.sent)}`).toBeGreaterThan(0);
    for (const r of f.refused) {
      const wait = retryAfterOf(r.answer.reply);
      expect(Number.isInteger(wait), `the over_quota refusal of patch ${String(r.patch['patch'])} carries retry_after_ms as an integer, it carries ${brief(wait)}: ${brief(r.answer.reply)}`).toBe(true);
      expect(wait as number, `the over_quota refusal of patch ${String(r.patch['patch'])} names a wait above 0: ${brief(r.answer.reply)}`).toBeGreaterThan(0);
    }
    let rev = f.rev;
    const tried: string[] = [];
    for (let attempt = 0; attempt < PROBES; attempt++) {
      const probe = { doc, patch: patchOf(doc, rev, [moveTo(PROBE, 0, 100 + attempt)]) };
      const first = await deepShowOf(writer!, probe, `the probe patch ${String(probe.patch['patch'])}`);
      if (!isOverQuota(first.reply)) {
        tried.push(`probe ${attempt + 1} answered ${String(first.reply['outcome'])} [${codesOf(first.reply).join(', ')}]`);
        if (first.reply['outcome'] === 'applied' && typeof first.reply['rev'] === 'number') rev = first.reply['rev'];
        const round = await floodRound(writer!, doc, rev, 100 + attempt);
        rev = newestRev(round, rev);
        f = { ...f, sent: [...f.sent, ...round] };
        continue;
      }
      const wait = retryAfterOf(first.reply);
      expect(Number.isInteger(wait) && (wait as number) > 0, `the probe's over_quota refusal carries an integer retry_after_ms above 0: ${brief(first.reply)}`).toBe(true);
      const ms = wait as number;
      const remaining = ms - (performance.now() - first.receivedAt);
      // deadline: the criterion is the same patch sent once its retry_after_ms has passed; the hub signals no refill, so that wait is what is tested
      if (remaining > 0) await new Promise<void>((resolve) => setTimeout(resolve, Math.ceil(remaining)));
      const again = await deepShowOf(writer!, probe, `the same probe patch ${String(probe.patch['patch'])} sent ${ms} ms after its refusal`);
      expect(again.reply['outcome'], `the same patch sent ${ms} ms (its retry_after_ms) after its over_quota refusal is applied; it answered ${String(again.reply['outcome'])} [${codesOf(again.reply).join(', ')}]: ${brief(again.reply)}`).toBe('applied');
      expect(again.reply['rev'], `the applied patch makes the revision after ${rev}: ${brief(again.reply)}`).toBe(rev + 1);
      return;
    }
    expect.fail(`no probe patch sent at once after a flood round was refused over_quota, so no wait could be tried: ${tried.join('; ')}; flood outcomes ${outcomeCounts(f.sent)}`);
  }, TEST_MS);
});
