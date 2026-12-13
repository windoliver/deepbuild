# #1987 evidence: every new format converts in on the private runner, and the canvas draws the result

These were recorded on this Mac at this PR's head, under the owner's delegation. The jobs have no screen of their own. So each picture shows the converted .glb that a real hub stored, drawn by `deep-gpu run` (`view3d`, the canvas's own renderer, on this Mac's GPU), next to what the hub, the Khronos validator and the canvas answered.

![All ten](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/all.png?raw=true)

[orbit.mp4](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/orbit.mp4?raw=true): all ten, the camera orbiting each for 4 s at 30 fps.

| Picture | Source | Tool on the private runner | Bounds (m, +Y up) | Materials (linear base color) | Receipt `dropped` |
|---|---|---|---|---|---|
| [dae.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/dae.png?raw=true) | Collada, centimetres, Z up | `dae-convert@1.0.0` | [-0.5, 0, -0.5] .. [0.5, 1, 0.5] | default (0.8, 0.8, 0.8) | nothing |
| [kmz.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/kmz.png?raw=true) | KMZ (the same Collada, zipped) | `dae-convert@1.0.0` | [-0.5, 0, -0.5] .. [0.5, 1, 0.5] | default (0.8, 0.8, 0.8) | nothing |
| [3mf.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/3mf.png?raw=true) | 3MF cube, 20 mm, two base colours | `3mf-convert@1.0.0` | [0, 0, -0.02] .. [0.02, 0.02, 0] | Grey (0.2159, 0.2159, 0.2159); Red (1, 0, 0) | metadata Title |
| [ldr.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/ldr.png?raw=true) | LDraw box, parts library pinned | `ldraw-convert@1.0.0` | [0, 0, -0.004] .. [0.02, 0.008, 0.004] | Colour_16 (0.2542, 0.2874, 0.2664) | nothing |
| [arm.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/arm.png?raw=true) | Collada robot arm with kinematics | `dae-convert@1.0.0` | [-0.1, 0, -0.1] .. [0.1, 0.5, 0.1] | default (0.8, 0.8, 0.8) | kinematics_model arm-kinematics; kinematics_scene arm-kinematics-scene; joint shoulder-joint; joint elbow-joint |
| [3ds.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/3ds.png?raw=true) | 3DS bracket | `3ds-convert@1.0.0` | [0, 0, -0.3] .. [0.5, 0.2, 0] | Paint (0.5776, 0.0212, 0.0212) | nothing |
| [amf.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/amf.png?raw=true) | AMF block | `amf-convert@1.0.0` | [0, 0, -0.02] .. [0.03, 0.01, 0] | Blue (0, 0, 1) | nothing |
| [wrl.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/wrl.png?raw=true) | VRML panel | `wrl-convert@1.0.0` | [-0.2, 0.4, 0] .. [0.2, 0.6, 0.05] | material 0 (0.0331, 0.3185, 0.0331) | WorldInfo |
| [md2.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/md2.png?raw=true) | MD2 box, Z up | `md2-convert@1.0.0` | [0, 0, -0.6] .. [1, 0.4, 0] | skin (1, 1, 1) | nothing |
| [lwo3.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/lwo3.png?raw=true) | LWO3 panel | `lwo-convert@1.1.0` | [0, 0, 0] .. [0.5, 0.25, 0] | Orange (0.8, 0.5, 0.1) | nothing |

Every convert answered `done`, and the validator (2.0.0-dev.3.10) finds 0 errors and 0 warnings in every output. Given the raw source, the canvas refuses each one before the convert with `out_of_range`, since none of them is glTF.

What the pictures show:
- The Collada cube is 100 units at `<unit meter="0.01">` with Z_UP, and it arrives as a 1 m cube standing on +Y. The KMZ, the same file zipped, is identical.
- The 3MF cube's base materials #808080 and #FF0000 arrive linear: grey 0.2159 and red (1, 0, 0).
- The LDraw box (−Y up, 0.4 mm a unit) stands above the floor at 0.02 × 0.008 × 0.008 m.
- The robot arm draws, and its kinematics model, kinematics scene and both joints are listed in the receipt.
- The MD2 box, 1 × 0.6 × 0.4 m with Z up, arrives 0.4 m tall. It is written clockwise, as MD2 stores front faces, and it draws solid.

[failures.png](https://github.com/windoliver/deepbuild/blob/2e73cf9e86749a3174ce322f36bcd35f3bdfa2fa/docs/evidence/1987/failures.png?raw=true): missing inputs fail, naming them, and keep nothing:
- `parts.ldr`: failed, no mesh kept. The reason names the part 90002.dat.
- `brick-missing.kmz`: failed, no mesh kept. The reason names the image ../images/brick.png.

## Run it again

The tools live in the private runner, outside the repo (`$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`). First build the workspaces, `deep-hook` and `deep-gpu`:

```
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/1987 --testTimeout=3600000
node docs/evidence/1987/shoot.mjs
```

The recording writes its frames to the temp folder's `deep-1987-evidence`. `shoot.mjs` composes the cards with headless Chrome, through the repo's playwright, and the video with ffmpeg. `record.json` holds each run's facts.
