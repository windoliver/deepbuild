import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, expect, it } from 'vitest';
import { replicaPlay } from '../src/drive.js';

type Json = Record<string, unknown>;

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const evidence = mkdtempSync(join(tmpdir(), 'deep-bundle-play-'));
afterAll(() => rmSync(evidence, { recursive: true, force: true }));

function keptAsEvidence(bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function webExportOf(document: Json, stores: Json = document, keepsDocument = true): Json {
  const named = sha256(Buffer.from(JSON.stringify(document)));
  const stored = gzipSync(Buffer.from(JSON.stringify(stores)));
  const index = Buffer.from(`<!doctype html><script type="application/json" id="deep-bundle">${JSON.stringify({ document: named })}</script>`);
  return {
    target: 'web', fallback: 'tour_only',
    files: [
      { path: 'index.html', sha256: keptAsEvidence(index), bytes: index.length },
      { path: `${sha256(stored)}.gz`, sha256: keepsDocument ? keptAsEvidence(stored) : sha256(stored), bytes: stored.length, inflated: { bytes: 0, sha256: named } },
    ],
  };
}

const outside = 'deep-bundle-play-index-outside-the-evidence.html';
writeFileSync(join(evidence, '..', outside), `<script type="application/json" id="deep-bundle">${JSON.stringify({ document: 'x' })}</script>`);
afterAll(() => rmSync(join(evidence, '..', outside), { force: true }));

const revision: Json = { id: '01JD1046H00000000000000001', title: "the hub's revision", ports: { out: {} } };
const bundled: Json = { id: revision.id, title: 'the document the bundle holds' };
const play = { seed: 7, span: { steps: 0 }, values: [], frames: [], document: revision, evidence };

it('a play whose subject is a web player bundle is sent the document the bundle holds in the revision\'s place, and a play with no subject the revision', () => {
  expect(replicaPlay({ ...play, subject: { export: webExportOf(bundled) } })).toEqual({ ...play, document: bundled });
  expect(replicaPlay(play)).toEqual(play);
});

it('a subject the hub can\'t read a bundle\'s own document from is refused, naming why, and nothing is played', () => {
  const other: Json = { id: '01JD1046H00000000000000002', title: 'another piece' };
  const unkept: Json = { id: revision.id, title: 'a document no evidence holds' };
  const refused: [string, Json, string][] = [
    ['a page of the export', { export: webExportOf(bundled), page: 'tour.html' }, 'no web player bundle'],
    ['a bundle whose document the evidence doesn\'t hold', { export: webExportOf(unkept, unkept, false) }, 'holds no document'],
    ['a bundle whose stored document isn\'t the bytes its index page names', { export: webExportOf(bundled, revision) }, sha256(Buffer.from(JSON.stringify(bundled)))],
    ['a bundle of another piece', { export: webExportOf(other) }, String(other.id)],
    ['a receipt whose index page\'s hash is a path out of the evidence', { export: { target: 'web', files: [{ path: 'index.html', sha256: `../${outside}` }] } }, 'holds no index page'],
  ];
  for (const [what, subject, why] of refused) {
    const reply = replicaPlay({ ...play, subject }) as { ok?: unknown; document?: unknown; error?: { message?: unknown } };
    expect([reply.ok, reply.document], `${what} is refused and plays no document`).toEqual([false, undefined]);
    expect(String(reply.error?.message), `${what} is refused, naming why`).toContain(why);
  }
});
