import { describe, expect, it } from 'vitest';
import { SlowQueue } from '../src/slow-queue.js';

const order = (q: SlowQueue<{ claim: string }>): string[] => [...q].map(([, p]) => p.claim);

describe('the slow lane queue', () => {
  it('seats the claim that replaced a place where the place was', () => {
    const q = new SlowQueue<{ claim: string }>();
    q.set('a', { claim: 'a1' });
    q.set('b', { claim: 'b1' });
    q.replaced('a', 'a2');
    q.set('c', { claim: 'c1' });
    q.set('a', { claim: 'a2' });
    expect(order(q)).toEqual(['a2', 'b1', 'c1']);
  });

  it('seats any other claim of that session at the tail, once the one that replaced it queued nothing', () => {
    const q = new SlowQueue<{ claim: string }>();
    q.set('a', { claim: 'a1' });
    q.set('b', { claim: 'b1' });
    q.replaced('a', 'a2');
    q.set('c', { claim: 'c1' });
    q.set('a', { claim: 'a3' });
    expect(order(q)).toEqual(['b1', 'c1', 'a3']);
  });
});
