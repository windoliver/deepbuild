# Dispute: #900 criterion 8, the first draft's taste document

**What fails.** `tests/acceptance/900/ac08-taste.test.ts` draws its pictures from a page that puts the ranked results
list at page x 820 and the card at page y 480 to 564. The app draws a text control's field over the panel's right half
(Control: text, #542), so the results list and the matches at x 620 and past sit under the find box. The camera goto
that criterion 4 asks for centres the picked row, Changsha at (620, 60), which takes the card out of view in the card
picture. The call on those pictures, on the owner's delegation, is looks wrong (`tests/acceptance/900/TASTE.json`):
each behaviour is there, and the pictures don't show it.

**How the redrafts were made.** Two jobs, each given only the issue's title and body, the design and a checkout of the
base `f96670c4b`, never the work, the diff, the first draft or this dispute, wrote a criterion 8 test from the
criterion alone: this folder and `tests/acceptance/900-redraft-ac8-2/`. Each laid out its own piece and failed at the
base on the missing `match` transform (`BASE-FAILURE.txt` in each).

**What they found on the work.** Both pass: the replies hold (the commits, the pick, and here the camera within 0.5 px
of the picked row), and the call on each one's pictures, on the owner's delegation, is looks right (`TASTE.json` in
each folder, the pictures under `docs/evidence/900-redraft-ac8/` and `docs/evidence/900-redraft-ac8-2/`). Two redrafts
that pass decide against the first draft's test with no ask (design: Dogfooding).

**What runs.** `scripts/lanes-lists.mjs` maps the first draft's file to this folder and keeps it by hand. No test was
edited.
