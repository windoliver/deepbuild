# #2054: three planted-twin tests disputed, and their two blind redrafts

#2890 gives the game engine's pack (`packs/godot-1.0.0`, `packs/godot-1.1.0`) a census whose mapped parameter rows are
its recipes' inputs, the range and falloff words among them. Since #1493 the pack check runs `field.effect` at
install on each mapped parameter (`alias_effect`, `crates/deep-canvas/src/document/pack_kinds.rs`). #2054's planted
twins `range_word_dropped` and `falloff_one_drawn` make `omni_range`, `spot_range` and `omni_attenuation` draw nothing,
so with a census each twin's pack is refused at `install_pack` and no light reaches a document. Three of the first
draft's tests look for that light and fail on the work. The same planted pack with `census` removed from `pack.json`
installs, checked directly with the work's `deep-show`.

Under Dogfooding the three went to two fresh runs of the blind job, at #2054's base `5f5791e2d`. Each run got the
issue, the design, the first draft, and the base fact above. Neither saw the work, its diff or this dispute. Nothing in
the first draft was edited.

| Criterion | First draft (disputed) | Redraft | Second redraft |
|---|---|---|---|
| AC1 `#2054.46de3b6b` | `2054/range.test.ts`, its `range_word_dropped` test | `2054-redraft-planted/range.test.ts` | `2054-redraft-planted-2/range.test.ts` |
| AC2 `#2054.e44715ba` | `2054/squares.test.ts`, its `range_word_dropped` test | `2054-redraft-planted/squares.test.ts` | `2054-redraft-planted-2/squares.test.ts` |
| AC3 `#2054.b0129c45` | `2054/falloff.test.ts`, its `falloff_one_drawn` test | `2054-redraft-planted/falloff.test.ts` | `2054-redraft-planted-2/falloff.test.ts` |

## The failing output on the work

```
× AC1 #2054.46de3b6b the planted range_word_dropped accepts the range word, doesn't pass it on, …
  AssertionError: the twin accepts omni_range written as 8: point_r8 expands to one light.point@1: expected undefined to be defined
× AC2 #2054.e44715ba the planted range_word_dropped reads 25.0% and a lit third square, and fails, naming the squares
  AssertionError: the planted range_word_dropped: a failure names sq_4m; the failures were:
    lamp: expands to 0 light.point@1 items (it expanded to nothing); no square can be read
× AC3 #2054.b0129c45 the planted falloff_one_drawn accepts 1, draws the inverse square, presents a light and fails, naming the word
  AssertionError: the twin draws a light for omni_attenuation written as 1: expected 'point_falloff_1: expands to 0 light.p…' to be undefined
```

The first draft's other four tests pass on the work.

## The outcome

Both redrafts fail 3 of 3 at the base (each folder's `BASE-FAILURE.txt`) and pass 3 of 3 on the work (#2890's branch,
`2054-redraft-planted` in 26 s and `2054-redraft-planted-2` in 24 s). Two redrafts that pass decide against the first
draft's three tests, with no ask (design: Dogfooding).

The lanes work by file, and each disputed test shares its file with tests that pass. Running the redrafts in their
place is an edit of `scripts/lanes-lists.mjs`, the proof lanes' own code, which lands only as its own commit the
maintainer approves.
