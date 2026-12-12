import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, buildPiece, failsNaming, fill, holdAnswers, message, none, openLive, play, playedFailures, promptOf, rowOf, show, type Guarded, type Json, type Live,
} from './helpers.ts';

const STEPS = 900;
const HELD_MS = 250;
const TIGHT: Guarded = { template: 'A dry stone wall {n} paces long.', slots: { n: { min: 0, max: 1000 } }, per_minute: 60, cap: { session: { gpu_hours: 1e-9 } } };
const LOOSE: Guarded = { template: 'A wooden gate with {n} bars.', slots: { n: { min: 0, max: 1000 } }, per_minute: 60, cap: { session: { gpu_hours: 1 }, day: { gpu_hours: 1 } } };
const SPENT = [fill(TIGHT, [1]), fill(LOOSE, [1]), fill(LOOSE, [2])];
const PAST = fill(TIGHT, [2]);
const near = (a: unknown, b: number): boolean => typeof a === 'number' && Math.abs(a - b) <= 1e-12 + 1e-6 * Math.abs(b);

async function judgeCap(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive(plant);
    piece = buildPiece({
      templates: { tight: TIGHT, loose: LOOSE },
      asks: [
        { step: 2, template: 'tight', values: [1] }, { step: 4, template: 'loose', values: [1] },
        { step: 600, template: 'tight', values: [2] }, { step: 602, template: 'loose', values: [2] },
      ],
    });
  } catch (e) { return [message(e)]; }
  holdAnswers(l, HELD_MS);
  const before = l.fixture.calls.length;
  const r = await play(l, piece, STEPS);
  const out = playedFailures(r, STEPS, 'the play with a template at its cap');
  if (out.length) return out;
  const prompts = l.fixture.calls.slice(before).map(promptOf);
  if (prompts.includes(PAST)) out.push(`the template tight, its session's GPU-hours at its cap of 1e-9 after its first answer, got a call past its cap: ${show(prompts)}`);
  const past = rowOf(r, PAST);
  if (past?.state !== 'refused' || past.sha256 !== null || past.rule !== 'live.cap') out.push(`tight's request after its cap was reached didn't settle refused naming live.cap: ${show(past)}`);
  for (const p of SPENT) {
    const row = rowOf(r, p);
    if (prompts.filter((x) => x === p).length !== 1 || row?.state !== 'ready' || row.rule !== null) out.push(`the ask ${JSON.stringify(p)}, under its cap, wasn't answered ready by one call: ${show(row)}`);
  }
  const ledger = Array.isArray(r.ledger) ? r.ledger as Json[] : [];
  const spentRequests = SPENT.map((p) => rowOf(r, p)?.request);
  if (ledger.length !== SPENT.length || ledger.some((x) => !spentRequests.includes(x.request))) out.push(`the ledger doesn't hold one row for each of the three answers that spent, and none for the refused one: ${show(ledger, 1500)}`);
  const totals: Record<string, number> = {};
  for (const x of ledger) {
    const cost = Number(x.cost?.gpu_hours);
    if (!(cost > 0) || x.cost?.host !== 'local') out.push(`a ledger row's cost isn't the served model's GPU-hours on the local host: ${show(x)}`);
    totals[String(x.template)] = (totals[String(x.template)] ?? 0) + cost;
    const total = totals[String(x.template)]!;
    if (!near(x.session?.gpu_hours, total) || !near(x.day?.gpu_hours, total)) out.push(`the ledger row of request ${String(x.request)} doesn't carry its template's session and day GPU-hours after it, ${total}: ${show(x)}`);
  }
  return out;
}

describe(`${AC[6]} a template's spend is capped per session and per day: past it a request settles refused with no call, and one under it plays on`, () => {
  it(`${AC[6]} on a served model, the template whose session GPU-hours reached its cap settles its next request refused naming live.cap with no call, while the template under its cap is answered twice, and the ledger rows carry each answer's GPU-hours with the totals after it`, async () => {
    none(await judgeCap(), 'the spend cap');
  }, TIMEOUT);

  it(`${AC[6]} the planted live-cap-hosted-only, whose ledger counts only USD, fails it on the served model with a call past the cap`, async () => {
    failsNaming(await judgeCap('live-cap-hosted-only'), /got a call past its cap/, 'live-cap-hosted-only');
  }, TIMEOUT);
});
