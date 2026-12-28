import { describe, expect, it } from 'vitest';
import type { MediaType } from '../../../packages/evidence/src/index.ts';
import { filesEqual, jpegFixture, mp4Fixture, png, sha256 } from '../15/helpers.ts';
import { journey, rejection, screenshot, useStores } from './setup.ts';

const open = useStores();

const withoutMoov = (file: Uint8Array): Uint8Array => {
  const b = Buffer.from(file);
  for (let at = 0; at + 8 <= b.length;) {
    const short = b.readUInt32BE(at);
    const size = short === 1 ? Number(b.readBigUInt64BE(at + 8)) : short === 0 ? b.length - at : short;
    if (b.toString('latin1', at + 4, at + 8) === 'moov') return new Uint8Array(Buffer.concat([b.subarray(0, at), b.subarray(at + size)]));
    at += size;
  }
  throw Error('the MP4 fixture has no moov box to cut');
};

describe('#15.241ceb85 A PNG, a JPEG and an MP4 cut short are kept as truncated, naming what is missing', () => {
  it('#15.241ceb85 a PNG cut 1 KB before its end, a JPEG without its end-of-image marker and an MP4 with no moov box are stored truncated and their slots read truncated; whole ones read captured', async () => {
    const { store } = await open();
    const writer = store.connect(journey);
    const whole = { png: png(64, 64, 1531, 0), jpeg: jpegFixture(), mp4: mp4Fixture() };
    expect([...whole.jpeg.slice(-2)], 'the JPEG fixture ends with its end-of-image marker').toEqual([0xff, 0xd9]);
    const cuts: [MediaType, Uint8Array, string][] = [
      ['png', whole.png.slice(0, whole.png.length - 1024), 'IEND'],
      ['jpeg', whole.jpeg.slice(0, -2), 'EOI'],
      ['mp4', withoutMoov(whole.mp4), 'moov'],
    ];
    for (const [type, bytes, missing] of cuts) {
      const name = `the ${type} without ${missing} (${sha256(bytes)})`;
      const result = await writer.put(screenshot(bytes, `journey:cut-${type}#1`, { kind: type === 'mp4' ? 'video' : 'screenshot', declares: type }));
      expect(result.status, `${name} is kept`).toBe('stored');
      expect(result.slot.state, `the slot of ${name}`).toBe('truncated');
      expect(result.slot.state === 'truncated' ? result.slot.missing : '', `what the slot of ${name} names as missing`).toContain(missing);
      expect(result.status === 'stored' && result.evidence.sha256, `the hash of ${name}`).toBe(sha256(bytes));
      const record = await store.get(sha256(bytes));
      expect(record?.intake, `the record of ${name}`).toBe('truncated');
      expect(record?.missing ?? '', `what the record of ${name} names as missing`).toContain(missing);
      expect(Buffer.from(await store.read(sha256(bytes))).equals(Buffer.from(bytes)), `${name} reads back as kept`).toBe(true);
    }
    for (const [type, bytes] of Object.entries(whole) as [MediaType, Uint8Array][]) {
      const result = await writer.put(screenshot(bytes, `journey:whole-${type}#1`, { kind: type === 'mp4' ? 'video' : 'screenshot', declares: type }));
      expect(result.slot, `the slot of the whole ${type}`).toEqual({ state: 'captured' });
      expect((await store.get(sha256(bytes)))?.intake, `the record of the whole ${type}`).toBe('captured');
    }
  });
});

describe('#15.630011e5 A JPEG sent to a slot that declares PNG is refused, naming both types', () => {
  it('#15.630011e5 the put is refused with a reason naming PNG and JPEG, the slot reads missing with that reason, and nothing is stored', async () => {
    const { root, store } = await open();
    const jpeg = jpegFixture();
    const result = await store.connect(journey).put(screenshot(jpeg, 'journey:checkout#4', { declares: 'png' }));
    expect(result.status, 'a JPEG put to a PNG slot').toBe('refused');
    const reason = result.status === 'refused' ? result.reason : '';
    expect(reason, 'the refusal names PNG').toMatch(/png/i);
    expect(reason, 'the refusal names JPEG').toMatch(/jpe?g/i);
    expect(result.slot, 'the slot of the refused JPEG').toEqual({ state: 'missing', reason });
    expect(await store.get(sha256(jpeg)), 'the record of the refused JPEG').toBeUndefined();
    expect(filesEqual(root, jpeg), 'files holding the refused JPEG').toEqual([]);
  });
});

describe('#15.6cf7ff5c A decision that would take a truncated screenshot as its baseline is refused, naming its hash', () => {
  it('#15.6cf7ff5c a journey\'s last screenshot cut short is refused as a baseline naming its hash, while its whole twin is admitted', async () => {
    const { store } = await open();
    const writer = store.connect(journey);
    const whole = png(64, 64, 1541, 0);
    const half = whole.slice(0, Math.floor(whole.length / 2));
    const halfHash = sha256(half);
    const cut = await writer.put(screenshot(half, 'journey:checkout#last', { declares: 'png' }));
    expect(cut.slot.state, `the slot of the half screenshot ${halfHash}`).toBe('truncated');
    const error = await rejection(store.admitBaseline(halfHash));
    expect(error === 'resolved' ? `${halfHash} became the baseline` : error.code, `the truncated ${halfHash} as a baseline`).toBe('refused');
    expect(error === 'resolved' ? '' : error.message, 'the refusal names the hash').toContain(halfHash);
    await writer.put(screenshot(whole, 'journey:checkout#last-retry', { declares: 'png' }));
    await expect(store.admitBaseline(sha256(whole)), 'the whole screenshot as a baseline').resolves.toBeUndefined();
  });
});
