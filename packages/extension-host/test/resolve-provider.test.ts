import fc from 'fast-check';
import { expect, it } from 'vitest';
import { resolve, type Piece, type UseRow } from '../src/compose.js';

const id = fc.string({ unit: fc.constantFrom('a', 'B', 'z', 'Z', 'é', 'Ä', 'ß', '-', '1', '_'), minLength: 1, maxLength: 4 });
const digests = fc.dictionary(fc.constantFrom('0', '1', '2'), fc.constantFrom('d1', 'd2'));
const row = fc.record({ interface: fc.constantFrom('shape@1', 'other@1'), minor: fc.integer({ min: 0, max: 3 }), digests }, { requiredKeys: ['interface'] });
const pool = fc.uniqueArray(fc.tuple(id, row), { selector: ([name]) => name, maxLength: 7 })
  .map((pieces) => pieces.map(([name, provided]): Piece => ({ id: name, provides: [{ ...provided, kind: 'service' }], uses: [] })));
const use = fc.record({ minor: fc.integer({ min: 0, max: 2 }), digest: fc.constantFrom('d1', 'd2') }, { requiredKeys: [] });

const serves = (piece: Piece, wanted: UseRow) => piece.provides.some((offer) => offer.interface === wanted.interface
  && (offer.minor ?? 0) >= (wanted.minor ?? 0) && offer.digests?.[String(wanted.minor ?? 0)] === wanted.digest);

it('resolves a use to its preferred provider when that one serves it, else to the serving provider whose ID sorts first by UTF-16 code units', () => {
  fc.assert(fc.property(pool, use, fc.nat(), fc.nat(), (pieces, wanted, userAt, fromAt) => {
    const user = pieces[userAt % (pieces.length + 1)]?.id ?? 'the-user';
    const from = pieces[fromAt % (pieces.length + 1)]?.id;
    const asked: UseRow = { interface: 'shape@1', ...wanted, ...(from === undefined ? {} : { from }) };
    const serving = pieces.filter((piece) => piece.id !== user && serves(piece, asked)).map((piece) => piece.id);
    const expected = serving.find((name) => name === from) ?? [...serving].sort()[0];
    expect(resolve(user, asked, pieces)?.id).toBe(expected);
  }), { includeErrorInReport: true });
});

it('breaks a tie between serving providers with no preference by UTF-16 code units, not by locale', () => {
  fc.assert(fc.property(fc.uniqueArray(id, { minLength: 2, maxLength: 7 }), (names) => {
    const pieces = names.map((name): Piece => ({ id: name, provides: [{ interface: 'shape@1', kind: 'service', digests: { 0: 'd1' } }], uses: [] }));
    expect(resolve('the-user', { interface: 'shape@1', digest: 'd1' }, pieces)?.id).toBe([...names].sort()[0]);
  }), { includeErrorInReport: true });
});
