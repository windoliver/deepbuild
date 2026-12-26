# Dispute: both drafts' criteria 4 and 5

This redraft exists because of this dispute. It takes criteria 4 and 5 from two earlier drafts:

- the first draft's `tests/acceptance/1933/ac4-receipt-loop.test.ts` and `ac5-pass-through.test.ts`;
- the first redraft's `tests/acceptance/1933-redraft/ac4-receipt-keys.test.ts` and `ac5-pass-through.test.ts`.

This file is the work's, not the blind job's: the job wrote the other files of this folder and never saw this one.

## What fails

- **The first draft.** Its two clean tests read `baked` beside `outcome` in the export's reply. The export's reply holds
  its receipt in `receipt`, and the receipt carries `baked` with the criteria's values (`../1933-redraft/DISPUTE.md`).
- **The first redraft.** Its arm .glb has two root joints, `upper` and `head`, in one skin, with no node above both.
  The pinned validator rejects that file as written, before any export:

  ```
  2.0.0-dev.3.10 {"errors":1,"codes":["SKIN_NO_COMMON_ROOT /skins/0/joints"]}
  ```

  The export passes an asset's skin through as delivered and fails `asset.validate` on any validator error. So all four
  of that redraft's AC4 and AC5 tests stop at `asset.validate`, on the work at `0df62adc5d`:

  ```
  AssertionError: the reaching arm is exported: {"outcome":"failed","code":"asset.validate","issues":[{"check":"asset.validate","code":"SKIN_NO_COMMON_ROOT","severity":"error","ids":[],"path":"/skins/0/joints","what":"Joints do not have a common root."}],…}
  ```

  The first draft's character also has two root joints, `shoulder` and `neck`. Its file passes only because of the
  order of its joints. The validator intersects each joint's ancestors in turn, and starts again from the next joint's
  when the running set is empty. In the first draft the set empties at `neck` and starts again at `head`, its last
  joint, so it ends non-empty. In the first redraft it empties at `head`, its last joint, and stays empty.

The work can't make these tests pass. One reads a field the reply doesn't hold. The other needs the export to change a
delivered skin's joint tree.

## How the redraft was made

Criteria 4 and 5 went to a fresh blind job with the same inputs: issue #1933, the design and the base `a98f272d5d`. It
never saw the work, either earlier draft or a dispute, and was not told why a redraft was asked for. Its brief added one
base fact: the export runs the pinned validator on every file and fails `asset.validate` on any error, so a fixture's
own .glb must validate clean. Its fixture puts a `root` joint above the arm and the head, and validates with 0 errors.
Its base run is in `BASE-FAILURE.txt`.

On the work at `0df62adc5d` it passes, 4 of 4: both criteria and both planted twins.

## What runs

`scripts/lanes-lists.mjs` runs this folder in place of both earlier drafts' AC4 and AC5 files, which run by hand only.
