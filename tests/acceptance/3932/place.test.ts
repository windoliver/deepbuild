import { describe, expect, it } from 'vitest';
import { JOURNEY, TAG, world } from './world.ts';

const ROUNDS = 8;

describe(`${TAG} a newer snapshot keeps its session's place in the slow lane's queue`, () => {
  it(`${TAG} b's newer snapshot starts ahead of c's, whose session queued after b and before b stopped again`, async () => {
    const w = world();
    await w.running('a', 'a1');
    const b1 = await w.stop('b', 'b1');
    const c1 = await w.stop('c', 'c1');
    expect([w.started, w.gate.slowUnstarted(b1), w.gate.slowUnstarted(c1)], "a's run holds the one slot a slow run may, so b's and c's checks are queued, b's first").toEqual([['a1'], [JOURNEY], [JOURNEY]]);
    const b2 = await w.stop('b', 'b2');
    expect([w.started, w.gate.slowUnstarted(b2)], "b's newer snapshot is queued, and nothing started while a's run holds the slot").toEqual([['a1'], [JOURNEY]]);
    const first = await w.end('a1');
    expect(first, `the snapshot whose run starts once a's run ends: b2 has the place b1 had, ahead of c1; started, in order: ${w.started.join(' ')}`).toBe('b2');
    const second = await w.end('b2');
    expect(second, `the snapshot whose run starts once b's run ends; started, in order: ${w.started.join(' ')}`).toBe('c1');
    expect(w.started, 'every run that started, in order: none on b1, whose place b2 took').toEqual(['a1', 'b2', 'c1']);
  });

  it(`${TAG} a session that stops again each time another session queues is not passed over: its run starts at the first slot to free`, async () => {
    const w = world();
    await w.running('a', 'a1');
    await w.stop('b', 'b1');
    const onB = (): string[] => w.started.filter((snapshot) => snapshot.startsWith('b'));
    let going = 'a1';
    for (let round = 1; round <= ROUNDS && onB().length === 0; round++) {
      const other = round % 2 === 1 ? 'c' : 'a';
      await w.stop(other, `${other}${round}`);
      await w.stop('b', `b${round + 1}`);
      going = await w.end(going);
    }
    expect(onB(), `runs started on a snapshot of b, which queued second and stopped again before each slot freed, ${ROUNDS} slots at most; started, in order: ${w.started.join(' ')}`).toEqual(['b2']);
    expect(w.started, 'every run that started, in order').toEqual(['a1', 'b2']);
  });
});
