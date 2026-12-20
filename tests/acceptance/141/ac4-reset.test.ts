import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  AC, FAITHFUL, SETTINGS, SKIN, TIMEOUT, oracleOf, requestsSent, rowOf, runImport, said, shippedFixture, worldWith, type JsonObject, type Plan, type World,
} from './helpers.ts';

interface Order { world: World; record: JsonObject }
function ranInOrder(names: string[], plan: Plan): Order {
  const w = worldWith(names.map(shippedFixture), plan);
  return { world: w, record: runImport(w) };
}
const replyOf = (order: Order, fixture: string): string => String(oracleOf(rowOf(order.record, fixture))['reply_sha256'] ?? '');
const evidenceOf = (order: Order, fixture: string): unknown => JSON.parse(readFileSync(String(oracleOf(rowOf(order.record, fixture))['evidence']), 'utf8'));

function expectOneStartAndAResetBeforeEachImport(w: World): void {
  const sent = requestsSent(w.importer);
  expect(sent.filter((r) => r['op'] === 'start').length, 'the importer starts once for the lane run').toBe(1);
  let reset = false;
  for (const request of sent) {
    if (request['op'] === 'reset') reset = true;
    if (request['op'] !== 'import') continue;
    expect(reset, `a reset comes before the import of ${String(request['fixture'])} (${String(request['variant'])})`).toBe(true);
    reset = false;
  }
}

it(`${AC[4]} the same fixture run first or last gives the same reply JSON; planted ignores-reset changes the JSON of the fixture run last`, () => {
  const first = ranInOrder([SKIN, SETTINGS], FAITHFUL);
  const last = ranInOrder([SETTINGS, SKIN], FAITHFUL);
  for (const fixture of [SKIN, SETTINGS]) {
    expect(replyOf(first, fixture), `${fixture}'s reply_sha256: ${said(rowOf(first.record, fixture))}`).toMatch(/^[0-9a-f]{64}$/);
    expect(replyOf(last, fixture), `${fixture} run first or last`).toBe(replyOf(first, fixture));
    expect(evidenceOf(last, fixture), `${fixture}'s kept reply, run first or last`).toEqual(evidenceOf(first, fixture));
  }
  expectOneStartAndAResetBeforeEachImport(first.world);
  expectOneStartAndAResetBeforeEachImport(last.world);

  const leakyFirst = ranInOrder([SKIN, SETTINGS], { ...FAITHFUL, ignores_reset: true });
  const leakyLast = ranInOrder([SETTINGS, SKIN], { ...FAITHFUL, ignores_reset: true });
  expect(replyOf(leakyLast, SKIN), 'an importer that keeps the last fixture past a reset answers otherwise when run last').not.toBe(replyOf(leakyFirst, SKIN));
}, TIMEOUT);
