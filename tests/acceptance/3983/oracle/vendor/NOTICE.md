# Upstream files in this folder

Copied unchanged from godotengine/godot at the commit the oracle map for #3983 pins, under the paths they have
upstream. Each keeps the MIT license header it carries upstream. Of the map's two files, only
`test_scene_multiplayer.h` is here; `test_multiplayer_spawner.h` is not vendored (below).

| Folder | Project | Commit | License | Upstream |
|---|---|---|---|---|
| `godot-ed1daf0bf0/` | godotengine/godot | `ed1daf0bf001b61586d9930840f2f1394092c079` | MIT | https://github.com/godotengine/godot/tree/ed1daf0bf001b61586d9930840f2f1394092c079 |

The files, and how the tests use them:

- `modules/multiplayer/tests/test_scene_multiplayer.h`
  (https://github.com/godotengine/godot/blob/ed1daf0bf001b61586d9930840f2f1394092c079/modules/multiplayer/tests/test_scene_multiplayer.h):
  its Send Authentication and Complete Authentication subcases are ported into `../scene-multiplayer.test.ts`.
- `modules/multiplayer/tests/test_multiplayer_spawner.h`, not vendored
  (https://github.com/godotengine/godot/blob/ed1daf0bf001b61586d9930840f2f1394092c079/modules/multiplayer/tests/test_multiplayer_spawner.h,
  SHA-256 `e69894ec8c07c502463a25e6491cde64cf054f7fd807f940476b7d9c0560dee3`): its scene-file lines name a product
  this project only studied, so the public-text lane (`scripts/public-text.mjs`, #1329) refuses it, and an upstream
  file is never edited. Fetch it from that URL and check the hash. Its Spawn and Instantiate custom subcases are
  ported into `../multiplayer-spawner.test.ts`, which doesn't read it.
