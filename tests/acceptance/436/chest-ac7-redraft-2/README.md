# Acceptance tests for #436, AC7: decisions and the private runner (redraft 2)

Written blind from issue #436, the design sections it links and base commit `874ba19346` (main with #141's import lane),
by a job that saw no implementation, no other branch and no earlier draft of this part. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## The criterion

`#436.ca9d9474` (AC7): "No paid or signed-in import check runs, and no FBX is written, until you decide it, and each
waits as a question in the asset's definition of done; an import check in a local oracle lane runs only through a private
runner kept outside the public repo, and is BLOCKED with an unblock ask when its tool or the runner is missing"

The ID is `#436.` and the first eight hex digits of the SHA-256 of that text, trimmed, white space collapsed. The
criterion names no planted program, so there is no `twins.json`.

## The tests (`ac7-decisions.test.ts`)

| Clause | What the test sees | A wrong program it fails |
|---|---|---|
| no FBX is written until you decide it | the export of one crate with an output `format: "fbx"` leaves no `handoff.fbx`, while the four `.glb` outputs are written | the base, which writes the `.glb` bytes under the `.fbx` name |
| each waits as a question | `asks` of kind `definition` are exactly one for each of `handoff` (names FBX), `unity` and `unreal` (each names its importer), and none for `godot` and `blender` | an export that asks nothing, asks twice, or asks about a free import |
| in the asset's definition of done | the claim's `asset.import` requirements for those three are `BLOCKED`, each on one such question | a check that passes, or that blocks with no question |
| no paid or signed-in import check runs | a private runner that holds both signed-in importers gets no `POST` in the export or the verdict | an export or verdict that starts them because the tool is there |
| runs only through a private runner | with `blender-import@5.3.0` held, the lane's `blender` fixture sends the runner one `POST /blender-import` | a lane that starts the tool itself, or imports with another profile's tool |
| BLOCKED when the runner is missing | no folder at `DEEP_PRIVATE_RUNNER`: `BLOCKED`, one ask naming the private runner | the base, which asks for the other importer's link |
| BLOCKED when its tool is missing | a runner that holds nothing: `BLOCKED` for `blender` and for `unity`, one ask naming the tool, and no `POST` | a lane that imports elsewhere, or blocks with no ask |

Each title starts with the criterion's ID. The document is the smallest that exports a mesh: a camera,
a material and one box, with `requires.modules.scene3d`.

## Surfaces

Given by the job's brief: the `profile.engine@1` profile names and their `check` tools; `format: "fbx"` on an output; the
export reply's `asks: [{kind: "definition", output, question}]`; the check input `{kind: "asset.import", profile, format?}`
and its row's `blocked: [{code, question}]`; a lane fixture's `profile`; `asks` on the lane's first answer;
`DEEP_PRIVATE_RUNNER`; the runner's `serve.mjs`, its `listening` line, `GET /report` and `POST /<tool>`. From the base:
`deep-show run` (`deep show`, `export`, `verdict`, claims), and the lane's request and answer lines (#141).

### Surfaces invented here

1. The output names `godot`, `blender`, `unity`, `unreal` and `handoff`; `handoff` is the `blender` profile's FBX, so its
   question can only be about the FBX, since that profile's import check is free.
2. A question names what it is about: "FBX", "Unity" or "Unreal", in any case.
3. An unblock ask names what is missing anywhere in its text: "private runner" (any case; a space, `-` or `_` between), or
   the tool's name without its version.
4. The stand-in runner, `fixtures/private-runner/serve.mjs`, holds the tools in `capabilities.json` beside it, appends each
   `POST` path to `posts.log`, and answers a held tool's `POST` with status 500 and an `error`, so no test reads an
   import's result from it.
5. The lane's fixture is #141's `parity/io/import-settings.json`, copied, with an empty settings sidecar (`{}`): an option
   left out keeps the importer's own default. The other importer's link is absent from the test's HOME throughout, so a
   `blender` or `unity` fixture must not need it.

Not tested: what runs after a decision, since the brief names no surface for making one; whether a signed-in import
may run in the lane on a runner that holds it, which the issue's Scope and the design's Decided row word differently; and
where the runner's folder lies.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/chest-ac7-redraft-2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/chest-ac7-redraft-2/tsconfig.json
```

Both tests build `deep-show` under `scripts/lease`. They need no importer, no private runner of yours and no
network. The base run got no test grant in 30 minutes, so neither test has run yet; `BASE-FAILURE.txt` says so, with where
each should fail as read in the base's code. The table's wrong programs are likewise read, not run.
