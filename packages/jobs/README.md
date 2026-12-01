# Jobs

## What it is for

First-party job plug-ins (#1922): each registers job kinds through `deep.registerJob` and their tools through `deep.registerJobTool`, and is installed with `deep install packages/jobs/<name>`. `bakes` holds the analysis bake's kinds, whose tools run on its model host (#1819); `speech` holds the speech kind, whose engines Kokoro, the macOS voices and Azure Speech are its registered tools, and narration.transcript, whose pinned whisper.cpp hears each line back, all on its own model host on 127.0.0.1:8720 (#509); `typeset` holds the typeset job, a formula's LaTeX or Typst in and an SVG with one id per term out, whose tool `typst-mitex` runs here as WebAssembly (#220); `import` holds the asset job `import {from: lottie}`, a Lottie file in and a checked document, its generated look and a report out, whose tool `lottie-import` runs here as WebAssembly (#162), `import {from: urdf}`, a robot description in and a document of its links, bodies and joints with a report out, on the tool `urdf-import` (#3035), and `import {from: table}`, a published table (a zip's member, comma-, tab- or pipe-delimited text, JSON lines or a workbook's sheet) in and its cut table and receipt out, on the tool `table-import`, plain Node (#3570); `score` holds score.render, one stem of a score in and a 48 kHz FLAC with its meta out, whose tool `score-render` the hub runs with Node, and its output check score.pitch (#154); `foley` (`deepbuild/foley-render`) holds foley.render, one foley@1 preset in and its twelve variants (3 levels × 4 round robins, 48 kHz WAV) with their meta out, whose tool `foley-render` the hub runs with Node, and its output check foley.render.variants (#155); `asset-tools` (`deepbuild/asset-tools`) holds table.derive, tables by hash in and a table derived by a closed list of steps out with its lineage, receipt and record, whose tool `table-derive` the hub runs with Node, and its output check data.derived, a recount from the input files' bytes by code in `asset-tools/check` that shares nothing with `asset-tools/tool` (#3569); `face-track` (`deepbuild/face-track`) holds face.track, a clip in and a table of each frame's mouth opening and whether a face was found out, with its output check face.track_record, and ships no tool: the model a brief or a definition names joins the kind as a job tool, and `lipsync.video` (`packages/checks/lipsync`) reads the record it makes (#511).

## Where new code goes

- `<name>/index.ts`: the kinds, their output checks and their tools; `<name>/deepbuild.json`: the manifest, whose `digest` is the folder's `packageDigest` and changes with every byte of the folder.
- A tool that runs on this machine lives in its own folder inside the plug-in (`typeset/tool`), whose files are the tool's build; `typeset/tool/typeset.wasm` is built from `crates/deep-typeset` by `node scripts/typeset-wasm.mjs`, and `typeset/fixtures` holds the bytes its qualification expects; `import/tool/lottie.wasm` is built from `crates/deep-lottie` by `node scripts/lottie-wasm.mjs` and `import/urdf/urdf.wasm` from `crates/deep-urdf` by `node scripts/urdf-wasm.mjs`; `score/tool/synth.wasm` and `foley/tool/synth.wasm` are built from `crates/deep-synth-job` by `node scripts/synth-wasm.mjs`.

## What it may import

Nothing: each folder is copied alone at install and runs in the platform sandbox, so it imports no other package and no other folder here; a tool reads only its own folder.

## Deviations

- `typeset/tool/typeset.wasm`, `import/tool/lottie.wasm`, `import/urdf/urdf.wasm`, `score/tool/synth.wasm` and `foley/tool/synth.wasm` are built files in the tree, since the plug-in's digest and the tool's build cover every file the tool runs.
- No `package.json`: these are DeepBuild packages, not npm workspaces.
