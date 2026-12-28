# Twin for #1821's criterion 2 redraft

`../twins.json` names one wrong program for `#1821.ced841a8` ("In a build with scene3d, media's kit still passes its
bell fixture"). The criterion is a guard ("still passes"), so `../bell.test.ts` passes on the base and on a right
change, and fails only on this twin.

| Twin | The wrong program | Where the test fails |
|---|---|---|
| `bell-never-registered` | The media module never registers its bell fixture, in any build: with scene3d in the build or without it. Every other fixture, entry and rule the media module registers stays as the change has it. | At "the manifest lists media's bell fixture (parity/media/bell.<profile>)": the `manifest` reply's media fixtures hold no `parity/media/bell.*`. |

## For the implementer

The blind job writes no `lines.json`, since it never saw the change. The implementer writes
`bell-never-registered/lines.json` against the change, in the shape the other twins' `lines.json` use
(`{"<path>": [{"find": [<lines>], "wrong": [<lines>]}]}`): the `find` lines are the change's registration of the bell
fixture (and its sidecar), wherever the change puts it, and `wrong` is `[]`, so the bell is never registered, whatever
the build holds. If the change gates the registration on scene3d being in the build, the `find` must take out the
whole registration, gate included, not only the gate. Removing only the gate would register the bell in every build,
which is a different wrong program.

At the base this would be these lines of `crates/deep-canvas-media/src/module.rs` (121-122):

```rust
    r.fixture("bell", deep_canvas_scene3d::emitters::bell(), None)
        .sidecar(json!({"codes": []}));
```

The twin must still build. If taking the registration out leaves an unused import or function, and the crate denies
warnings, the `lines.json` also takes that out. It must change nothing else.
