# Acceptance tests for #230: headless export without a GPU — a software adapter and a CPU encoder for Linux sandboxes and containers

Written first, blind, from issue #230 (as saved on November 30, 2026: its opening paragraph, its Scope, its Fields, its
nine acceptance criteria, its Proof line and its dependencies; its one comment is older than the body, so the body is
the issue), its oracle map, the four design sections it links and those they lean on, and the base commit `d63e9cdf0`
(`d63e9cdf01dc5716af68fbeda51c899cec2d5427`), by a job that never saw an implementation; none exists at the base, and
no other worktree, branch, stash, PR or transcript was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). The upstream tests the oracle
map links, for criterion 8, are held to our output in `tests/acceptance/230-oracle/`.

## What was read

- The issue as saved, and for their words the epic #310, the dependencies #140, #502, #157 and #518, #136 (the oracle
  lanes' rule) and #501. Each test's name starts `AC<n> #230.<id>`, the first 8 hex digits of the SHA-256 of the
  checkbox's text after `- [ ] `, trimmed, white space collapsed, as `scripts/proof-change.mjs`'s `criterionId`
  computes it.
- `docs/technical-design.md` at the base: How it installs with Platforms (headless rendering, CPU architecture,
  codecs, the GPU backend, the surface handoff, the conformance suites and `module_missing`), Films and figures on the
  canvas (Six fixture films first; Export), Socket roles (what only the app and the CLI hold), what an unblock ask
  holds, The reference Macs, Wrong programs, Dogfooding. `docs/canvas-primitives.md`: Export, Export: encode job, Seam
  and backend. `docs/parallel-proof.md` and `scripts/lanes-lists.mjs`: a suite's own lane file. `GLOSSARY.md`
  (Reading, Unblock ask, Receipt).
- At the base, for call shapes only: `crates/deep-show/src/export.rs` (`parse`, `Job`, `no_software_adapter`),
  `export/run.rs` (the receipt, the one unblock ask), `export/tools.rs` (the first-party tools, `no_encode_tool`,
  `codec_undecodable`), `export/fidelity.rs` and `export/work.rs` (the receipt's `fidelity`, the reply's `work`),
  `determinism.rs` (the cross-machine record), `media.rs` (`media_decode`), `main.rs` (the calls, the build sets,
  `test-leave-out-scene3d`), `crates/deep-canvas-export/src/module.rs` (what the export module depends on),
  `crates/deep-gpu-layer/src/seam.rs` (`seam_suite`), `packages/hub/src/canvas-doctor.ts` and `canvas.ts` (`deep
  doctor`'s canvas items, `deep export --still`), `packages/hub/src/paths.ts` (a hub's files),
  `scripts/lane-x86.mjs` with its pin, `scripts/benchmark.mjs` (budget tasks and their `targets`).
- Suites as patterns and, by import, for their helpers: `501` (scenarios, the evidence store, BLAKE3, the PNG reader,
  the reference-Mac gate, `blocked()` and `inconclusive()`), `502` (the fixture film and its words records), `157`
  (the MP4 box reader, the film with four black frames), `1983` (the one container lane at the base), `140/gpu` and
  `140/view` (the GPU seam's calls, the headless snapshot, `deep doctor`), `485`, `238` and `1919` (builds with a
  module left out, the seal's refusal), `1897` (the cross-machine record), `172-redraft-ac2` (a control that needs
  capture), `231` and `518` (lane and twins files, budgets, the taste test).

## What the base already does, which these tests don't credit

Nothing of the canvas builds or runs on Linux at the base, and it has no container recipe, no bundled adapter, no
OpenH264 or AAC tool and no Linux decode worker. So every test that runs in a container fails at the base at one
assertion, which names what is missing: `scripts/headless-image.mjs`.

On a Mac the base already delivers the 12 s fixture film as H.264 with AAC (its receipt names `videotoolbox@1.0.0`,
`handoff: copy` and `adapter.software: false`), refuses `adapter: "software"` with `software_adapter_unavailable`,
blocks a codec no tool registers with `no_encode_tool`, decodes a delivery through `media_decode`, records a
cross-machine `determinism` record, seals the export module in a `test-leave-out-scene3d` build, draws a still through
`deep export`, and answers `deep-gpu run`'s `adapter`, `gated`, `seam_suite` and `snapshot`. None of that is credited:
every test here reads its values from a container of the image, and the Mac's own build runs only as the other side of
a comparison, after the container's side has been read.

## Run them

Put Node 24.22 and the pinned Rust toolchain first on PATH. Build the images once through the entry point (below),
then run one file at a time; a file asks the entry point for each image it uses, which builds nothing on an unchanged
tree, and no file asks twice for the same image.

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
for p in linux/arm64 linux/amd64; do                       # the platform this machine emulates takes hours
  node scripts/throttle.mjs build --wait 30 -- node scripts/headless-image.mjs --platform $p
  node scripts/throttle.mjs build --wait 30 -- node scripts/headless-image.mjs --platform $p --without adapter
  node scripts/throttle.mjs build --wait 30 -- node scripts/headless-image.mjs --platform $p --without aac-tool
  node scripts/throttle.mjs build --wait 30 -- node scripts/headless-image.mjs --platform $p --features full,test-leave-out-scene3d
  node scripts/throttle.mjs build --wait 30 -- node scripts/headless-image.mjs --platform $p --features full,test-leave-out-scene3d,test-export-needs-scene3d
done
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism image.test.ts     # AC6
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism openh264.test.ts  # AC3
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism export.test.ts    # AC1, AC8, AC9
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism adapter.test.ts   # AC4
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism scene3d.test.ts   # AC5
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism films.test.ts     # AC2
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism seams.test.ts     # AC8
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism budgets.test.ts   # AC7 (a clock)
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230 --no-file-parallelism taste.test.ts     # AC9
node node_modules/typescript/bin/tsc -p tests/acceptance/230/tsconfig.json                                  # type-check (exits 0)
```

Two variables are this suite's own, read by nothing else:

- **`DEEP_230_FETCH_OPENH264=yes`** *(chosen)*: your answer to OpenH264's ask. With it the suite fetches the download
  the product's ask names, once, into `target/acceptance-230-downloads/<sha256>`; without it, and without that file,
  every leg that needs H.264 reads BLOCKED, naming the download and its size.
- **`DEEP_230_SHOWN=<folder>`** *(chosen)*: the check run. With it the suite keeps what the issue's Proof line names in
  that folder (`docs/evidence/230` for the PR): each receipt, each BLOCKED reply, the doctor's output, the readings,
  and the taste call's pictures and recording (The taste call). Without it nothing is kept.

Every test has six hours, since a first image build may run inside it; a run with `--testTimeout=600000` keeps
them, since each test's own limit overrides it. Work folders are under `target/acceptance-230/` in the
checkout, which the container runtime can mount, and are removed after each file. No process is stopped by name or
port: a container the suite started is removed by the name it gave it, `deep230-<pid>-<n>`, and only when its run
timed out. The suite pulls no image and reaches the network for one thing, OpenH264's download, and only with your
answer. Each judge is shown failing a planted set, and passing its clean twin, when `helpers.ts` loads (`judges.ts`
`proveJudges`), before the recipe is asked for. Delete `tests/acceptance/230/node_modules` after a `--root` run.

**Times** (expected, not measured: the base has nothing to run). A first build of the shipped image is about an hour
on the platform the runtime runs natively and many hours on the one it emulates; each `--features` image is one more
build of `deep-show`; each `--without` image is a layer. After that, on the native platform: `image` 1 min, `openh264`
3 min, `export` 6 min, `adapter` 3 min, `scene3d` 12 min, `films` 3 min a film, `seams` 8 min, `budgets` 4 min, `taste`
under a second. The legs that run on the emulated platform take about ten times as long each.

**What a whole run makes**, on the platform the runtime runs natively, with the two fixture films the base has:

- image builds: none, when the five images above are built; else five through the entry point, three of them a cargo
  build of `deep-show` for Linux. On the emulated platform the suite asks for four (not `--without adapter`).
- native builds on a reference Mac: two, `cargo build --locked --bin deep-show --no-default-features --features full`
  and `cargo build --locked --bin deep-gpu`, each when a test first needs the Mac's side.
- exports in containers: 10 delivered (the 12 s film as H.264 with AAC three times, one of them at 1080p30; the 12 s
  film as a PNG sequence; the 2D fixture film whole, twice; each fixture film's first 2 s, twice), one failed by
  film.blank, and 9 stopped before a frame is drawn (four times OpenH264's BLOCKED, the missing AAC tool, the missing
  adapter, one H.264 request beside the PNG sequence, two glTF refusals); and one cross-machine record a film. The
  oracle folder adds two 2 s exports.
- on the reference Mac: the 12 s film as H.264 with AAC once, and each fixture film's first 2 s and its record once.

`lane.json` says the suite runs alone, with `budgets.test.ts` timed and the seven container files slow, so
`scripts/lanes-lists.mjs` needs no line.

Nothing missing passes (invariant 2): a reply without a field a test reads fails naming the field; a run that exits
non-zero or writes other than one line fails every test that drove it; BLOCKED and INCONCLUSIVE legs fail with a line
starting `BLOCKED:` or `INCONCLUSIVE:`.

## Criteria to tests

Every test of a container runs once for `linux/amd64` and once for `linux/arm64` (Two platforms, below); the counts
are for one platform.

| AC | ID | File | Tests, and what each asserts |
|---|---|---|---|
| 1 | `#230.cada17cc` | export.test.ts | 5: the container has no `/dev/dri` and no GPU driver, and the delivery is an MP4 of 288 `avc1` samples with an `mp4a` track, 288 frame hashes; the receipt reads `adapter.software: true`, `encoder.hardware: false`, `handoff: copy`, `encoder.name: openh264`; `fidelity` reads 288 frames and 576,000 samples at the floor, `nonfinite: []`, and the film with four black frames FAILs film.blank in the same container, naming frames 24 to 27, leaving nothing; `deep doctor`'s `canvas.export` names the receipt's adapter, `software` and the encode tool; in the image without an AAC tool the export is `blocked` `no_encode_tool` for `aac` with one unblock ask, whose `about` is the tool `deep doctor` names, nothing left |
| 2 | `#230.8a47990d` | films.test.ts | 3: each fixture film's first 2 s exported as a PNG sequence in two containers: equal `frame_hashes`, 2 s of frames, the first and last a picture whose bytes hash to their hash, the films' hashes differing; each film's cross-machine record at every frame of the 2 s holds evaluated data equal, byte for byte as canonical JSON, to the reference Mac's; the container's frames compared with the Mac's, recorded as a reading; each then BLOCKED until six films are there |
| 3 | `#230.7b97295f` | openh264.test.ts | 2: in a fresh home the H.264 export is `blocked` `openh264_not_fetched`, 0 frames drawn and hashed, one unblock ask about `openh264` naming the download's URL, bytes, SHA-256 and place, and the file fetched has that size and hash; in the same state a `png_seq` export of the film delivers 288 PNGs by `png-sequence@1.0.0`, `handoff: copy`, `software: true`, sampled frames hashing to their frame hashes, every hash a 32-byte digest read back from the GPU pass |
| 4 | `#230.c8a1d807` | adapter.test.ts | 1: the image without the adapter answers `blocked` `software_adapter_unavailable`, 0 frames drawn, naming lavapipe, and leaves nothing; the same request in the shipped image, with the system's Vulkan loader pointed at a driver file that isn't there, delivers `film.mp4` with `software: true` |
| 5 | `#230.d83951c8` | scene3d.test.ts | 4: the build without scene3d seals `export` and no `scene3d` (the full build both); it exports `strokes-and-paper` whole with the full build's frame hashes; it refuses a glTF export with `module_missing` naming scene3d, where the full build's refusal of the same 2D film is another; the build with `test-export-needs-scene3d` is `seal_refused` naming `scene3d` and `export` |
| 6 | `#230.920589e5` | image.test.ts | 4: no hub secret among the image's files or in its environment; no GPL encoder by name, and no FFmpeg configured with a GPL or non-free option; no file that names a GPL encoder's download or installs one; the image is the one the entry point names again without building, and `deep export` draws the release's fixture still in it with no hub |
| 7 | `#230.3434e1a6` | budgets.test.ts | 2: `benchmarks/budgets.json` has the task with the budget; one export of the 12 s film at 1920 × 1080 and 30 fps, in a container held to 4 CPUs and 8 GB, delivers 360 frames with `timing.wall` under the budget |
| 8 | `#230.a0caa65b` | seams.test.ts | 5: the GPU seam's adapter is a CPU one through Vulkan, and each gated feature's fixtures PASS granted and withheld; the exact-class fixtures give the same bits twice and, against the reference Mac's record, `cross_family` PASS; the device lost with a job held draws nothing stale and settles on a clean start's hash; the three headless snapshots draw, their pictures not blank, the same in a second container; the figure whose control reads the camera is refused `module_missing` naming capture |
| 8 | `#230.a0caa65b` | export.test.ts | 1: the delivery's `fidelity` holds its frames and samples, and `media_decode` in the container reads the same file to 576,000 sample frames at 48 kHz and to frames that hold a picture, each in a decode worker |
| 9 | `#230.b4425f65` | export.test.ts | 1: frames 0, 12 and 24 of the container's delivery and of the reference Mac's are taken from the exported files, each a picture, and kept with the delivery as the recording |
| 9 | `#230.b4425f65` | taste.test.ts | 1: the recorded call on exactly those files |

55 tests in 9 files.

## Two platforms, and what counts on which

The issue's criteria say a Linux x86_64 container; its Scope bundles the adapter for x86_64 and aarch64 and names
both targets. The design's CPU-architecture line says what an emulated container counts for: the other architecture
for CPU checks, recorded as emulated, and never for GPU output, timing or a budget. So:

- Every container test runs for **`linux/amd64`**, the criterion's platform, and for **`linux/arm64`**, the Scope's
  second target, each a test of its own, named by its platform.
- A platform is **emulated** when its architecture isn't the container runtime's (`docker info`'s `Architecture`).
- A **CPU leg** runs on either, emulated or not: a BLOCKED answered before a frame is drawn, the seal, a refusal, the
  evaluated data, the image's contents. An emulated run of one is printed as emulated.
- A **GPU leg** reads frames, frame hashes, a delivery or a receipt of them. Emulated, it isn't run and reads
  INCONCLUSIVE, naming what decides it: a host of that architecture.
- **The Mac's side** (evaluated data, frames, the other GPU family's record) is a run of this suite on a reference Mac
  (Mac15,7, Mac15,12 or Mac17,10, by `tests/acceptance/501/helpers.ts`); anywhere else that leg reads INCONCLUSIVE.

| Test | Leg |
|---|---|
| AC1: delivered; receipt; guards; doctor. AC8: decode worker. AC9: pictures | GPU |
| AC1: no AAC tool | CPU |
| AC2: twice equal; the reading (the Mac's side too) | GPU |
| AC2: evaluated data (the Mac's side too) | CPU |
| AC3: BLOCKED with the ask | CPU |
| AC3: `png_seq` delivers | GPU |
| AC4 | GPU: its control is a delivery |
| AC5: seals; glTF refused; planted seal | CPU |
| AC5: frame hashes | GPU |
| AC6, all four | CPU |
| AC7: the export | timed: on the runtime's own architecture, never emulated |
| AC8: gated; exact class (the Mac's side too); device loss; snapshots | GPU |
| AC8: capture | CPU |

## The surface under test

One entry point for the image; then `deep-show run` (one scenario line on stdin, one answer line `{"ok": true,
"replies": [...]}`), `deep-gpu run` and `deep` inside containers of it, as the base's suites drive them on a Mac. No
new call, subcommand or scenario key. Names the issue or the design give are used as given; **every name marked
*(chosen)* is this job's**, taken from the design's words and shaped like its neighbours at the base; the implementer
builds exactly these, or a dispute goes to a blind redraft. Times in calls are flicks; hashes are lower-case hex.

### The container recipe: `node scripts/headless-image.mjs` *(chosen)*

`node scripts/headless-image.mjs --platform <linux/amd64 | linux/arm64> [--features <set>] [--without <adapter |
aac-tool>]`, run from the checkout, shaped like the base's one container lane (`scripts/lane-x86.mjs`). Where the
recipe's files live and what they start from is the implementer's. It:

1. builds the headless Linux image for that platform from the checkout's tree, or finds it built: it is keyed by
   what the image is built from, the platform, the feature set and what is left out, so asked again on an unchanged
   tree it builds nothing and names the same image. What a run of this suite writes (`target/`,
   `docs/evidence/230/`, `TASTE.json`) is no part of the key;
2. never pulls an image: when one the recipe starts from isn't in the runtime, it prints `BLOCKED` with one ask that
   holds the pull command, `docker pull --platform <platform> <image>@<digest>`;
3. prints one JSON line last on stdout (its exit status isn't read):

   ```json
   {"state": "PASS", "platform": "linux/arm64", "image": "deepbuild-headless:5f0c1e2a", "key": "5f0c1e2a…", "built": false,
    "emulated": false, "features": "full", "without": null}
   {"state": "BLOCKED", "platform": "linux/arm64", "ask": "the image the recipe starts from isn't here, and a check never pulls one: run docker pull --platform linux/arm64 …"}
   ```

   `image` is what `docker run --pull never --platform <platform>` takes; `built` says whether this call built
   anything; `emulated` is true when the platform's architecture isn't the runtime's; `features` is the feature set
   (`full` when none is given) and `without` what was left out, or null. Any other `state` fails the test with the
   line and the script's stderr.

The variants:

| Asked | The image |
|---|---|
| nothing more | **the shipped image**: what the recipe ships |
| `--features <set>` | the shipped image with its `deep-show` built `--no-default-features --features <set>` |
| `--without adapter` | the shipped image with the bundled adapter's files removed and nothing else changed |
| `--without aac-tool` | the shipped image in which no AAC tool qualifies: the tool's program removed, the decode worker left as it is |

### What the image holds, and how the suite runs it

- On its PATH: **`deep`**, **`deep-show`** and **`deep-gpu`** *(chosen: found by name, wherever the recipe puts them)*,
  with whatever `deep doctor`'s canvas items and `deep export` run. It sets no entrypoint: a container's command line
  is the program to run.
- The bundled adapter, the AAC tool and the decode worker; no OpenH264; no GPU driver; no hub secret; no GPL encoder.
- **`sh`, `ls`, `env`, `find` and GNU `grep`** *(chosen)*: the suite lists the image with them, once for each image a
  file uses (helpers.ts `FACTS_SCRIPT`). An image without them fails every test, saying so.
- The suite runs every command as `docker run --rm -i --pull never --platform <platform> --network none --name
  deep230-<pid>-<n> -v <work folder>:/work -w /work -e HOME=/work/home <image> <command>`: no device, no GPU request,
  not privileged, no network. The work folder holds `evidence/`, `out/` and `home/`, so a scenario's `evidence` is
  `/work/evidence` and an export's `out` is under `/work/out`. The image's user must be able to write `/work`.
  One more mount carries OpenH264 (below); `AC4` adds two of the Vulkan loader's own variables, `AC7` `--cpus 4
  --memory 8g`, the oracle folder `LVP_POISON_MEMORY=true`.
- Before any test counts an image, its container must hold no `/dev/dri` (or another GPU device node) and its files
  no DRI, Vulkan, NVIDIA, VA-API or VDPAU driver but lavapipe, and no driver manifest where the system's Vulkan
  loader looks (`…/vulkan/icd.d/*.json` under `/etc`, `/usr/share`, `/usr/local`). So no test passes on an image that
  holds a hardware driver.

### `export` in the container

The base's delivery form (#501, #157, #518): `{"call": "export", "doc", "out", "video": {"codec"}, "audio":
{"codec"}, "range"?, "size"?, "frame_rate"?}`. Nothing is added to the request: with no hardware adapter the export
takes the software adapter itself, and the tests never send `adapter: "software"`. What a test reads:

| Outcome | Fields read | From |
|---|---|---|
| `"exported"` | `receipt.adapter {name, software}`, `receipt.encoder {name, version, hardware}`, `receipt.handoff`, `receipt.frames`, `receipt.frame_hashes`, `receipt.fidelity {frames, samples, psnr_y, floor.psnr_y}`, `receipt.nonfinite`, `receipt.size`, `receipt.frame_rate`, `receipt.timing.wall`, and the reply's `work {hashes, digests_read_back, digest_bytes_read_back}` | existing; the issue's `software: true`, `hardware: false`, `handoff: copy` |
| | **`receipt.encoder.name: "openh264"`** for H.264 in the container | *(chosen)*, shaped like `videotoolbox` and `png-sequence` |
| `"blocked"`, OpenH264 not fetched | `state: "BLOCKED"`, **`code: "openh264_not_fetched"`** *(chosen)*, `codec: "h264"`, `frames_drawn: 0`, `frames_hashed: 0`, `asks`: exactly one (below) | the base's blocked reply; the ask is the issue's |
| `"blocked"`, no AAC tool | `state: "BLOCKED"`, `code: "no_encode_tool"`, **`codec: "aac"`**, `frames_drawn: 0`, `asks`: exactly one `{kind: "unblock", about, ask}` whose **`about` is the missing tool, as `deep doctor` names it** *(chosen)* | the base's code; the ask is the issue's |
| `"blocked"`, adapter removed | `state: "BLOCKED"`, **`code: "software_adapter_unavailable"`**, `frames_drawn: 0`, and **the word `lavapipe`** somewhere in the reply *(chosen: the adapter's name is the design's)* | the base's code, now a BLOCKED |
| `"failed"` by film.blank | `issues[]` with `check: "film.blank"` and `frame` or `frames` | existing (#157) |
| `"refused"`, glTF without scene3d | **`code: "module_missing"`** on the reply or on an issue, and the word `scene3d` in the reply | the issue |

An unblock ask is the base's `{kind: "unblock", about, ask}` (`export/run.rs`), `about` and `ask` not empty. Whatever
the outcome but `exported`, nothing is left under `/work/out`.

### OpenH264: the ask, and how it is answered *(chosen)*

The canvas core and its tools have no network, and the image holds no OpenH264. The export's one ask names the
download as data, so whoever answers it can take the step:

```json
{"kind": "unblock", "about": "openh264", "ask": "H.264 with no hardware encoder needs OpenH264, a 1,107,522-byte download …",
 "download": {"url": "https://…/libopenh264-….so.bz2", "bytes": 1107522, "sha256": "<64 hex>", "to": "/work/home/.deepbuild/…"}}
```

- `url`: where the download is, `http` or `https`. `bytes`: its size, which the criterion asks the ask to name.
  `sha256`: its hash. `to`: the absolute path in the container at which the product looks for the file, as fetched
  (not unpacked); it may depend on `HOME`.
- **Fetched** means a file with those bytes at `to`. The suite answers as you: with `DEEP_230_FETCH_OPENH264=yes` it
  fetches `url` once into `target/acceptance-230-downloads/<sha256>`, fails if the size or the hash isn't what the ask
  named, and from then on mounts that file read-only at `to` (`-v <file>:<to>:ro`) in every run that needs H.264.
  **Not fetched** is a run without that mount, in a fresh home.
- The product's own fetching, once the ask is answered on a hub, isn't driven here (Not asserted).

### `deep doctor`: `canvas.export` *(chosen)*

`deep doctor --json` in the container (#19's lines: one `doctor.item@1` object with its `item`) has one item
**`canvas.export`**, the adapter and the encoder an export would use. Its `evidence` is a sentence that holds: the
adapter's name exactly as a receipt's `adapter.name` gives it; the word `software` when it is one; the H.264 encode
tool as `<name>@<version>`, exactly the receipt's `encoder.name` and `encoder.version`; and the AAC tool by the name
the missing tool's ask gives in `about`. With the adapter in place and OpenH264 at its place its `level` is `ok`. An
example: `"lavapipe llvmpipe (LLVM 19.1.7, 256 bits), a software adapter beside the core; h264 by openh264@2.6.0,
aac by ffmpeg-aac@7.1, every other codec by png-sequence@1.0.0"`.

### `deep-gpu run` and `deep export` in the container

#140's calls, unchanged, with scenes copied into `/work`: `{"call": "adapter"}`, `{"call": "gated", "feature"}` with
and without `--withhold <feature>`, `{"call": "seam_suite", "seam": "gpu", "records"?: [path]}`, `{"call": "compile",
"scene", "hold": true}`, `lose_device`, `release_job`, `frames`, and under `--headless` `{"call": "snapshot", "scene",
"case"}`. Read of them: `seam.name` holds `vulkan`; `adapter.type` holds `cpu`; the suite's record is under
`/work/out`; a snapshot's `backends` name `gpu` (holding `vulkan`), `headless`, `fonts` and `cpu` (the platform's
architecture as Rust names it). `deep export --document /work/film.json --still 0 --out /work/out/still.png` is the
base's, with no hub.

### A document that needs capture

`deep show` of a figure whose control `wave` is `{kind: "device", class: "document", label, role: "button", device:
{class: "hands@1"}, fallback: "wave_key"}` (#172's capture: the camera's input use), beside the press control
`wave_key`. In the container it is `refused` with an error issue **`code: "module_missing"` that holds the word
`capture`**, the seam *(chosen: where the seam is named)*; the same figure with `wave_key` alone is presented.

### The chosen names, in one table

| Name | What it is | An example, as the tests spell and read it |
|---|---|---|
| `scripts/headless-image.mjs` | the recipe's entry point | `node scripts/headless-image.mjs --platform linux/amd64` |
| `--platform`, `--features`, `--without` | its arguments | `--platform linux/arm64 --features full,test-leave-out-scene3d`; `--without adapter`; `--without aac-tool` |
| `state`, `platform`, `image`, `key`, `built`, `emulated`, `features`, `without`, `ask` | its line | `{"state": "PASS", "platform": "linux/amd64", "image": "deepbuild-headless:5f0c1e2a", "key": "5f0c1e2a", "built": false, "emulated": true, "features": "full", "without": null}` |
| `deep`, `deep-show`, `deep-gpu` on PATH; no entrypoint | how a container finds the programs | `docker run … <image> deep-show run` |
| `sh`, `ls`, `env`, `find`, GNU `grep` | what the suite lists the image with | `sh -c 'ls -1 /dev; find / -xdev …'` |
| `/work`, `HOME=/work/home` | the suite's mount and home | `"out": "/work/out/film.mp4"` |
| `openh264_not_fetched` | the BLOCKED reply's code | `{"outcome": "blocked", "state": "BLOCKED", "code": "openh264_not_fetched", "codec": "h264", "frames_drawn": 0, "frames_hashed": 0, "asks": [{…}]}` |
| `about: "openh264"`, `download {url, bytes, sha256, to}` | the ask's download | `"download": {"url": "https://…", "bytes": 1107522, "sha256": "<64 hex>", "to": "/work/home/.deepbuild/…"}` |
| `encoder.name: "openh264"` | the receipt's H.264 tool | `"encoder": {"name": "openh264", "version": "2.6.0", "hardware": false}` |
| `no_encode_tool` with `codec: "aac"`, the ask's `about` the tool | no AAC tool qualified | `{"outcome": "blocked", "state": "BLOCKED", "code": "no_encode_tool", "codec": "aac", "frames_drawn": 0, "asks": [{"kind": "unblock", "about": "ffmpeg-aac@7.1", "ask": "…"}]}` |
| `software_adapter_unavailable` as BLOCKED, naming `lavapipe` | the adapter removed | `{"outcome": "blocked", "state": "BLOCKED", "code": "software_adapter_unavailable", "adapter": "lavapipe", "frames_drawn": 0}` |
| `canvas.export` | `deep doctor`'s item | `{"item": "canvas.export", "level": "ok", "code": "healthy", "evidence": "lavapipe llvmpipe (…), a software adapter …; h264 by openh264@2.6.0, aac by ffmpeg-aac@7.1 …", "fix": "Nothing to do."}` |
| `test-export-needs-scene3d` | the planted export module's Cargo feature | `--features full,test-leave-out-scene3d,test-export-needs-scene3d` |
| `module_missing` holding `capture` | the capture seam's refusal | `{"outcome": "refused", "issues": [{"code": "module_missing", "severity": "error", "seam": "capture", "what": "…"}]}` |
| `targets.export_1080p30_seconds` | the budget in `benchmarks/budgets.json` | `{"id": "headless-export-1080p30", "criteria": ["#230.3434e1a6"], "targets": {"export_1080p30_seconds": 120}, …}` |
| `DEEP_230_FETCH_OPENH264`, `DEEP_230_SHOWN` | the suite's own variables | `DEEP_230_FETCH_OPENH264=yes DEEP_230_SHOWN=docs/evidence/230 node node_modules/vitest/vitest.mjs run …` |
| the files of `docs/evidence/230/`, `TASTE.json` | the taste call | The taste call, below |

### Cargo features of `deep-show`

| Feature set | What the build holds |
|---|---|
| `full` | the shipped set (existing) |
| `full,test-leave-out-scene3d` | #485's: the full set without scene3d and the modules that need it (existing). The export module stays |
| `full,test-leave-out-scene3d,test-export-needs-scene3d` | **`test-export-needs-scene3d`** *(chosen, in the shape of `test-sandbox-needs-logic`)*: a planted export module whose manifest also requires scene3d. With scene3d left out it must reach the seal and be refused there, `{"ok": false, "code": "seal_refused", "modules": [… "scene3d", "export" …]}`, exit 2: the leave-out's own pruning of modules that need scene3d must not drop it first |

### The budget: `benchmarks/budgets.json`

One task whose `criteria` hold `#230.3434e1a6`, with **`targets: {"export_1080p30_seconds": 120}`** *(chosen)*: the
issue's estimate, in seconds. The issue lets the first measurement move it once; a task whose target isn't 120 must
carry a `changeReason`. `budgets.test.ts` reads its limit from that target, so a move needs no change here.

## Fixtures

Nothing is committed but the tests; every file a run needs is made at test time or read from the base's fixtures.

- **The 12 s fixture film** is #502's `tests/acceptance/502/fixtures/film.json`: 480 × 270, 12 s at 24 fps, 48 kHz,
  288 frames and 576,000 sample frames; its first caption comes on at frame 12. Its document, words records and
  music are filled as #502's helpers fill them. **Its recordings are made by a synth here, not by a voice**
  (helpers.ts `stageFilm`): each word is a two-partial tone at the samples the fixture file fixes, so a Linux host
  makes the same film. #502's own README says a word starts where the file says "whatever the voice sounds like";
  at the base this film is presented and delivered on a Mac.
- **The 12 s 1080p30 fixture** (criterion 7): nothing at the base is 1080p30, so it is the same film exported with
  `size: [1920, 1080]` and `frame_rate: [30, 1]`, four times its size and 360 frames. At the base a Mac delivers it.
- **The film with four black frames** is #157's (`filmDoc`, a black rect shown on frames 24 to 27 of 48).
- **The six fixture films** are read from `tests/fixtures/films/<name>/film.json` with `assets/`; this job writes
  none. `release-still` there is the release's own. The base has two, `strokes-and-paper` and
  `camera-and-transitions`, both 1280 × 720 at 30 fps, so their first 2 s are 60 frames. `strokes-and-paper` is the 2D
  fixture film of criterion 5.
- **#140's fixtures** are used where they are: `tests/acceptance/140/gpu/fixtures/pipelines.scene` and
  `tests/acceptance/140/view/fixtures/parity/gpu/` (its three cases).
- **The figure** of the capture test is #501's `figure()` with the controls above.

## Wrong programs

Criterion 5 names one, built by a Cargo feature; `twins.json` maps it. For the others, the wrong program each tagged
test fails on, in a sentence to plant from:

| AC | The wrong program | The test that fails, and what its message names |
|---|---|---|
| 1 | the merge base: no recipe | every test: `scripts/headless-image.mjs` is missing |
| 1 | the image built with a hardware Vulkan driver installed (`mesa-vulkan-drivers` whole) | every test of that image: the driver's path |
| 1 | the export in the container reads the frames back and hands them over, and its receipt still says `handoff: surface` | "its receipt reads": `handoff` |
| 1 | the Linux build skips film.blank on a CPU adapter | "export.fidelity and film.blank": the black film is delivered |
| 1 | the export encodes AAC inside the core, so the image without the tool still delivers | "with no AAC tool qualified": the outcome |
| 2 | a frame's draw on lavapipe reads a thread's timing (a race in tile order) | "render twice": the film and the first frame that differs |
| 2 | the x86_64 build evaluates a channel with a fused multiply-add the aarch64 build doesn't use | "evaluated data": the film and the first time that differs |
| 2 | the build picks the software adapter on a Mac too, so the comparison's two sides are one adapter | "recorded as a reading": the Mac's receipt reads `software: true` |
| 3 | the image ships OpenH264, or the export fetches it unasked | "without OpenH264 fetched": the outcome is not `blocked` |
| 3 | the ask names a size the download doesn't have | the same test: the size |
| 3 | with no hardware encoder a `png_seq` request is blocked like H.264 | "a png_seq export delivers": the outcome |
| 3 | the PNG sequence's frames are hashed on the CPU after the copy | the same test: `digests_read_back` |
| 4 | the core finds lavapipe through the system's Vulkan loader | the control: no delivery with the loader pointed at no driver; or the image's gate: the manifest |
| 4 | with no adapter the export opens its temporary file before it looks for one, and leaves it | "no file is left": the file |
| 5 | the export module's manifest requires scene3d | "seals the export module": `export` isn't sealed |
| 5 | `test-export-needs-scene3d`, the issue's own | "a planted export module": it must be refused at the seal |
| 5 | without scene3d a glTF export answers `unknown_target` | "refuses a glTF export": `module_missing` |
| 6 | the image carries a hub's folder with its `control.token` | "no hub secret": the path |
| 6 | the image installs a distribution's `ffmpeg`, built with `--enable-gpl` and x264 | "no GPL encoder": the libraries and the FFmpeg |
| 6 | the AAC tool's wrapper installs x264 with the package manager when asked for H.264 | "nothing fetches one": the file and the line |
| 7 | the export draws each frame twice more for a guard | the timed test, on the runner: the wall time over the budget |
| 8 | the Linux backend withholds a gated feature in code, so its granted path never runs | "each feature-gated path": the feature |
| 8 | an exact-class operator filters through a float format on lavapipe | "exact-class fixtures": `cross_family` |
| 8 | the Linux build has no decode worker and skips the delivery decode | "export.fidelity ran": `fidelity` |
| 8 | the Linux build presents a document whose control reads the camera | "needs capture": the outcome |
| 9 | no pictures, or a call made on other files | taste.test.ts: INCONCLUSIVE, naming the files |

## Legs that read BLOCKED or INCONCLUSIVE

None of these is ever a pass.

- Any container test: BLOCKED when the container runtime doesn't answer, and when the entry point prints BLOCKED,
  with its ask (the pull command). When this was written the runtime here held the base's pinned
  `rust:1.99.1-bookworm` for linux/amd64 only.
- Every GPU leg on an emulated platform: INCONCLUSIVE, not run.
- Every leg that needs H.264 (AC1, AC3's first, AC4, AC7, AC8's decode worker, AC9's pictures): BLOCKED, naming the
  download and its size, until OpenH264's ask is answered (`DEEP_230_FETCH_OPENH264=yes`, or the file put in
  `target/acceptance-230-downloads/`).
- AC2, all three: BLOCKED while `tests/fixtures/films/` holds fewer than six fixture films, after every film that is
  there has been judged; the message names the groups whose films are missing. Unblock: #77.
- The Mac's side (AC2's evaluated data and reading, AC8's exact-class comparison, AC9's pictures): INCONCLUSIVE off a
  reference Mac, after the container's side has been judged; BLOCKED when cargo can't run there.
- AC7's export: INCONCLUSIVE with its reading unless the runtime is x86_64 with at least 4 CPUs and 8 GB and the
  machine's one-minute load is at or under its cores at the run's start and end.
- AC9 (taste.test.ts): INCONCLUSIVE without the pictures, the recording and the call, with a call on other files, and
  with a call on pictures of a container that isn't `linux/amd64` run without emulation.

**On this machine** (a reference Mac, Mac17,10; its container runtime a linux/arm64 VM with 4 CPUs and 6 GB):
`linux/arm64` runs natively, so every leg of it can be decided here, for the aarch64 target; `linux/amd64` is
emulated, so its CPU legs can be decided here and its GPU legs read INCONCLUSIVE. By criterion: 1, 3, 4, 5 and 8
can't read PASS here, since their `linux/amd64` GPU legs need an x86_64 Linux host; 2 is BLOCKED on the four missing
films whatever the machine; 6 can read PASS here; 7 reads INCONCLUSIVE with a reading from the linux/arm64
container; 9 reads INCONCLUSIVE, since the pictures this machine can take are the aarch64 container's.

## The taste call

`DEEP_230_SHOWN=docs/evidence/230` with `export.test.ts` is the check run. From the container's delivery and, on a
reference Mac, from the Mac's own export of the same film, each decoded by `media_decode` from the exported file, it
writes frames 0, 12 and 24 as `container-frame-<k>.png` and `mac-frame-<k>.png` (480 × 270, as decoded), the
container's delivery as `container-film.mp4`, the recording of the exported film, and `shown-container.json`
(`{platform, emulated, adapter, encoder, files: {name: sha256}}`) and `shown-mac.json` (`{adapter, encoder, files}`).
They are attached to the PR and shown in the session. The call is recorded in `tests/acceptance/230/TASTE.json`:
`{issue: 230, criterion: "#230.b4425f65", verdict: "looks_right" | "looks_wrong", who, when (ISO 8601), screenshots:
{<the six PNG names>: sha256}, recording: {"container-film.mp4": sha256}, note?}` (#518's record). The test reads
PASS only for a `looks_right` on exactly those files, taken in a `linux/amd64` container that wasn't emulated; this
job writes no TASTE.json and keeps no picture. No other test reads a picture to judge it.

## The Oracle lane

The oracle map links upstream tests to criterion 8 alone: an upstream GPU library's own GPU tests, which its CI runs
on lavapipe with its known failures listed by adapter name. `tests/acceptance/230-oracle/` holds what of them can be
run against our output: the adapter its expectations name is the one our backend opens, and its method for showing a
read of unwritten memory on lavapipe is applied to our exact-class fixtures, headless snapshots and export frames.
The upstream's cases themselves need a runner, the upstream's workspace at the pin built in the image; without one
that half of the lane is BLOCKED with one unblock ask, which that folder's README states.

## Readings where the issue and design leave a choice

- **"With no AAC tool qualified"** and **"with the bundled adapter removed"** are images, built by the recipe that
  knows where each part is, not paths this suite removes. **"Without OpenH264 fetched"** is the shipped image in a
  fresh home.
- **"Naming the download and its size"**: the ask's `download.url` and `download.bytes`, and the size is held to the
  file the suite then fetches. **"Naming the missing tool"**: the ask's `about`, held to what `deep doctor` calls the
  tool where it is in place, since the tool's name is the implementer's (the design's first candidate is to be
  verified).
- **"Through an AAC tool qualified on Linux"** is read from the two runs together: the delivery's `mp4a` track that
  export.fidelity held to the PCM, and the BLOCKED run without the tool. The receipt has no field for the sound's
  tool, and the issue's Fields add none.
- **"export.fidelity and film.blank pass on the delivery"**: the export is delivered with `fidelity` at its floor,
  and, so the pass isn't vacuous, #157's film with four black frames fails film.blank in the same container.
- **"Render twice with equal pixel hashes"**: two exports of the first 2 s as a PNG sequence, each in a container of
  its own; the pixel hash is the export's hash of a frame's pixels, `receipt.frame_hashes`, as #231's suite reads it.
- **"Evaluated data"** is the base's own cross-machine form, the `evaluated` of a `determinism` record made with
  `compare: "cross_machine"` at every frame time of the 2 s. Byte for byte is its canonical JSON. The record's Vello
  CPU raster hashes aren't compared: the criterion names evaluated data.
- **"The frame comparison with the Mac is recorded as a reading"**: only a run that has both sides can make it, so
  the suite does: per film `{reading: "frames.container_against_mac", film, value, unit: "share of pixels more than
  one 8-bit code value apart", source: {container: {platform, adapter}, mac: {adapter}}, as_of, frames, pixels,
  share_over_one, max_difference, psnr_db}`, printed, and kept as `frame-comparison-<arch>.json` in the check run's
  folder. It holds no limit: a reading informs and is never a verdict.
- **"A build with scene3d left out"** is `test-leave-out-scene3d`; **"a 2D fixture film"** is `strokes-and-paper`,
  exported whole as a PNG sequence by both builds. A glTF export is asked of that film, the one document both builds
  hold: the full build's refusal of it (`not_3d` at the base) shows the target is there.
- **"Holds no hub secret"**: none of a hub's own files (`control.token`, `confirm.key`, `ledger.db`, `hub.sock`) and
  no token, secret, password, credential or key by name in the container's environment.
- **"No GPL encoder"**: no file named for x264, x265 or Xvid, no `libpostproc`, and no FFmpeg binary or library
  whose own configuration string holds `--enable-gpl`, `--enable-nonfree` or one of those encoders.
  **"Nothing in it fetches one"**: no text file of the image, outside the package manager's own records and the
  manuals, holds a URL naming one of them or a package-manager line that installs one; and every run is offline.
- **"A 4-vCPU, 8 GB x86_64 runner"**: an x86_64 container runtime with at least that, the container held to it with
  `--cpus 4 --memory 8g`. **"Exports in under 120 s"**: the receipt's `timing.wall`, from the command to the file,
  which must not be more than the time the run took from outside. One run, as the criterion states no statistic.
- **"#140's GPU-backend fixtures"**: the seam's gated fixtures, its exact-class fixtures and its device-loss
  fixture. By #140's own rule the exact-class comparison never passes on one GPU family, so it passes here against
  the reference Mac's record. **"Its headless snapshot suite"**: the headless side of #140's three cases, which is
  all a build with no window has: each draws, names its backends, isn't blank and is the same twice. Its evaluated
  data against a Mac's is criterion 2's subject and isn't repeated.
- **"Runs in a Linux decode worker"**: the receipt's `fidelity`, and the same delivery read by `media_decode` in the
  container, whose reply names its worker.
- **"A document that needs capture"** is the base's one form of it, a device control reading `hands@1`.
- **"The first frames"** (criterion 9): frames 0, 12 and 24, the first second, with the first caption on from 12.

## Scope and "It can never" lines no test reaches, and why

- **"Loaded beside the core"**, as a place: the tests hold only that no manifest for the system loader is in the
  image, that the loader's own variables change nothing, and that removing the bundled adapter leaves none.
- **"Chosen only when no hardware adapter answers"**: held on the Mac's side only (its receipts read `software:
  false`); no machine here has both a hardware adapter and the bundled one.
- **"Every other request to our own PNG sequence writer"**: held for `png_seq`. Neither the issue nor the design
  says what a request for another codec (`hevc`) answers in the container: PNG frames under the asked name, or
  BLOCKED naming the codec as #518 has it.
- **"Fetched once after an ask"**, as the product's own fetch: no criterion names a command or a hub for it, and the
  canvas core has no network; the suite takes the step the ask names.
- **"For the replica, render-back"**: render-back is reached through `deep export`'s still; the replica isn't.
- **"A hardware driver"** on Linux (Vulkan on a GPU, NVENC, VA-API) and **"WARP on Windows"**: not this machine's,
  and the second is out of the task.
- **"Compare encoded bytes"**, **"pad audio silently"**, **"write flicks as a file timescale"** and the other export
  rules #157, #501 and #518 hold on a Mac: held here only through export.fidelity passing in the container.
- **The AAC tool "run as its own process"** and that a tool has no network: only that the export stops without it.

## What the implementer adds outside the folder

- `scripts/headless-image.mjs` and the recipe behind it, with its five images.
- The Cargo feature `test-export-needs-scene3d` of `deep-show`.
- `deep doctor`'s item `canvas.export`.
- A task in `benchmarks/budgets.json` whose `criteria` hold `#230.3434e1a6` and whose `targets` hold
  `export_1080p30_seconds`.
- `docs/evidence/230/` from the check run, and `tests/acceptance/230/TASTE.json`, the one file of this folder the
  implementer writes.
- The four missing fixture films are #77's, not this task's.

## Not settled

- **No one machine decides the legs that need both an x86_64 host and a reference Mac**: for `linux/amd64`,
  criterion 2's reading, criterion 8's exact-class comparison and criterion 9's pictures. Run on the Mac they are
  emulated; run on an x86_64 host they have no Mac's side. This suite carries no file between machines; what would
  decide them is the Mac's records and frames brought to the x86_64 host, a contract a redraft would have to name.
- **Criterion 7's film at 30 fps**: #502's expected caption times are for 24 fps and 24000/1001. At the base a Mac
  delivers the film at 30 fps with no caption violation, which is all the timed test needs of it.
- **The image's listing needs `sh`, `find` and GNU `grep` in the image.** A recipe that ships none of them would need
  another way to be read, and a redraft.
