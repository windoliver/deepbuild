import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EvidenceError, type PutRequest, type PutResult, type TextRequest } from '../../../packages/evidence/src/index.ts';
import { DAY, anyUse, filesContaining, filesEqual, layoutFiles, png, sha256, storeText, stored, utf8 } from '../15/helpers.ts';
import { journey, rejection, screenshot, useStores } from './setup.ts';

const open = useStores();

describe('#15.65bba2a3 Storing the same bytes twice keeps one file', () => {
  it('#15.65bba2a3 two puts of the same PNG name one hash and leave one file at <root>/ab/cdef…; other bytes add a second', async () => {
    const { root, store } = await open();
    const writer = store.connect(journey);
    const bytes = png(32, 32, 1501);
    const hash = sha256(bytes);
    const first = await writer.put(screenshot(bytes, 'journey:checkout#1'));
    const second = await writer.put(screenshot(bytes, 'journey:checkout#2'));
    expect(first.status === 'stored' && first.evidence.sha256, 'the first put').toBe(hash);
    expect(second.status === 'stored' && second.evidence.sha256, 'the second put').toBe(hash);
    expect(layoutFiles(root, hash), `files at the layout for ${hash}`).toHaveLength(1);
    expect(filesEqual(root, bytes), `files under the root holding the bytes of ${hash}`).toHaveLength(1);
    const other = png(32, 32, 1502);
    await writer.put(screenshot(other, 'journey:checkout#3'));
    expect(filesEqual(root, other), 'files holding the other bytes').toHaveLength(1);
    expect(filesEqual(root, bytes), `files holding ${hash} after the other put`).toHaveLength(1);
  });
});

describe('#15.409cc6eb Retention removes expired evidence but keeps evidence behind a decision and archived transcripts', () => {
  it('#15.409cc6eb after 31 days a pass removes the uncited file, keeps the cited one and the archived transcript, and keeps a file put 11 days before', async () => {
    const { root, store, clock } = await open();
    const writer = store.connect(journey);
    const expired = png(16, 16, 1511);
    const cited = png(16, 16, 1512);
    const expiredHash = sha256(expired);
    const citedHash = sha256(cited);
    await writer.put(screenshot(expired, 'journey:old#1'));
    await writer.put(screenshot(cited, 'journey:old#2'));
    const transcriptText = 'user: build the cart page\nagent: done, see journey:old#2\n';
    const transcript = stored(await storeText(store.connect({ role: 'deepbuild', via: 'capture' }), { kind: 'transcript', source: 'session:s-15', redaction: 'complete', license: anyUse }, [transcriptText]));
    expect(transcript, 'the transcript is stored byte for byte').toBe(sha256(transcriptText));
    clock.now += 20 * DAY;
    const recent = png(16, 16, 1513);
    const recentHash = sha256(recent);
    await writer.put(screenshot(recent, 'journey:new#1'));
    clock.now += 11 * DAY;
    const { removed } = await store.retain({ cited: new Set([citedHash]), archived: new Set([transcript]) });
    expect(removed, `the 31-day-old archived transcript ${transcript} was removed`).not.toContain(transcript);
    expect(removed, `the 31-day-old file a decision cites, ${citedHash}, was removed`).not.toContain(citedHash);
    expect(removed, `the 11-day-old file ${recentHash} was removed`).not.toContain(recentHash);
    expect(removed, 'what the pass removed').toEqual([expiredHash]);
    expect(await store.get(expiredHash), `the record of the expired file ${expiredHash}`).toBeUndefined();
    expect(layoutFiles(root, expiredHash), `files left for the expired ${expiredHash}`).toEqual([]);
    expect(await store.get(transcript), `the record of the archived transcript ${transcript}`).toBeDefined();
    expect(Buffer.from(await store.read(transcript)).toString('utf8'), `the archived transcript ${transcript}`).toBe(transcriptText);
    expect(Buffer.from(await store.read(citedHash)).equals(Buffer.from(cited)), `the cited file ${citedHash}`).toBe(true);
    expect(await store.get(recentHash), `the record of ${recentHash}`).toBeDefined();
  });
});

describe('#15.16394cf5 Evidence without a redaction label is refused', () => {
  const outcome = async (run: () => Promise<PutResult>): Promise<string> => {
    try {
      return (await run()).status;
    } catch (error) {
      return error instanceof EvidenceError ? `rejected ${error.code}` : `threw ${String(error)}`;
    }
  };

  it('#15.16394cf5 a put and a text with no label, or a label outside complete/incomplete/unknown, are refused and write nothing', async () => {
    const { root, store } = await open();
    const writer = store.connect(journey);
    const labels: [string, Record<string, unknown>][] = [['no label', {}], ['the label "none"', { redaction: 'none' }]];
    for (const [name, label] of labels) {
      const bytes = png(16, 16, name.length);
      const { redaction: _label, ...unlabelled } = screenshot(bytes, `journey:unlabelled ${name}`);
      const put = await outcome(() => writer.put({ ...unlabelled, ...label } as unknown as PutRequest));
      expect(['refused', 'rejected refused'], `a put with ${name}: ${put}`).toContain(put);
      expect(await store.get(sha256(bytes)), `the record of the put with ${name}`).toBeUndefined();
      expect(filesEqual(root, bytes), `files holding the put with ${name}`).toEqual([]);
      const line = `build log with ${name}\n`;
      const textRequest = { kind: 'log', source: `job:build ${name}`, license: anyUse, ...label } as unknown as TextRequest;
      const textResult = await outcome(() => storeText(writer, textRequest, [line]));
      expect(['refused', 'rejected refused'], `a text with ${name}: ${textResult}`).toContain(textResult);
      expect(await store.get(sha256(line)), `the record of the text with ${name}`).toBeUndefined();
      expect(filesContaining(root, utf8(line)), `files holding the text with ${name}`).toEqual([]);
    }
  });
});

describe('#15.910aee85 A stored file whose bytes change on disk is reported corrupt on read, and a put racing a retention pass leaves its file', () => {
  it('#15.910aee85 bytes changed on disk read as corrupt naming the hash, every time, and are never served as that hash', async () => {
    const { root, store } = await open();
    const bytes = png(32, 32, 1521);
    const hash = sha256(bytes);
    await store.connect(journey).put(screenshot(bytes, 'journey:corrupt#1', { declares: 'png' }));
    const [path] = layoutFiles(root, hash);
    expect(path, `the stored file for ${hash}`).toBeDefined();
    const changed = Buffer.from(readFileSync(path!));
    changed[changed.length - 20] = (changed[changed.length - 20]! + 1) % 256;
    writeFileSync(path!, changed);
    for (const attempt of ['first', 'second']) {
      const error = await rejection(store.read(hash));
      expect(error === 'resolved' ? `${hash} was served` : error.code, `the ${attempt} read of ${hash}`).toBe('corrupt');
      expect(error === 'resolved' ? '' : error.message, `the ${attempt} read names the hash`).toContain(hash);
    }
  });

  it('#15.910aee85 a retention pass run between a put\'s existence check and its write leaves the file present, readable and kept once cited', async () => {
    const seen: string[] = [];
    const passes: string[][] = [];
    let racing: string | undefined;
    const { root, store, clock } = await open(async (checked) => {
      seen.push(checked);
      if (checked === racing) passes.push((await store.retain({ cited: new Set(), archived: new Set() })).removed);
    });
    const writer = store.connect(journey);
    const bytes = png(32, 32, 1522);
    const hash = sha256(bytes);
    await writer.put(screenshot(bytes, 'journey:race#1', { declares: 'png' }));
    expect(layoutFiles(root, hash), `the first put of ${hash}`).toHaveLength(1);
    clock.now += 31 * DAY;
    racing = hash;
    const again = await writer.put(screenshot(bytes, 'journey:race#2', { declares: 'png' }));
    racing = undefined;
    expect(seen.filter((h) => h === hash), `existence checks the hook saw for ${hash}`).toHaveLength(2);
    expect(passes, 'retention passes run inside the hook').toHaveLength(1);
    expect(again.status, `the racing put of ${hash}`).toBe('stored');
    expect(layoutFiles(root, hash), `files for ${hash} after the racing put`).toHaveLength(1);
    expect(Buffer.from(await store.read(hash)).equals(Buffer.from(bytes)), `${hash} reads back`).toBe(true);
    clock.now += 400 * DAY;
    const later = await store.retain({ cited: new Set([hash]), archived: new Set() });
    expect(later.removed, `a later pass with ${hash} cited`).not.toContain(hash);
    expect(await store.get(hash), `the record of ${hash}`).toBeDefined();
    await expect(store.admitBaseline(hash), `${hash} as a decision's baseline`).resolves.toBeUndefined();
  });
});
