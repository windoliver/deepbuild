import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, brief, fixtures, isObject, putEvidence, runShow, useBinary, useTemp, type JsonObject, type JsonValue } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('3465-film');

const THREAD = 'thread-alpha';
const SESSION = 'sess-alpha';
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const DOC = ulid('01JB3465D', 1);
const PLANTED = 'checks_matrix_and_range_only';

interface Assets { hlg: string; pq: string; plain: string }

function film(a: Assets): JsonObject {
  return {
    format: 1, profile: 'film', title: 'Phone recordings',
    description: 'Three phone recordings in the assets, none placed yet: one tagged HLG, one PQ, one BT.709.',
    requires: { modules: { media: '^1' } },
    size: [640, 360], transport: { frame_rate: [30, 1], span: '10s' },
    assets: { 'hlg.mp4': { sha256: a.hlg, license: 'CC0-1.0' }, 'pq.mp4': { sha256: a.pq, license: 'CC0-1.0' }, 'plain.mp4': { sha256: a.plain, license: 'CC0-1.0' } },
    layers: { main: { writer: `agent:${THREAD}`, title: 'Claude Code: phone recordings', order: 'a0' } },
    items: {},
  };
}

const linked = { start: '0s', in: '0s', rate: [1, 1] };
const pictureItem = (id: string, asset: string, n: number): JsonObject => ({
  id, kind: 'image@1', name: `Recording ${id}`, order: `a${n}`,
  params: { asset, box: [0, 0, 640, 360], fit: 'contain', alt: `The recording ${id}`, frames: { ...linked } },
});
const stripItem = (id: string, asset: string, track: number): JsonObject => ({
  id, kind: 'media.strip@1', name: `Recording ${id}`, order: `b${track}`,
  params: { track, src: { asset }, ...linked },
});
const create = (n: number, reason: string, item: JsonObject): JsonObject => ({
  call: 'deep_show', session: SESSION, doc: DOC,
  patch: { patch: ulid('01JB3465P', n), doc: DOC, base: 0, reason, ops: [{ op: 'create', item }] },
});

interface Placement { what: string; item: string; asset: string; transfer: 'hlg' | 'pq' }

function placements(a: Assets): Placement[] {
  return [
    { what: 'the HLG recording as `image@1` video frames', item: 'hlg.picture', asset: a.hlg, transfer: 'hlg' },
    { what: 'the HLG recording as a strip', item: 'hlg.strip', asset: a.hlg, transfer: 'hlg' },
    { what: 'the PQ recording as `image@1` video frames', item: 'pq.picture', asset: a.pq, transfer: 'pq' },
    { what: 'the PQ recording as a strip', item: 'pq.strip', asset: a.pq, transfer: 'pq' },
  ];
}

function scenario(evidence: string, a: Assets, planted?: string): JsonObject {
  const [hp, hs, pp, ps] = placements(a) as [Placement, Placement, Placement, Placement];
  return {
    evidence,
    sessions: { [SESSION]: { thread: THREAD, name: 'Claude Code: phone recordings', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, 640, 360] } },
    docs: { [DOC]: { panel: 'main', document: film(a) } },
    ...(planted === undefined ? {} : { planted }),
    calls: [
      { call: 'read', doc: DOC },
      create(1, 'show the HLG recording', pictureItem(hp.item, hp.asset, 1)),
      create(2, 'play the HLG recording as a strip', stripItem(hs.item, hs.asset, 1)),
      create(3, 'show the PQ recording', pictureItem(pp.item, pp.asset, 2)),
      create(4, 'play the PQ recording as a strip', stripItem(ps.item, ps.asset, 2)),
      { call: 'revisions', doc: DOC },
      { call: 'read', doc: DOC },
      create(5, 'show the BT.709 recording', pictureItem('plain.picture', a.plain, 3)),
    ],
  };
}

const issuesOf = (r: JsonObject): JsonObject[] => (Array.isArray(r['issues']) ? r['issues'] : []).filter((i): i is JsonObject => isObject(i));
const ids = (i: JsonObject): JsonValue[] => (Array.isArray(i['ids']) ? i['ids'] : []);
const textOf = (v: JsonValue): string => JSON.stringify(v);

function refusalFailures(p: Placement, r: JsonObject): string[] {
  const where = `${p.what} (item ${p.item}, asset ${p.asset}, transfer \`${p.transfer}\`)`;
  const f: string[] = [];
  if (r['outcome'] !== 'refused') f.push(`${where}: \`outcome\` is ${brief(r['outcome'])}; the check must refuse it for its transfer \`${p.transfer}\` (reply ${brief(r)})`);
  if (r['rev'] !== 0) f.push(`${where}: \`rev\` is ${brief(r['rev'])}; revision 0, the one before it, must stay current`);
  const naming = issuesOf(r).filter((i) => i['severity'] === 'error' && ids(i).includes(p.item) && textOf(i).includes(p.asset) && new RegExp(`\\b${p.transfer}\\b`).test(textOf(i)));
  if (naming.length === 0) f.push(`${where}: no error issue whose \`ids\` hold ${p.item} names the asset's hash and \`${p.transfer}\`; issues: ${brief(r['issues'])}`);
  return f;
}

const currentRevs = (r: JsonObject): JsonValue[] => (Array.isArray(r['revisions']) ? r['revisions'] : []).filter((row) => isObject(row) && row['state'] === 'current').map((row) => (row as JsonObject)['rev'] ?? null);

function judge(replies: JsonObject[], a: Assets): { refusals: string[]; rest: string[] } {
  const [read0, r1, r2, r3, r4, revs, readAfter, plain] = replies as [JsonObject, JsonObject, JsonObject, JsonObject, JsonObject, JsonObject, JsonObject, JsonObject];
  const refusals = placements(a).flatMap((p, k) => refusalFailures(p, [r1, r2, r3, r4][k]!));
  const rest: string[] = [];
  if (read0['rev'] !== 0) rest.push(`the first \`read\`: \`rev\` is ${brief(read0['rev'])}, not 0`);
  if (JSON.stringify(currentRevs(revs)) !== '[0]') rest.push(`after the four patches placing an HLG or PQ recording, \`revisions\` has ${brief(currentRevs(revs))} current; revision 0 must be (reply ${brief(revs)})`);
  if (readAfter['rev'] !== 0 || readAfter['hash'] !== read0['hash']) rest.push(`after the four patches, \`read\` shows \`rev\` ${brief(readAfter['rev'])} hash ${brief(readAfter['hash'])}; revision 0 (hash ${brief(read0['hash'])}) must stay current`);
  if (plain['outcome'] !== 'applied' || plain['rev'] !== 1) rest.push(`the 8-bit BT.709 recording as \`image@1\` video frames: \`outcome\` ${brief(plain['outcome'])} \`rev\` ${brief(plain['rev'])}; it must apply as revision 1 (reply ${brief(plain)})`);
  return { refusals, rest };
}

function stored(evidence: string): Assets {
  const fx = fixtures(join(evidence, '..'));
  return { hlg: putEvidence(evidence, readFileSync(fx.hlg10)), pq: putEvidence(evidence, readFileSync(fx.pq10)), plain: putEvidence(evidence, readFileSync(fx.bt709_8)) };
}

describe('criterion 3: a video tagged HLG or PQ is refused at check', () => {
  it('films placing the HLG and the PQ recording as image@1 video frames and as a strip are each refused naming the item, the asset hash and the transfer, revision 0 stays current, and the BT.709 recording still applies', () => {
    const evidence = join(temp(), 'evidence');
    const a = stored(evidence);
    const replies = runShow(deepShow(), scenario(evidence, a), 'the film placing HLG and PQ recordings');
    const j = judge(replies, a);
    expect([...j.refusals, ...j.rest], [...j.refusals, ...j.rest].join(' | ')).toEqual([]);
  }, TIMEOUT);

  it(`the planted ${PLANTED} lets the HLG and PQ placements through and the same judgment fails naming hlg and pq`, () => {
    const evidence = join(temp(), 'evidence');
    const a = stored(evidence);
    const replies = runShow(deepShow(), scenario(evidence, a, PLANTED), `the film placing HLG and PQ recordings (planted ${PLANTED})`);
    const j = judge(replies, a);
    expect(j.refusals.some((f) => f.includes('transfer `hlg`')), `the planted check's HLG placements must fail the judgment naming \`hlg\`; failures: ${j.refusals.join(' | ') || 'none'}`).toBe(true);
    expect(j.refusals.some((f) => f.includes('transfer `pq`')), `the planted check's PQ placements must fail the judgment naming \`pq\`; failures: ${j.refusals.join(' | ') || 'none'}`).toBe(true);
  }, TIMEOUT);
});
