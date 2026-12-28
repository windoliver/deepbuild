import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { openRecord, ulid, type Connection } from '@deepbuild/record';
import { Holds, pushTargets } from '../../../packages/hub/src/holds.ts';
import type { HookMeta } from '../../../packages/hub/src/wire.ts';

const refs = (line: string): string[] => pushTargets(line).map((t) => t.ref);

describe('#3858.3b779852 a redirection word is skipped wherever it stands in a push', () => {
  it('#3858.3b779852 `git push upstream main 2>&1`, `git push 2>&1 upstream main`, `git push &>/dev/null upstream main` and `git push >&2 upstream` each read as going to upstream', () => {
    const lines = ['git push upstream main 2>&1', 'git push 2>&1 upstream main', 'git push &>/dev/null upstream main', 'git push >&2 upstream'];
    expect(lines.map((line) => [line, pushTargets(line)])).toEqual(lines.map((line) => [line, [{ kind: 'remote', ref: 'upstream' }]]));
  });
});

describe('#3858.928a8605 a -c remote.pushDefault before the push', () => {
  it('#3858.928a8605 `git -c remote.pushDefault=fork push` reads as going to fork', () => {
    expect(pushTargets('git -c remote.pushDefault=fork push')).toEqual([{ kind: 'remote', ref: 'fork' }]);
  });
});

describe('#3858.15324085 a -c remote.origin.pushurl before the push', () => {
  it('#3858.15324085 `git -c remote.origin.pushurl=https://elsewhere.test/x.git push` does not read as going to origin', () => {
    const line = 'git -c remote.origin.pushurl=https://elsewhere.test/x.git push';
    expect(refs(line), `${line} names origin as its target`).not.toContain('origin');
  });
});

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

describe("#3858.91df0242 the card of a held push names the push's target", () => {
  it('#3858.91df0242 the card of a held `git push 2>&1 upstream main` names upstream as its target, never origin', async () => {
    dir = mkdtempSync(join(tmpdir(), 'a3858-'));
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d' }, default: { authority: 'no' } } }));
    let t = 1_760_000_000_000;
    const now = () => (t += 1000);
    const record = await openRecord({ path: join(dir, 'record.db'), now });
    try {
      const asks = await openAsks({ record, now, deliver: () => undefined, home: dir });
      const as = (writer: string, session: string): Connection => ({ writer, actor: 'you', scope: 'you', session, agent: 'claude-code' });
      const holds = new Holds({
        raw: (q, params) => record.raw(q, params), asks: () => asks, now, plant: undefined, sorter: undefined,
        append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({ kind: 'commit', ref: '0'.repeat(40) }),
        archived: async () => undefined, reading: async () => undefined,
      });
      await record.append(as('core', 's1'), { v: 1, id: ulid(now()), kind: 'question.proceeded', ts: now(), data: { question: 'Push it upstream?', rule: 'r' } });
      const label = 'git push 2>&1 upstream main';
      const held = await holds.gate({ session: 's1', agent: 'claude-code', cwd: dir } as HookMeta, { label, classes: ['push'] });
      expect(held ?? 'let through', 'the push waits on an ask').toContain('ask/');
      const [ask] = (await record.raw("SELECT id FROM asks WHERE kind = 'authority'")) as { id: string }[];
      expect(ask, 'one authority ask holds the push').toBeDefined();
      const card = await asks.card(`ask:${ask!.id}`);
      const named = card.targets.map((target) => target.ref);
      expect(named, `the card of ${label} names its targets`).toContain('upstream');
      expect(named, `the card of ${label} names origin`).not.toContain('origin');
    } finally {
      await record.close();
    }
  }, 60_000); // deadline: opening a record and the asks core on a loaded machine, well past the 5 s default
});
