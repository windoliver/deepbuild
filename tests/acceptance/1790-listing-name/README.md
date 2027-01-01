# Acceptance tests for #1790: the listing a `doc.patched` event names

Written blind from issue #1790's body as it stood on 2026-12-31, the design sections it links, AGENTS.md and base commit
`3cbfd06126` (main). At that base a show reply already carries `closure`, and no event names a listing. Nothing was run
on the drafting machine: no build, test or lint. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

The suite covers two sentences and nothing else:

- **Scope:** "The listing is written by hash and named by the revision's `doc.patched` event. A patch that changes no
  reference names the same listing and writes none".
- **Part of criterion 4:** "A patch that changes only values names the same listing hash as the revision before it." The
  rest of that criterion (failed writes, the sync-recording shim and their two planted writers) stays open, so no test
  title carries the criterion's tag and this suite never proves the criterion.

| Sentence | Surface | Expected | Wrong program |
|---|---|---|---|
| Scope | the `doc.patched` event in `record.jsonl`, and the evidence store | a patch that swaps a material map is recorded by an event naming one listing; against revision 1's, that listing gains the new map's hash and loses the old one's | the base, whose event names none; one that names the first listing for ever |
| Part of criterion 4, and Scope | the same, after two patches that change only values | both events name revision 1's `closure`, and the store holds 1 listing | the base; the planted lister below |
| Both, in the hub's record | `doc.patched` events read through `events.read` | the whole revision and the value patch name one listing and the store holds only it; the asset swap's listing holds the new picture | the base; an implementation wired only into `deep-show run` |

## The planted lister

`test-closure-listing-every-revision` is a Cargo feature of `deep-show` that doesn't exist at the base. Built with
`full`, it writes every revision a listing of its own, whose `rev` is that revision's, and names it in the event. The
readings must then show a new listing at revisions 2 and 3 and 3 listings in the store. `twins.json` names it under
criterion 4's tag because the file is keyed by tag; since no test carries that tag, the proof lane doesn't pair them, and
the test in `patches.test.ts` builds and runs the feature itself, as `../1790/listing.test.ts` does.

## How an event "names" a listing

The issue gives the event no field name, so the tests assume none: exactly one 64-hex string anywhere in the event is
the name of an evidence blob that hashes to it and is a JSON object with an `entries` array and a `count`.

## Routes by which a document reaches the record

| Route | Writer at the base | Covered |
|---|---|---|
| A patch through `deep-show run` with a `state` folder | `commit`, `crates/deep-show/src/shared/calls.rs` | `patches.test.ts` |
| An agent's whole revision through the hub | `recordRevision`, `packages/hub/src/hub-canvas.ts` | `hub-record.test.ts` |
| An agent's patch through the hub | the same | `hub-record.test.ts` |
| A whole revision of a stored shared document through `deep-show run` | `commit`, reached from `show_shared` | no |
| `deep show` from the CLI through the hub | `recordRevision`, as you | no |
| An undo, by either writer | the same two | no |

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/1790-listing-name --no-file-parallelism
npx tsc -p tests/acceptance/1790-listing-name/tsconfig.json
```

`hub-record.test.ts` needs the built CLI and `deep-hook`, and builds `deep-show` without the planted feature first, since
the hub runs the newest one under `target/`. It runs the checkout's own `target/`, so not under a `CARGO_TARGET_DIR`
elsewhere. It asks for no pixels.

## Where each test fails at the base

- `patches.test.ts`, first and second test, and `hub-record.test.ts`: `revision N's doc.patched event names one closure
  listing by the hash of a blob in the evidence store`, 0 where 1 is expected; N is 2 in the first two and 1 in the hub's.
- `patches.test.ts`, planted test: `deep-show builds with --features full,test-closure-listing-every-revision`, since
  the feature doesn't exist.

Not verified by a run: that these patches of `closure.scene` are applied and that the hub presents the one-picture board.
A refusal fails at `patch N is applied as revision N+1` or `the whole revision is presented`, before any event is read.
