# #1989 evidence: a MaterialX material baked onto a .glb, and drawn by the canvas

Recorded on this Mac (Mac17,10, M5 Max) at this PR's head, under the owner's delegation. A convert job has no screen of its own. So each picture shows the .glb a real hub stored, drawn by `deep-gpu run` (`view3d`, the canvas's own renderer, on this Mac's GPU), next to what the hub, the Khronos glTF Validator and a read-back of the stored maps answered. `record.test.ts` runs the jobs and the renders; `shoot.mjs` lays out the cards and the video.

![The three kept bakes and the planted baker](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/all.png?raw=true)

[orbit.mp4](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/orbit.mp4?raw=true): the same four, with the camera orbiting each for 4 s at 30 fps. [cards.png](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/cards.png?raw=true): all six cards.

| Picture | Source | What it shows |
|---|---|---|
| [terracotta.png](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/terracotta.png?raw=true) | `standard_surface`: base color (0.8, 0.2, 0.1), metalness 1, roughness 0.3, subsurface 0.5, onto a 48 × 24 uv sphere | done, 0 validator errors. The sRGB base color map reads back as linear (0.799, 0.202, 0.100) and roughness as 0.302. The receipt drops `subsurface` |
| [checker.png](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/checker.png?raw=true) | base color from an sRGB image node (`textures/checker.png` as a side file), roughness 0.55 | done, 0 errors: the image is baked into the base color map, which is drawn on the sphere |
| [glaze.png](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/glaze.png?raw=true) | coat 1, specular IOR 1.7, orange emission 0.1, coat IOR 1.6 | done, 0 errors, with `KHR_materials_ior`, `KHR_materials_clearcoat` and `KHR_materials_emissive_strength`. The receipt drops `coat_IOR` |
| [no-uv0.png](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/no-uv0.png?raw=true) | the terracotta onto a sphere without uv0 | failed, naming the mesh `bare_sphere`, its sha256 and the missing `TEXCOORD_0`. Nothing kept |
| [missing-image.png](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/missing-image.png?raw=true) | the checker material with no side file | failed, naming the material `M_checker` and the image `textures/checker.png`. Nothing kept |
| [planted.png](https://github.com/windoliver/deepbuild/blob/3f3a12c382791b6895500172bbeb4a76b07342ea/docs/evidence/1989/planted.png?raw=true) | the terracotta through a planted baker that writes linear values into the sRGB base color map | `convert.glb` refuses it: red reads 0.604 where the material's 0.800 is, green and blue likewise. Nothing kept; the render is of the planted output, to show the darker red a person would have got |

Every fact on a card is the run's (`record.json`). The tool is `mtlx-bake@1.39.6` on the private runner: MaterialX 1.39.6's `standard_surface_to_gltf_pbr` translation and its texture baker.
