import { beforeAll, describe, expect, it } from 'vitest';
import { HISTORY_SHOWS, REPO, namesRemoval, outcomeOf, playHistory, revisionRows, showBinaryIn, type History } from './helpers.ts';

let history: History;

beforeAll(async () => {
  history = await playHistory(showBinaryIn(REPO), 'the change');
}, 30 * 60_000);

describe('AC2 a query of a kept revision answers as it did when that revision was shown', () => {
  it('AC2 deep_query rows and summary of each of 40 revisions of a 1 MB document, asked after all 40 shows, are byte for byte what they were right after that revision was shown', () => {
    expect(history.shown.length).toBe(HISTORY_SHOWS);
    const differ = history.shown
      .filter(({ rev }) => JSON.stringify(history.late.get(rev)) !== JSON.stringify(history.soon.get(rev)))
      .map(({ rev, refused }) => `rev ${rev}${refused ? ' (refused)' : ''}: right after its show ${history.soon.get(rev)?.join(' ').slice(0, 300)}; after all shows ${history.late.get(rev)?.join(' ').slice(0, 300)}`);
    expect(differ, 'revisions whose query answers changed after later shows').toEqual([]);
  });

  it('AC2 deep_query of a revision that was current answers with its rows, not no_revision, after all 40 shows', () => {
    const missing = history.shown
      .filter(({ refused }) => !refused)
      .filter(({ rev }) => (history.late.get(rev) ?? []).some((text) => text.includes('"no_revision"') || !text.includes(`"rev":${rev}`)))
      .map(({ rev }) => rev);
    expect(missing, 'kept revisions a query no longer reads').toEqual([]);
  });
});

describe('AC3 a refused revision still reads as refused, with its reason', () => {
  it('AC3 each show that leaves an item out without naming it in removes is refused with unintended_removal naming that item, and revisions lists that revision as refused after all 40 shows', () => {
    const rows = revisionRows(history.revisions);
    const refused = history.shown.filter((s) => s.refused);
    expect(refused.length).toBe(HISTORY_SHOWS / 10);
    for (const s of refused) {
      expect(outcomeOf(s.answer), `show ${s.show} is refused: ${s.answer.line.slice(0, 800)}`).toBe('refused');
      expect(namesRemoval(s.answer, s.dropped ?? ''), `show ${s.show}'s refusal names unintended_removal of ${s.dropped}: ${s.answer.line.slice(0, 800)}`).toBe(true);
      expect(rows.find((r) => r['rev'] === s.rev)?.['state'], `revisions lists rev ${s.rev} as refused`).toBe('refused');
    }
  });

  it('AC3 revisions after all 40 shows lists every shown revision once, the newest good one current and no refused one current', () => {
    const rows = revisionRows(history.revisions);
    expect(rows.map((r) => r['rev']), 'revisions lists each shown revision').toEqual(history.shown.map((s) => s.rev));
    const newestGood = [...history.shown].reverse().find((s) => !s.refused);
    expect(rows.filter((r) => r['state'] === 'current').map((r) => r['rev']), 'the newest good revision is the one current').toEqual([newestGood?.rev]);
    expect(rows.filter((r) => r['state'] === 'refused').map((r) => r['rev']), 'exactly the refused shows read as refused').toEqual(history.shown.filter((s) => s.refused).map((s) => s.rev));
  });
});
