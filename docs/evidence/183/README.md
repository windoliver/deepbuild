# #183: the navigate job's graphs on macOS arm64 and Linux x86_64

The blind suite's AC6 and AC9 triple tests read a `deep job export` made on Linux x86_64; none was made, so they read INCONCLUSIVE. This folder holds the bytes check that stands in for them: the same three jobs the suite writes (the 12 × 12 m level in the grid and the mesh form, and the faces plate), baked by `packages/jobs/asset-tools/nav/run-navigate.mjs` on both machines, compared by the SHA-256 of the `graph` output.

- macOS arm64: Node v26.14.0, this checkout.
- Linux x86_64: Node 24.22.0 in a `linux/amd64` container (`uname -m`: x86_64), the same `nav` folder mounted read-only, run by `sha.sh`.

| Job | macOS arm64 | Linux x86_64 |
| --- | --- | --- |
| level-grid | `4b12e48fc8d925933bb7dfd9730a3664ccebe94486fff445ee32d8fcb34cbd87` | `4b12e48fc8d925933bb7dfd9730a3664ccebe94486fff445ee32d8fcb34cbd87` |
| level-mesh | `1dad828cceb807c374332dfb5000a5b0509335c7944a389252d7186daea674aa` | `1dad828cceb807c374332dfb5000a5b0509335c7944a389252d7186daea674aa` |
| plate-faces | `4664e85a853bfe8f336582e816c8437dc99a0c1abac823220d8b8b15f42cb981` | `4664e85a853bfe8f336582e816c8437dc99a0c1abac823220d8b8b15f42cb981` |

Every graph is the same bytes on both.
