import { describe, expect, it } from 'vitest';
import { AC, PAINTER, SKY, TIMEOUT, changeLogic, checkCall, livePiece, onLogic, openCall, show, type JsonObject } from './helpers.ts';
import { asker } from './programs.ts';

const ID = AC[6];

function matchRefusalFailures(reply: JsonObject | undefined, call: string): string[] {
  const failures: string[] = [];
  if (reply?.['ok'] !== false || reply['code'] !== 'logic_refused') failures.push(`${call} doesn't refuse the match's piece with logic_refused: ${show(reply)}`);
  if (reply?.['item'] !== PAINTER) failures.push(`${call}'s refusal doesn't name the item ${PAINTER}: ${show(reply)}`);
  const refusals = Array.isArray(reply?.['refusals']) ? (reply['refusals'] as JsonObject[]) : [];
  const live = refusals.find((r) => r['rule'] === 'live' && r['template'] === SKY);
  if (!live) failures.push(`${call}'s refusals hold none with rule live naming the template ${SKY}: ${show(reply)}`);
  else if (typeof live['what'] !== 'string' || !live['what'].includes(PAINTER) || !/\bmatch\b/i.test(live['what'])) failures.push(`${call}'s live refusal doesn't say ${PAINTER} can't play in a match: ${show(live)}`);
  return failures;
}

describe(`AC6 ${ID} a piece with live in a match is refused at check, naming the item`, () => {
  it(`AC6 ${ID} a two-player piece whose item declares live is refused at check and at open with rule live naming the item, and the same piece played alone is admitted`, () => {
    const bin = changeLogic();
    const program = asker();
    const match = livePiece(program, { players: 2 });
    const [checked, opened] = onLogic(bin, [checkCall(match), openCall(match)]);
    const failures = [...matchRefusalFailures(checked, 'check'), ...matchRefusalFailures(opened, 'open')];
    expect(failures, failures.join('\n')).toEqual([]);
    const [alone] = onLogic(bin, [checkCall(livePiece(program))]);
    expect(alone?.['ok'], `check admits the same piece played alone: ${show(alone)}`).toBe(true);
  }, TIMEOUT);

  it(`AC6 ${ID} planted live_in_match_admitted: deep-logic admits the match's piece, so the refusal judge fails naming the item`, () => {
    const [checked] = onLogic(changeLogic(), [checkCall(livePiece(asker(), { players: 2 }))], 'live_in_match_admitted');
    expect(checked?.['ok'], `the planted deep-logic admits the match's piece at check: ${show(checked)}`).toBe(true);
    const failures = matchRefusalFailures(checked, 'check');
    expect(failures.some((f) => f.includes(PAINTER)), `the judge fails the planted program naming ${PAINTER}: ${failures.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
