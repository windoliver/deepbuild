import * as fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { openEvidenceStore, type Writer } from '../../../packages/evidence/src/index.ts';
import { ALNUM, T0, anyUse, cut, everyForm, mulberry32, removeRoots, storeText, stored, tempRoot, text, utf8, word } from '../15/helpers.ts';

afterEach(removeRoots);

const FILL = 'abcdfgh \n';
const VALUE = `${ALNUM}+/=%&?:~-_.`;
const FORMS = everyForm('x').map((form) => form.name);

async function open() {
  const store = await openEvidenceStore({ root: tempRoot(), now: () => T0 });
  return { store, writer: store.connect({ role: 'deepbuild', via: 'job' }) };
}
const request = (value: string) => ({ kind: 'log', source: 'job:property', redaction: 'complete' as const, license: anyUse, run: { held: [value] } });

async function keep(store: Awaited<ReturnType<typeof open>>['store'], writer: Writer, value: string, chunks: Uint8Array[]) {
  return store.read(stored(await storeText(writer, request(value), chunks)));
}

describe('#15.b09077ac A seeded property test of at least 1,000 cases places a scrub-list value of 16 to 4,096 bytes, raw, URL-encoded in either hex case and as base64 at each offset in either alphabet, in random text cut into chunks at random byte offsets; the value never appears in what is stored, the same text without it is stored byte for byte, and a scrub that carries a fixed 64-byte window between chunks fails on a 2 KB value split in its middle', () => {
  // deadline: 1,000 cases, two stored texts each, of up to 4.6 KB
  it('#15.b09077ac over 1,000 seeded cases the value never appears in what is stored and the text without it is stored byte for byte', { timeout: 600_000 }, async () => {
    const { store, writer } = await open();
    let cases = 0;
    const property = fc.asyncProperty(
      fc.integer({ min: 16, max: 4096 }),
      fc.integer({ min: 0, max: FORMS.length - 1 }),
      fc.integer({ min: 1, max: 2 ** 31 - 1 }),
      fc.array(fc.nat(), { maxLength: 8 }),
      async (length, formIndex, seed, offsets) => {
        cases++;
        const rng = mulberry32(seed);
        const value = word(rng, length, VALUE);
        const form = everyForm(value)[formIndex]!;
        const before = `${word(rng, Math.floor(rng() * 300), FILL)} `;
        const after = ` ${word(rng, Math.floor(rng() * 300), FILL)}`;
        const chunked = (bytes: Uint8Array) => cut(bytes, offsets.map((o) => o % bytes.length));
        const out = text(await keep(store, writer, value, chunked(utf8(before + form.printed + after))));
        expect(out.includes(form.core), `the ${length}-byte value survived in its ${form.name} form`).toBe(false);
        expect(out.includes(value), `the ${length}-byte value survived raw`).toBe(false);
        expect(out.startsWith(before) && out.endsWith(after), 'the text around the value changed').toBe(true);
        const without = utf8(before + after);
        const plain = await keep(store, writer, value, chunked(without));
        expect(Buffer.from(plain).equals(Buffer.from(without)), 'the same text without the value was not stored byte for byte').toBe(true);
      },
    );
    const details = await fc.check(property, { numRuns: 1000, seed: 0xb090, endOnFailure: true });
    expect(details.failed, `counterexample ${JSON.stringify(details.counterexample)}: ${String(details.errorInstance)}`).toBe(false);
    expect(details.numRuns).toBeGreaterThanOrEqual(1000);
    expect(cases).toBeGreaterThanOrEqual(1000);
  });

  it.each(FORMS.map((name, n) => ({ name, n })))('#15.b09077ac a 2 KB value in its $name form, split in its middle, never appears in what is stored', async ({ n }) => {
    const { store, writer } = await open();
    const value = word(mulberry32(2048 + n), 2048, VALUE);
    const form = everyForm(value)[n]!;
    const before = 'job output follows ';
    const whole = utf8(`${before}${form.printed} end of output\n`);
    const at = before.length + Math.floor(form.printed.length / 2);
    const out = text(await keep(store, writer, value, [whole.slice(0, at), whole.slice(at)]));
    expect(out.includes(form.core), `the 2 KB value split at byte ${at} survived in its ${form.name} form`).toBe(false);
    expect(out.startsWith(before) && out.endsWith(' end of output\n'), 'the text around the value changed').toBe(true);
  });
});
