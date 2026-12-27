import { afterEach, describe, expect, it } from 'vitest';
import { ASK_ADDRESS, CONTEXT, MAPPED_KEY, Replica, TAG, UNMAPPED_KEY, describeRows, hasNoEntry, isKeyRow, reasonOf, stopReplicas } from './replica.ts';

afterEach(stopReplicas, 60_000);

describe(`${TAG} the trace says where the router and the control dropped an input`, () => {
  it(`${TAG} a mapped press sent while the question card presents reads dropped: router with card_presented and no entry, where the same press on the piece made one, and a look sent with the pointer unlocked reads pointer_unlocked`, async () => {
    const r = await Replica.launchWithPieceShown();
    await r.hoverOverPieceView();
    await r.pressInPieceView(MAPPED_KEY.keystroke);
    await r.open(ASK_ADDRESS);
    await r.pressWithNoTarget(MAPPED_KEY.keystroke);
    const rows = await r.closeAndReadTraceRows();

    const keys = rows.filter(isKeyRow);
    expect(keys.length, `looked for a trace row for each of the two presses of ${MAPPED_KEY.code}; found:\n  ${describeRows(rows)}`).toBeGreaterThanOrEqual(2);
    const onPiece = keys[keys.length - 2]!;
    expect([onPiece.dropped, hasNoEntry(onPiece)], `looked for the press on the piece to read dropped: none with an entry; found ${JSON.stringify(onPiece)}`).toEqual(['none', false]);
    const onCard = keys[keys.length - 1]!;
    expect(
      { dropped: onCard.dropped, why: reasonOf(onCard.why).name, entry: hasNoEntry(onCard) ? 'none' : onCard.entry },
      `looked for the press sent while the card presents to read dropped: router, card_presented and no entry; found ${JSON.stringify(onCard)}`,
    ).toEqual({ dropped: 'router', why: 'card_presented', entry: 'none' });

    const looks = rows.filter((row) => reasonOf(row.why).name === 'pointer_unlocked');
    expect(looks.length, `looked for the hover over the piece, a look sent with the pointer unlocked, to read pointer_unlocked; found:\n  ${describeRows(rows)}`).toBeGreaterThanOrEqual(1);
    expect(looks.every(hasNoEntry), `looked for the unlocked look to make no entry; found:\n  ${describeRows(looks)}`).toBe(true);
  }, 900_000);

  it(`${TAG} a press of a key the current context doesn't map reads dropped: control with no_action, naming the key and the context`, async () => {
    const r = await Replica.launchWithPieceShown();
    await r.pressInPieceView(UNMAPPED_KEY.keystroke);
    const rows = await r.closeAndReadTraceRows();

    const keys = rows.filter(isKeyRow);
    expect(keys.length, `looked for a trace row for the press of ${UNMAPPED_KEY.code}; found:\n  ${describeRows(rows)}`).toBeGreaterThanOrEqual(1);
    const row = keys[keys.length - 1]!;
    const why = reasonOf(row.why);
    const key = String(why.fields.key ?? '');
    expect(
      { dropped: row.dropped, why: why.name, key: key === UNMAPPED_KEY.keystroke ? UNMAPPED_KEY.code : key, context: why.fields.context, entry: hasNoEntry(row) ? 'none' : row.entry },
      `looked for the press of ${UNMAPPED_KEY.code} to read dropped: control, no_action {key: ${UNMAPPED_KEY.code}, context: ${CONTEXT}} and no entry; found ${JSON.stringify(row)}`,
    ).toEqual({ dropped: 'control', why: 'no_action', key: UNMAPPED_KEY.code, context: CONTEXT, entry: 'none' });
  }, 900_000);
});
