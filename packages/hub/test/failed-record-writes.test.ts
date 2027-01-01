import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rootOf } from '../src/paths.js';
import { BOARD, DOC, hubAt, inAFolder, type SavingHub } from './save-stand.js';

const FRAME_HEADER = 24;
const FRAME = FRAME_HEADER + 4096;
const MOST_FRAMES = 64;
const CHANGED = { ...BOARD, title: 'A board, changed' };
const sizeOf = (file: string): number => statSync(file).size;
const faultOnDisk = (dir: string, sha: string): string[] => {
  const file = join(rootOf(dir).evidence, sha.slice(0, 2), sha.slice(2));
  if (!existsSync(file)) return [`${sha} is missing`];
  return createHash('sha256').update(readFileSync(file)).digest('hex') === sha ? [] : [`${sha} is torn`];
};
const limitFilesTo = (bytes: number | 'unlimited'): void => void execFileSync('prlimit', [`--pid=${process.pid}`, `--fsize=${bytes}:`]);

interface After { recorded: boolean; problems: string[] }
type Limited = (hub: SavingHub) => Promise<void>;

async function reopenedAsItLies(dir: string): Promise<{ rev: number; problems: string[] }> {
  return inAFolder(async (copy) => {
    cpSync(dir, copy, { recursive: true });
    const hub = await hubAt(copy);
    try {
      const recorded = await hub.canvas.docRevision(DOC);
      const read = await hub.canvas.canvasCall({ call: 'read', doc: DOC });
      const evidence = (await hub.revisions()).at(-1) as [string, string];
      const { entries } = JSON.parse(Buffer.from(await hub.store.read(evidence[1])).toString('utf8')) as { entries: { sha256: string }[] };
      const faults = [...evidence, ...entries.map((entry) => entry.sha256)].flatMap((sha) => faultOnDisk(copy, sha));
      return { rev: recorded!.rev, problems: [
        ...(read.rev === recorded!.rev && read.hash === recorded!.hash ? [] : [`the record's newest is revision ${recorded!.rev}, and the core opens ${JSON.stringify(read).slice(0, 300)}`]),
        ...faults.map((fault) => `of the files revision ${recorded!.rev} names, ${fault}`),
      ] };
    } finally { await hub.close(); }
  });
}

const secondRevisionSaved = (limited: Limited, append?: Parameters<typeof hubAt>[2]): Promise<After> => inAFolder(async (dir) => {
  const hub = await hubAt(dir, 'writable', append);
  try {
    expect((await hub.show()).outcome).toBe('presented');
    await hub.settled();
    await limited(hub);
    await hub.settled();
    limitFilesTo('unlimited');
    const { rev, problems } = await reopenedAsItLies(dir);
    const told = hub.told.filter((text) => text.includes(`doc:${DOC} rev 2 `)).length;
    return { recorded: rev === 2, problems: [...problems, ...(told === (rev === 2 ? 0 : 1) ? [] : [`revision 2 is ${rev === 2 ? '' : 'not '}recorded, and its agent is told ${told} times that it isn't`])] };
  } finally {
    limitFilesTo('unlimited');
    await hub.close();
  }
});

const logStopsAt = (bytesOn: number): Limited => async (hub) => {
  const held = hub.holdTheNextSync();
  expect((await hub.show(DOC, CHANGED)).outcome).toBe('presented');
  await held.reached;
  limitFilesTo(sizeOf(join(hub.dir, 'record.db-wal')) + bytesOn);
  held.finish();
};

const nothingStops: Limited = async (hub) => {
  expect(await reopenedAsItLies(hub.dir)).toEqual({ rev: 1, problems: [] });
  expect((await hub.show(DOC, CHANGED)).outcome).toBe('presented');
};

const indexStopsAt = (bytesOn: number): Limited => async (hub) => {
  limitFilesTo(sizeOf(join(rootOf(hub.dir).evidence, 'records.jsonl')) + bytesOn);
  expect((await hub.show(DOC, CHANGED)).outcome).toBe('presented');
};

async function afterEachFailedLogWrite(append?: Parameters<typeof hubAt>[2]): Promise<{ failed: number; problems: string[] }> {
  const problems: string[] = [];
  for (let write = 0; write < 2 * MOST_FRAMES; write++) {
    const at = Math.floor(write / 2) * FRAME + (write % 2) * FRAME_HEADER;
    const after = await secondRevisionSaved(logStopsAt(at), append);
    problems.push(...after.problems.map((problem) => `log write ${write + 1} failed: ${problem}`));
    if (after.recorded) return { failed: write, problems };
  }
  throw Error(`INCONCLUSIVE: the event takes more than ${MOST_FRAMES} pages of the log`);
}

describe.runIf(process.platform === 'linux')('a write that fails after the reply, while the revision is being recorded', () => {
  it('with no write failing, each revision opens again whole', async () => {
    expect(await secondRevisionSaved(nothingStops)).toEqual({ recorded: true, problems: [] });
  }, 120_000);

  it('in the log, each in turn: a hub opened again holds the revision before it whole, and the agent is told', async () => {
    const { failed, problems } = await afterEachFailedLogWrite();
    expect(problems).toEqual([]);
    expect(failed).toBeGreaterThan(1);
  }, 600_000);

  it('in the index of the evidence store, at its start and part way: the same', async () => {
    for (const bytesOn of [0, 40]) expect(await secondRevisionSaved(indexStopsAt(bytesOn)), `${bytesOn} bytes on`).toEqual({ recorded: false, problems: [] });
  }, 120_000);

  it('a hub whose writer swallows a failed append is caught at every one', async () => {
    const { failed, problems } = await afterEachFailedLogWrite((record, connection, input) => record.append(connection, input).catch(() => undefined));
    expect(failed).toBeGreaterThan(1);
    expect(problems).toHaveLength(failed);
  }, 600_000);
});
