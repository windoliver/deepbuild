# Dispute: the first draft's AC3 test needs the check to pass a document it refuses

This file belongs to the work, not the blind jobs. The redraft jobs wrote the other files of their folders and never saw this one.

## The disputed test

The disputed test is `tests/acceptance/1870/panel-placeholder.test.ts`, "AC3 deep-show screen's reply names out_of_range for the big-box document's writer layer" (`#1870.9ed74ada`). Before it reads the window, it has the agent present the issue's document through `deep_show` and expects:

```
the lightless document passes its check and is presented: … toBe('presented')
```

## Why no program can pass it

The issue's document is a one-box doc whose `mark.box@1` has `size: "big"`. The form check from #1973 refuses that document at `document.validate`, before any draw. On the base and on the work, `deep_show` answers:

```
"outcome":"refused","issues":[{"check":"document.validate","code":"out_of_range","path":"items/box/params/size","actual":"big", …}]
```

To present that document, a program would have to stop the check from refusing a string size, which breaks #1973's own criteria. The first draft's README says the same thing: "While the check refuses the issue's document, no implementation can pass this test without a criterion change." The issue was written before that check refused the document. Criterion 3 asks about the canvas panel's placeholder and the window's reply, not about the agent's check.

The rest of the first draft stands. Its AC1 and AC6 tests judge `render_back`, which still draws the refused revision.

## The redrafts

Two blind jobs redrafted criterion 3 from the issue, the design and the base, never the work, the diff or this dispute:
- `tests/acceptance/1870-redraft-ac3a/`
- `tests/acceptance/1870-redraft-ac3b/`

Both store the document at revision 0, which the window opens without the agent's check, and both read the window through `deep-show screen`.

Both fail on the base for the criterion's reason. The panel is left blank (the window's ground colour), and the reply names no `out_of_range` for the layer (`{"ok":true,…,"items":[]}`). Both pass on the work: the panel draws the placeholder stripes, and the reply's `placeholders` row names `out_of_range` at `items/box/params/size` for the document's layer.

Two passing redrafts decide against the first draft's test (design: Dogfooding). So `scripts/lanes-lists.mjs` replaces `tests/acceptance/1870/panel-placeholder.test.ts` with `tests/acceptance/1870-redraft-ac3a/`, and the first draft's file runs by hand.
