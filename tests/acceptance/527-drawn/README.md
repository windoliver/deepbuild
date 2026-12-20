# The walker drawn where it walks (#527, the work's regression test)

The work wrote this folder, not a blind job. #527's root motion moves an item along a curve, and the blind suites read
where its bones and its `at` go (`items/walker#hips/world`, `at/pos`), never where its mesh is drawn. The pictures for
the issue's taste criterion showed the walker's mesh standing at the curve's start while its bones walked to the end:
the drawn solid took the item's written transform, not the one root motion moved.

`drawn-along.test.ts` walks the placements suite's walker (`../527/placements/walker.ts`) three cycles along the
suite's 6 m curve and reads, at the last frame, `view3d`'s `world` reply for `walker#body`: the drawn vertices, model
times mesh. Their centre must sit within 0.15 m of the hips. On the work before the fix it read 4.346 m:

```
AssertionError: walker#body's drawn vertices centre on the hips: expected 4.346190219997021 to be less than 0.15
```

It runs alone (`lane.json`): it builds `deep-gpu` and draws on Metal.
