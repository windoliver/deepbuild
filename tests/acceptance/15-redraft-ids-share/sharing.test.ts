import { afterEach, describe, expect, it } from 'vitest';
import { EvidenceError, openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import type { EvidenceStore, License, Redaction, SendBoundary, ShareAsk, ShareVia } from '../../../packages/evidence/src/index.ts';
import { join } from 'node:path';
import { T0, anyUse, layoutFiles, mulberry32, png, removeRoots, tempRoot } from '../15/helpers.ts';

afterEach(removeRoots);

type Event = { type: 'ask'; ask: ShareAsk } | { type: 'deliver'; sha256: string; destination: string; bytes: Uint8Array };

function boundary(answer: (ask: ShareAsk) => Promise<boolean>) {
  const events: Event[] = [];
  const b: SendBoundary = {
    ask: (ask) => { events.push({ type: 'ask', ask }); return answer(ask); },
    deliver: async (file, destination) => { events.push({ type: 'deliver', sha256: file.sha256, destination, bytes: new Uint8Array(file.bytes) }); },
  };
  return {
    b,
    asks: () => events.flatMap((e) => (e.type === 'ask' ? [e.ask] : [])),
    delivered: () => events.flatMap((e) => (e.type === 'deliver' ? [e] : [])),
  };
}

function bytesOf(seed: number, length = 4096): Uint8Array {
  const rng = mulberry32(seed);
  return Uint8Array.from({ length }, () => Math.floor(rng() * 256));
}

async function open(): Promise<EvidenceStore> {
  return openEvidenceStore({ root: tempRoot(), now: () => T0 });
}

const VIAS: ShareVia[] = ['export', 'report', 'post'];
const without = (via: ShareVia): License => ({ name: 'no-' + via, allows: VIAS.filter((v) => v !== via) });

const CASES: { name: string; redaction: Redaction; license: (via: ShareVia) => License }[] = [
  { name: 'redaction incomplete', redaction: 'incomplete', license: () => anyUse },
  { name: 'redaction unknown', redaction: 'unknown', license: () => anyUse },
  { name: 'license that does not allow the way it is shared', redaction: 'complete', license: without },
];

describe('#15.478ac9f7 evidence with incomplete or unknown redaction, or a license that does not allow the share, leaves only with your yes', () => {
  for (const via of VIAS) {
    for (const [i, c] of CASES.entries()) {
      it(`#15.478ac9f7 ${c.name}, in a ${via}: asked once, withheld on no, sent on yes`, async () => {
        const store = await open();
        const bytes = bytesOf(1000 + VIAS.indexOf(via) * 10 + i);
        const put = await store.connect({ role: 'deepbuild', via: 'capture' }).put({ kind: 'recording', source: 'capture:screen', redaction: c.redaction, license: c.license(via), bytes });
        expect(put.status, 'the file is stored').toBe('stored');
        if (put.status !== 'stored') return;
        const hash = put.evidence.sha256;
        const destination = 'share.example.test';

        const no = boundary(async () => false);
        const refused = await store.send({ files: [hash], via, destination }, no.b);
        expect(no.delivered(), `${hash} (${c.name}) went out in a ${via} without your yes`).toEqual([]);
        expect(refused.sent, `${hash} is listed as sent after your no`).toEqual([]);
        expect(refused.withheld.map((w) => w.sha256), `${hash} is not listed as withheld after your no`).toEqual([hash]);
        expect(no.asks().map((a) => [a.sha256, a.destination]), `the ask for ${hash} names its hash and destination, once`).toEqual([[hash, destination]]);

        const yes = boundary(async () => true);
        const approved = await store.send({ files: [hash], via, destination }, yes.b);
        expect(yes.asks().map((a) => a.sha256), `${hash} was sent in a ${via} without asking you`).toEqual([hash]);
        expect(yes.delivered().map((d) => [d.sha256, d.destination]), `${hash} did not go out after your yes`).toEqual([[hash, destination]]);
        expect(Buffer.from(yes.delivered()[0]!.bytes).equals(Buffer.from(bytes)), `the bytes delivered for ${hash} are not the stored file`).toBe(true);
        expect(approved.sent).toEqual([{ sha256: hash, destination }]);
      });
    }
  }

  it('#15.478ac9f7 complete redaction under a license that allows every share goes out with no ask', async () => {
    const store = await open();
    const put = await store.connect({ role: 'deepbuild', via: 'render' }).put({ kind: 'screenshot', source: 'render:home', redaction: 'complete', license: anyUse, bytes: png(16, 16, 7) });
    if (put.status !== 'stored') throw Error(`not stored: ${put.reason}`);
    const hash = put.evidence.sha256;
    for (const via of VIAS) {
      const run = boundary(async () => false);
      const receipt = await store.send({ files: [hash], via, destination: 'share.example.test' }, run.b);
      expect(run.asks(), `${hash} asked in a ${via} though nothing calls for it`).toEqual([]);
      expect(receipt.sent, `${hash} did not go out in a ${via}`).toEqual([{ sha256: hash, destination: 'share.example.test' }]);
    }
  });
});

describe('#15.65238b5b an agent-stored file asks once per hash and host; a journey screenshot goes; a path is refused unread', () => {
  it('#15.65238b5b one ask naming hash and host, nothing out before the answer, remembered for the pair, asked again for another host', async () => {
    const store = await open();
    const bytes = png(24, 24, 65);
    const put = await store.connect({ role: 'agent', session: 'session-1' }).put({ kind: 'screenshot', source: 'agent:notes', redaction: 'complete', license: anyUse, bytes, origin: 'deepbuild' });
    if (put.status !== 'stored') throw Error(`not stored: ${put.reason}`);
    const file = put.evidence.sha256;
    const host = 'posts.example.test';
    const other = 'elsewhere.example.test';

    let answer: (yes: boolean) => void = () => undefined;
    let asked: () => void = () => undefined;
    const askedOnce = new Promise<void>((resolve) => { asked = resolve; });
    const first = boundary((ask) => { asked(); return ask.destination === host ? new Promise<boolean>((resolve) => { answer = resolve; }) : Promise.resolve(false); });
    const sending = store.send({ files: [file], via: 'report', destination: host }, first.b);
    const before = await Promise.race([askedOnce.then(() => 'asked' as const), sending.then(() => 'returned' as const)]);
    expect(before, `the send of agent file ${file} returned without asking`).toBe('asked');
    expect(first.delivered(), `agent file ${file} went out before your answer`).toEqual([]);
    expect(first.asks().map((a) => [a.sha256, a.destination]), `the ask must name ${file} and ${host}, once`).toEqual([[file, host]]);
    answer(true);
    const receipt = await sending;
    expect(first.delivered().map((d) => [d.sha256, d.destination]), `${file} did not go to ${host} after your yes`).toEqual([[file, host]]);
    expect(Buffer.from(first.delivered()[0]!.bytes).equals(Buffer.from(bytes)), `the bytes delivered for ${file} are not the stored file`).toBe(true);
    expect(receipt.sent).toEqual([{ sha256: file, destination: host }]);

    const again = boundary(async () => true);
    const second = await store.send({ files: [file], via: 'report', destination: host }, again.b);
    expect(again.asks(), `the store asked twice for ${file} to ${host}`).toEqual([]);
    expect(second.sent, `${file} did not go to ${host} the second time`).toEqual([{ sha256: file, destination: host }]);

    const elsewhere = boundary(async () => false);
    const third = await store.send({ files: [file], via: 'report', destination: other }, elsewhere.b);
    expect(elsewhere.asks().map((a) => [a.sha256, a.destination]), `${file} to ${other} must ask again, once`).toEqual([[file, other]]);
    expect(elsewhere.delivered(), `${file} went to ${other} after your no`).toEqual([]);
    expect(third.sent).toEqual([]);
  });

  it('#15.65238b5b a journey screenshot goes to the post host without that ask', async () => {
    const store = await open();
    const put = await store.connect({ role: 'deepbuild', via: 'journey' }).put({ kind: 'screenshot', source: 'journey:checkout#3', redaction: 'complete', license: anyUse, bytes: png(24, 24, 66), declares: 'png' });
    if (put.status !== 'stored') throw Error(`not stored: ${put.reason}`);
    const shot = put.evidence.sha256;
    const run = boundary(async () => false);
    const receipt = await store.send({ files: [shot], via: 'report', destination: 'posts.example.test' }, run.b);
    expect(run.asks(), `journey screenshot ${shot} raised an ask`).toEqual([]);
    expect(run.delivered().map((d) => d.sha256), `journey screenshot ${shot} did not go out`).toEqual([shot]);
    expect(receipt.sent).toEqual([{ sha256: shot, destination: 'posts.example.test' }]);
  });

  it('#15.65238b5b a request naming a path instead of a hash is refused before any file is read', async () => {
    const root = tempRoot();
    const store = await openEvidenceStore({ root, now: () => T0 });
    const put = await store.connect({ role: 'deepbuild', via: 'journey' }).put({ kind: 'screenshot', source: 'journey:checkout#4', redaction: 'complete', license: anyUse, bytes: png(24, 24, 67) });
    if (put.status !== 'stored') throw Error(`not stored: ${put.reason}`);
    const hash = put.evidence.sha256;
    const [path] = layoutFiles(root, hash);
    expect(path, `no file at the layout for ${hash}`).toBeDefined();
    for (const files of [[path!], [hash, path!], [join(root, 'no-such-file.png')]]) {
      const run = boundary(async () => true);
      const error: unknown = await store.send({ files, via: 'report', destination: 'posts.example.test' }, run.b).then(() => null, (e: unknown) => e);
      expect(error instanceof EvidenceError ? error.code : error, `a send naming path ${files.at(-1)} was not refused`).toBe('refused');
      expect(run.asks(), `a send naming path ${files.at(-1)} asked`).toEqual([]);
      expect(run.delivered(), `a send naming path ${files.at(-1)} delivered a file`).toEqual([]);
    }
  });
});
