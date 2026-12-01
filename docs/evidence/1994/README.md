# Evidence for #1994: the renderer's frames, before and after

Drawn on the Mac's Metal device on 2026-11-30 by `deep-gpu run`, one `view3d` call a picture, at a one-minute load of
41 to 55. These are the renderer's own `final` targets, the 8-bit PNG a frame writes. They are not the app's window:
the app draws a `mesh.asset@1` through the same import and the same renderer, and no build of the app was made for
these.

- **Before:** main at `6dd1099cf`, the merge base.
- **After:** the change, as its suite ran on it.

The look is the suite's (`tests/acceptance/1994/helpers.mjs`, `LOOK`): tone map `none`, no finish, one tap. The
camera is orthographic, on the quads' axis.

| File | What it is |
|---|---|
| `list-strip-fan-before.png`, `list-strip-fan-after.png` | One file of three unlit quads, 512 × 256: a triangle list (red), a triangle strip (green) and a triangle fan (blue), none with indices. Main draws the list alone and lists nothing; the change draws all three |
| `checker-nearest-before.png`, `checker-nearest-after.png` | Criterion 5's file, 256 × 256: a 4 by 4 two-color checker whose sampler's magFilter is 9728, on an unlit quad that fills the frame. Main's frame holds 246 distinct colors; the change's holds 2, each cell 64 by 64 px |

| File | SHA-256 |
|---|---|
| `list-strip-fan-before.png` | `ddfae7d5228f535dce732ce5dafe55c9f323fc5fa85f86e55436900299c55014` |
| `list-strip-fan-after.png` | `3f4f4be1235fc56672fb6c73efa59cabb4faff9abdc0e50e035f378d7f21de23` |
| `checker-nearest-before.png` | `5e0884cbf3814ce9756e01464f912df1fd31a2c4f25ffe3694a8dc91541a40dc` |
| `checker-nearest-after.png` | `cfd353ea89cad97ed053bce52b9e2629f4a7f07e0df8e85c074c3dff0a5c1f9d` |
