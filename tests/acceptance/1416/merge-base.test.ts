import { describe, expect, it } from 'vitest';
import { HISTORY_SHOWS, REPO, mergeBaseShowBinary, playHistory, showBinaryIn } from './helpers.ts';

describe('AC2 a query of any kept revision returns what the merge base returns', () => {
  it('AC2 every deep_query of 40 revisions of a 1 MB document, refused ones included, right after each show and after all of them, is byte for byte the merge base\'s answer', async () => {
    const base = mergeBaseShowBinary();
    const change = await playHistory(showBinaryIn(REPO), 'the change');
    const before = await playHistory(base.bin, `the merge base ${base.commit}`);
    expect(change.shown.map((s) => s.rev), 'both programs number the 40 shows alike').toEqual(before.shown.map((s) => s.rev));
    expect(change.shown.length).toBe(HISTORY_SHOWS);
    const differ: string[] = [];
    for (const { rev, refused } of change.shown) {
      for (const [when, ours, theirs] of [['right after its show', change.soon, before.soon], ['after all shows', change.late, before.late]] as const) {
        const a = ours.get(rev) ?? [];
        const b = theirs.get(rev) ?? [];
        b.forEach((text, i) => { if (a[i] !== text) differ.push(`rev ${rev}${refused ? ' (refused)' : ''} ${when}, query ${i + 1}: change ${String(a[i]).slice(0, 300)}; merge base ${text.slice(0, 300)}`); });
      }
    }
    expect(differ, 'deep_query answers that differ from the merge base\'s').toEqual([]);
  }, 60 * 60_000);
});
