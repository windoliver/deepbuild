import { createHash } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { CLEAN, TIMEOUT, cleanup, recordedPatch, savedFirstRevision, useShows, type Patched, type Saved } from '../../../tests/acceptance/1790-save/helpers.ts';

const HUBS = 120;
const AT_ONCE = 4;
const shows = useShows([CLEAN]);
afterAll(cleanup, TIMEOUT);

const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function nameOf(saved: Saved, root: string, path: string, bytes: Buffer): string {
  const added = saved.revisions.added.find((one) => one.sha256 === sha(bytes));
  if (added) return `[${added.what}]`;
  if (path.includes('/evidence/') && bytes[0] === 0x7b) {
    const value = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
    if (value['items'] && value['assets']) return '[stored document]';
    if (Array.isArray(value['entries'])) return '[closure listing]';
  }
  return path.slice(root.length + 1).replace(/[0-9a-f]{16,}/g, (hex) => `${hex.slice(0, 6)}…`);
}

interface Row { n: number; name: string; bytes: Buffer }
function counted(saved: Saved, patched: Patched) {
  const { ops, home, hubPid } = patched;
  const at = (name: string): number => ops.findIndex((op) => op.kind === 'mark' && op.name === name);
  const [placing, sent, answered] = [at('placing'), at('sent'), at('answered')];
  const reply = ops.findLastIndex((op, k) => k > sent && k < answered && op.kind === 'answer' && op.pid === hubPid);
  const rows: Row[] = [];
  const said: string[] = [];
  let documentHash = '';
  let run: Row[] = [];
  const commits = (of: Row[]): string => {
    const frames: number[] = [];
    let open = 0;
    for (const { bytes } of of) if (bytes.length === 24) { open += 1; if (bytes.readUInt32BE(4) !== 0) { frames.push(open); open = 0; } }
    return `${frames.length} commits of ${frames.join('+')} pages${open ? `, ${open} pages uncommitted` : ''}${of.some(({ bytes }) => bytes.length === 32) ? ', log header' : ''}`;
  };
  const flush = (): void => {
    if (!run.length) return;
    const [first, last] = [run[0]!, run.at(-1)!];
    said.push(`${first.n}${last.n > first.n ? `-${last.n}` : ''} ${first.name}${first.name === 'ledger.db-wal' ? ` (${commits(run)})` : ''}`);
    run = [];
  };
  let record = 0;
  for (let k = placing; k < ops.length && !record; k += 1) {
    const op = ops[k]!;
    if (k === reply) { flush(); said.push('<<reply>>'); }
    if (k === answered) { flush(); said.push('<<count read>>'); }
    if (op.kind !== 'write') continue;
    const row = { n: rows.length + 1, name: nameOf(saved, home.root, op.path, op.bytes), bytes: op.bytes };
    rows.push(row);
    if (run.length && run[0]!.name !== row.name) flush();
    run.push(row);
    if (row.name === '[stored document]') documentHash = sha(op.bytes);
    if (documentHash && row.name.startsWith('ledger.db') && op.bytes.includes(documentHash)) { flush(); said.push('<<record names the document>>'); record = row.n; }
  }
  flush();
  const before = (end: number): number => ops.filter((op, k) => op.kind === 'write' && k > placing && k < end).length;
  return {
    numbered: patched.writes, beforeReply: before(reply), beforeCountRead: before(answered), record,
    listing: rows.filter((row) => row.name === '[closure listing]').map((row) => row.n).join(','),
    document: rows.filter((row) => row.name === '[stored document]').map((row) => row.n).join(','), said: said.join('; '),
  };
}

it(`how ${HUBS} fresh hubs number the writes of the same patch`, async () => {
  shows.bin(CLEAN);
  const saved = await savedFirstRevision();
  const all: ReturnType<typeof counted>[] = [];
  const shape = new Map<string, number>();
  const lane = async (): Promise<void> => {
    while (all.length + inFlight < HUBS) {
      inFlight += 1;
      const patched = await recordedPatch(saved);
      const one = counted(saved, patched);
      rmSync(join(patched.home.tmp), { recursive: true, force: true });
      inFlight -= 1;
      all.push(one);
      console.log(`WRITES hub ${all.length}: numbered ${one.numbered}, before the reply ${one.beforeReply}, before the count is read ${one.beforeCountRead}, listing ${one.listing}, document ${one.document}, record ${one.record || 'not seen'} :: ${one.said}`);
    }
  };
  let inFlight = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, lane));
  for (const one of all) {
    const key = `numbered ${one.numbered} | before the reply ${one.beforeReply} | listing ${one.listing} | document ${one.document}`;
    shape.set(key, (shape.get(key) ?? 0) + 1);
  }
  for (const [key, hubs] of [...shape].sort((a, b) => b[1] - a[1])) console.log(`WRITES total: ${hubs} of ${all.length} hubs: ${key}`);
  expect(all).toHaveLength(HUBS);
}, 1_500_000);
