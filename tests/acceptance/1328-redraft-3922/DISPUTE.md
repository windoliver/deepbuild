# Dispute: #1328's dispute tests, after #3922

**What the first draft asserts.** `tests/acceptance/1328/dispute.test.ts` holds #1328's AC4 (`#1328.1533f79d`) and AC5 (`#1328.3cf9c8d9`) through a real hub. Two of its AC4 tests assert that a dispute ends silently as `stands`:

- "a redraft that also fails on the work raises no ask, starts no third draft and the test stands": outcome `stands`, `{ jobs: 2, asks: 0 }`.
- "a redraft that passes and a third draft that fails on the work leave the two failing drafts deciding: the test stands with no ask": outcome `stands`, `{ jobs: 3, asks: 0 }`.

**What #3922 changes.** Its one criterion (`#3922.f8075d67`): "When two redrafts of a disputed blind test disagree on the work (one passes, one fails) — or when a dispute fails to clear automatically — `Acceptance.settle` raises one ask naming the criterion, test, and redraft outcomes instead of settling silently as `stands`."

- The second test is the criterion's first clause word for word, so on #3922's work it can't pass.
- The first test is the dispute that fails to clear automatically: its redraft agrees with the disputed test, the work still fails it, and the hub settles it as `stands` with no ask. The issue's body names it as its first finding and its fix direction asks for an ask there. Reasoning in `README.md`, The decision; `tests/acceptance/3922/README.md` takes the same decision.

The design's Dogfooding bullet still says no one is asked when the new draft also fails on the work. #3922 is newer and its criterion states the case, so these tests hold #3922's values, as #1328's own README held the issue's over that bullet.

**The redraft.** `dispute.test.ts` here holds every test of the first draft. The two above carry both tags and assert outcome `asked` with one ask, `{ jobs: 2, asks: 1 }` and `{ jobs: 3, asks: 1 }`; every other step and assertion in them is the first draft's, including that the test stays in place on the branch, the single redraft starts no third draft, and the redraft was blind. Every other test is unchanged in what it asserts and keeps its #1328 tag. "AC5 a dispute on a test that stood starts no job and raises no ask" plays the same single failing redraft; its assertions read only the reply to a further dispute and that no job or ask follows it, which #3922 keeps, so it is unchanged.

The first draft stays as written and runs by hand only; the implementing change maps it to this folder in `redrafted` in `scripts/lanes-lists.mjs`.
