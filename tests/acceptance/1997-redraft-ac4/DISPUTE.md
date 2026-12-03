# Dispute: two of the first draft's AC4 tests fail on a defect in the test, not in the work

This redraft exists because of this dispute. The first draft is `tests/acceptance/1997/ac4-shadow.test.mjs`. This file
is the work's, not the blind job's: the job wrote the other files of this folder and never saw this one.

## The check refusal: the clean twin does not check clean

`#1997.027a3102`: "A shadow-casting light with a zero-length direction at one t is refused at check, naming the light
and the time." The first draft's test asserts, before it judges the refusal, that the same document with no zero-length
direction checks clean:

```
AssertionError [ERR_ASSERTION]: the same document with no zero-length direction checks clean:
[{"code":"out_of_range","severity":"error","ids":[],"path":"description","actual":null,"what":"required, and absent"},
 {"code":"out_of_range","severity":"error","ids":[],"path":"id","actual":null,"what":"required, and absent"},
 {"code":"out_of_range","severity":"error","ids":[],"path":"layers","actual":null,"what":"required, and absent"},
 {"code":"ref_unresolved","severity":"error","ids":["block"],"path":"items/block/layer",...},
 {"code":"ref_unresolved","severity":"error","ids":["cam"],"path":"items/cam/layer",...},
 {"code":"ref_unresolved","severity":"error","ids":["lamp"],"path":"items/lamp/layer",...}]
```

Every issue is the probe document's own: it has no `id`, `description` or `layers`, and its items name no layer. None is
about the light's direction. On the work, the flattened document's check raises, beside those same six:

```
{"code":"out_of_range","severity":"error","ids":["lamp"],"path":"items/lamp/at","what":"lamp casts a shadow, but its direction has zero length at 1s"}
```

which names the light and the time as the criterion asks; the test never reaches its judge.

## The planted unguarded normalize: it never meets a zero vector

`#1997.027a3102`: "A planted unguarded normalize fails, naming the light." The first draft's planted fit divides by the
length of `cross([0, 1, 0], −toward)`, with the toward each axis sun evaluates to. Those come from `at.rot` through
cos and sin, so no component is exactly zero where the helper is parallel:

```
sun_down    toward [0.0, 1.0, 6.123233995736766e-17]
sun_plus_y  toward [0.0, -1.0, 6.123233995736766e-17]
```

`cross([0, 1, 0], [0, −1, −6.1e-17])` is `[−6.1e-17, 0, 0]`, whose length is not zero, so the planted fit is finite for
every sun (`planted_finite: true` for all six) and the judge has nothing to fail. The twin fails at the base and on the
work alike, for a reason the criterion does not name:

```
AssertionError [ERR_ASSERTION]: the judge must fail the planted fit, naming the sun:
```

The axis fits themselves pass on the work (`light_clip` is finite for all six suns, and for a zero toward).
