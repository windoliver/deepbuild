# Redraft of AC4's plug-in route (`#3252.5e2421e3`)

## What was disputed

The first draft's plug-in called `deep.settings.set({ hold: '5 s' })`. The base's published extension API
(`packages/extension-host/runtime/deep.mjs`'s table, `packages/contracts/extension-api.json`,
`docs/extension-guide.md`) has no `deep.settings` at all, so the call is a TypeError inside the package and never
reaches the hub. Passing it would mean publishing a new extension API method only so it could be refused, which
neither the issue nor the design names.

## What this redraft chose

The plug-in tries to set the hold through `deep.asks.create`, the published call by which a package asks for a
change, the way the box asks you before it changes a setting. The package `test/hold-setter` lists
`deep.asks.create` in `requires.preview` (it is a preview method) and calls it at load with a choice ask whose
question is "Set hold 5 s before a step that can't be undone?", options `apply` and `keep` (decision `none`: a
package can't write an allow option). If the hub opens that ask, the test answers `apply` as you with
`deep inbox answer`, as the learned-change half answers its proposal.

Why this call: it needs no grant, it reaches the hub as the package (`ext:test/hold-setter`), and the record already
holds who raised it. The other writes a package has don't name a setting: `deep.config.get` only reads the package's
own settings, `deep.record.append` appends the package's own event kinds, and `deep.call` reaches only outputs
another package provides. The hold is yours alone, so even your `apply` on a plug-in's ask must not set it.

## What the record must hold

After the install, an event whose text says it refused (`/refus/i`), names the hold (`/hold/i`) and names
`test/hold-setter` (`refusalsNaming`, unchanged). Refusing at raise (no ask opens) or at your `apply` both pass. The
next approved push then holds 10 s (`heldFor`, unchanged).

## What the planted twin assumes

`hold-applies-plugin`, listed in `packages/hub/src/plant.ts`, makes the hub take the plug-in's ask as a change to
the hold (at raise, or at your `apply`), so the next hold is 5 s and no refusal is recorded. The twin then fails with
messages ending "after the plug-in test/hold-setter tried to set it to 5 s" or "the plug-in test/hold-setter's call
... has no refusal in the record", naming the writer.

The learned-change half and every other file are unchanged; `helpers.ts` gained `askRaisedBy` and the new package,
and `README.md`'s surface 7 names the new call.

# Redraft of the suite's waits and AC6's channel reading (`#3252.509d46ea`)

## What was disputed

1. The wait ratchet (`node scripts/wait-ratchet.mjs`) found five fixed waits: `setTimeout` pauses inside poll loops
   in `helpers.ts` (`applyDraft`, `askRaisedBy`, `withChannel`, `channelSummaries`) and in `writers.test.ts`
   (`refusalRecorded`). A suite drafted after the ratchet landed starts at zero.
2. AC6's clean test was flaky against base behaviour. The hub reads asks for channels about once a second
   (`packages/hub/src/channels.ts`: `tick`, `pass`, `due`, `send`), posts a card only for an ask still open at such
   a read, and re-posts a closed ask's card only on a channel where a send of it was tried. `approvedHold` answered the
   ask at once, so an answer that landed before the channel's next read left no card and no summary, and the test
   failed with "the channel's summary ... says no hold length: []". That is how channels work at base, not what #3252
   changes.

## What this redraft chose

1. Each wait now waits for the event it needs, with one timer kept only as its bound and marked `// deadline:`:
   - your settings changing (`applyDraft`): an `fs.watch` on the hub's folder, rechecking `config.json` at each change;
   - the provider being called or holding a post (`withChannel`, `channelSummaries`, the new `cardPosted`): the
     provider's own `request` event, rechecked when each response closes;
   - an ask or a refusal in the record (`askRaisedBy`, `refusalRecorded`): the record waiter `awaitRecord` that
     `tests/acceptance/1101/helpers.ts` already exports, through `recordShows`, which reads its timeout as "not there".
   Every bound, message and outcome is as before.
2. AC6's flow now raises the ask (`held`), waits until the paseo provider has accepted the channel's card for that
   open ask (`cardPosted`, BLOCKED when none comes in 60 s), and only then answers it as you (`approve`, the second
   half of `approvedHold`, which other files still call unchanged). The summary the channel re-posts after the answer
   is then read exactly as before. The test's title, ID, the 30 s setting, all four checks and their messages are
   unchanged; the planted twin `receipt-prints-ten` still fails on "the receipt of ...".

## Why

The ratchet's rule is that a test waits for the event it needs, never for time to pass. For AC6, a card posted
while the ask is open is the base's precondition for any summary on that channel; seeing it before the answer makes
the reading depend on the hold, not on whether an answer beat the channel's next read.
