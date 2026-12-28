import { describe, expect, it } from 'vitest';
import { checkCall, openCall } from '../../533/helpers.ts';
import { AC, FALLBACK_SHA, PAINTER, SKY, TIMEOUT, livePiece, onDeepLogic, painterProgram, show, type JsonObject, type Obj } from './helpers.ts';

const ID = AC[3];
const WORDS = 'words';
const TYPED = 'sky_words';

function typedTemplate(safety?: string): Obj {
  return {
    template: `A sky over the harbour with {${WORDS}} written in the clouds, painted in flat colours`,
    slots: { [WORDS]: { typed: TYPED, max: 40 } },
    size: [256, 128],
    per_minute: 6,
    fallback: FALLBACK_SHA,
    ...(safety === undefined ? {} : { safety }),
  };
}
const typedPiece = (safety?: string): JsonObject =>
  livePiece(painterProgram('ready'), typedTemplate(safety), { controls: { [TYPED]: { kind: 'text', text: { max_bytes: 64 } } } }) as JsonObject;

function slotRefusalFailures(reply: JsonObject | undefined, call: string): string[] {
  const failures: string[] = [];
  if (reply?.['ok'] !== false || reply['code'] !== 'logic_refused') failures.push(`${call} doesn't refuse the typed slot ${WORDS} with logic_refused: ${show(reply)}`);
  if (reply?.['item'] !== PAINTER) failures.push(`${call}'s refusal doesn't name the item ${PAINTER}: ${show(reply)}`);
  const refusals = Array.isArray(reply?.['refusals']) ? (reply['refusals'] as JsonObject[]) : [];
  const live = refusals.find((r) => r['rule'] === 'live' && r['template'] === SKY && r['slot'] === WORDS);
  if (!live) failures.push(`${call}'s refusals hold none with rule live, template ${SKY} and slot ${WORDS}: ${show(reply)}`);
  else if (typeof live['what'] !== 'string' || !live['what'].includes(WORDS)) failures.push(`${call}'s live refusal doesn't name the slot ${WORDS} in what: ${show(live)}`);
  return failures;
}

describe(`AC3 ${ID} a template with a typed slot and no safety is refused at check, naming the slot`, () => {
  it(`AC3 ${ID} deep-logic refuses a typed slot with no safety, or safety none, at check and open naming the slot ${WORDS}, and admits the same template naming a safety check`, () => {
    const [unchecked, opened, none, named] = onDeepLogic([
      checkCall(typedPiece()),
      openCall(typedPiece()),
      checkCall(typedPiece('none')),
      checkCall(typedPiece('test.sky.safe')),
    ]);
    const failures = [
      ...slotRefusalFailures(unchecked, 'check with no safety'),
      ...slotRefusalFailures(opened, 'open with no safety'),
      ...slotRefusalFailures(none, 'check with safety none'),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
    expect(named?.['ok'], `check admits the typed slot when its template names the safety check test.sky.safe: ${show(named)}`).toBe(true);
  }, TIMEOUT);

  it(`AC3 ${ID} planted typed_slot_unchecked: deep-logic admits the typed slot with no safety, so the judge fails naming the slot ${WORDS}`, () => {
    const [checked] = onDeepLogic([checkCall(typedPiece())], 'typed_slot_unchecked');
    expect(checked?.['ok'], `the planted deep-logic admits the typed slot with no safety: ${show(checked)}`).toBe(true);
    const failures = slotRefusalFailures(checked, 'check');
    expect(failures.some((f) => f.includes(WORDS)), `the judge fails the planted program naming ${WORDS}: ${failures.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
