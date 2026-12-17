# Acceptance tests for #1216: certainty on parts, with a disclosure the frame shows

Written first, from issue #1216 (its scope, its Fields block, its "It can never" list, its nine acceptance criteria and
its Proof line), the design sections it links and base commit `fe5c2e690b` ("Merge pull request #5353 …", main), by a
job that never saw an implementation, a plan or anyone's notes for this issue. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1216, live (`gh issue view 1216 --repo windoliver/deepbuild`), and `AGENTS.md`.
- `node scripts/design-section.mjs --issue 1216`: Honest numbers, Variant, Overlay, and Films and figures on the canvas.
- `docs/canvas-primitives.md`, only for shapes the issue leans on: the #125 as-built note (a generation job's record and
  `made_by`), Patch, Check input, asset kinds, Material texture maps (`maps: {base_color: sha256}`), and the render-back
  visible table.
- At the base, only to find the surfaces: `crates/deep-show/src/main.rs` (the scenario, `planted`, `jobs`, the `eval`
  call's fields), `frames.rs` (`eval`'s `texts`), `film_audit.rs` (`drawn_texts`, `readable`, `film.hold_short`),
  `verdict.rs` (the honest-numbers row and its `numbers` and `lengths` records), `lengths.rs`, `generator.rs` (done
  `deep_job` replies found by `receipt.key`), `over3d.rs` (overlay frames over a 3D frame), `scene3d.rs`;
  `crates/deep-canvas/src/document/variants.rs` (the `set`, `create` and `delete` ops); see-through solids writing no
  object ID in the 3D renderer; `crates/deep-canvas-export/src/page/share.rs` (an asset's `made_by`);
  `packages/hub/src/jobs.ts` (a done reply, its `receipt` and `made_by`); `packages/jobs/meshgen/index.ts`;
  `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` and `scripts/twins-lint.mjs` (twins),
  `scripts/lanes-lists.mjs` (`lane.json`), `scripts/taste.mjs`.
- For conventions and reused tools only: `tests/acceptance/1183/`, `169/`, `172/`, `1045/`, `424/`, `504/`, `506/`,
  `407/`, `125/`, `1806/`. This suite imports `169/helpers.ts`, `172/helpers.ts` and `1045/helpers.ts` read-only.

Code was read only to learn the surfaces. Every expected value comes from the issue.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1216 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1216/tsconfig.json
```

Each file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features full`, #169's
`useShow`, honouring `CARGO_TARGET_DIR`) and drives it through `deep-show run` (#393: one scenario line in, one answer
line out). Every `it` has #169's one-hour timeout. `ac8-web-player.test.ts` plays the web export in headless Chrome with
WebGPU (#172's `play`); with no WebGPU adapter it is BLOCKED, never passed. `lane.json` runs the folder alone.

## Criteria, files and tests

| AC | ID | File | Tests |
| --- | --- | --- | --- |
| AC1 | `#1216.9513b573` | `ac1-line-and-badges.test.ts` | `… with every part on screen the line names Inferred and Generated and the roof's and the mural's cards show their badges`; `… on a frame that shows only the cliff the line names no other kind; a planted line listing the document's kinds fails there, naming Documented, Inferred and Generated` |
| AC2 | `#1216.15c8e338` | `ac2-unmarked.test.ts` | `… the fixture with roof-tile-4 unmarked and outside the roof is refused, naming roof-tile-4; the marked fixture and the same document without depicts: real pass` |
| AC3 | `#1216.e3ed361c` | `ac3-generated-marks.test.ts` | `… the generated mural marked documented is refused, naming the mural and its texture job's receipt`; `… a statue mesh from a job whose input is a prompt, marked photo_rebuilt, is refused, naming the job's inputs` |
| AC4 | `#1216.61674755` | `ac4-reference-chamfer.test.ts` | `… the statue marked reference_chamfer with no typed value reads its accuracy from the run against the reference mesh`; `… a hand-typed accuracy of 0.012 m, more than 1 mm from the run's value, is refused, naming both` |
| AC5 | `#1216.93a68498` | `ac5-variant-switch.test.ts` | `… switching to restored at frame 120 adds Inferred in frame 120, and switching back at frame 300 removes it in frame 300`; `… at 60 sampled times the line's text is the same seeked in a shuffled order and played in order` |
| AC6 | `#1216.6e2191cf` | `ac6-min-cover.test.ts` | `… inferred parts covering 0.4% leave Inferred off the line, and covering 0.6% put it on, with min_cover 0.5%`; `… an inferred vault seen through a see-through wall puts Inferred on the line; a planted line reading coverage from the color pass fails, naming vault` |
| AC7 | `#1216.f4d7701a` | `ac7-film.test.ts` | `… in a 1920 × 1080 film of the fixture the line shows and the film audit raises nothing on it`; `… a planted line at 30% opacity fails readable text, naming the line` |
| AC8 | `#1216.c11c2410` | `ac8-web-player.test.ts` | `… at 20 sampled times the player's accessibility tree holds the line node disclosure with the app's text` |
| AC9 | `#1216.daab9cfb` | `ac9-taste.test.ts` | `… the check run takes both screenshots at the reference window with the line and badges drawn, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE` |

Every test name starts with its criterion's ID.

## The surfaces (each one chosen here; an implementation that needs another disputes it by blind redraft)

- **The line (chosen).** The disclosure line is a drawn text whose item ID is `disclosure`, read from `eval {doc, t,
  texts: true, track}` as `texts.disclosure`, on a document presented by `deep show` from your shell (#169's `present`).
  No line drawn reads as `null`. A kind is on the line when the line's text holds its word, whole and in any case:
  `Measured`, `Documented`, `Inferred`, `Generated`.
- **A badge (chosen).** A drawn text in the same `texts` map whose ID is the part's card ID (`card-<part>`, the
  `overlay.frame@1` anchored to the part) or starts with `card-<part>-`, `card-<part>#` or `card-<part>/`, and whose text
  holds the kind's word. The cards' own titles hold no kind word.
- **Refused at check (chosen).** A claim names the document as its deliverable with the requirement `{kind:
  "honest_numbers"}` (the design section the issue links, as #1183's suite judges it); `verdict` on the claim. Refused
  means that row is `FAIL` with an issue of severity `error` that names what the criterion names: an item by its ID in a
  field other than the prose `what` and `fix` (exactly, or as `<id>#…` or `<id>/…`); the receipt by its key anywhere in
  the issue; the job's inputs by the word `prompt` anywhere in the issue; numbers anywhere in the issue's fields.
  "Passes" means that row is `PASS`.
- **A generation job's receipt (chosen).** The scenario's `jobs` holds the done `deep_job` reply (`{status: "done",
  outputs: {<name>: {sha256, made_by, license}}, receipt: {kind, tool: "gen-hosted@1.0.0", key, inputs, …}}`, the hub's
  shape), found by the asset's SHA-256; the document's `assets` entry also carries the same `made_by` (`{tool:
  "gen-hosted", version: "1.0.0", input, model, prompt, cost, synthetic: true, tasks}`), and the statue's glTF names
  `gen-hosted 1.0.0` as its generator.
- **The reference_chamfer check (chosen).** A second requirement on the statue's claim, `{kind: "mesh.reference_chamfer",
  item: "statue", reference: <the reference glTF's SHA-256>}`, the reference's bytes in the evidence store. Its row
  carries `value`, the run's accuracy in metres. The honest-numbers row records each mark in `certainty: [{item, kind,
  accuracy: {value, method}}]`; the statue's entry's `accuracy.value` is the run's `value` (within 1e-9 m).
- **The film audit.** #407's requirement `{kind: "film.audit"}` on a claim naming the film; the line passes when the row
  ran (`PASS` or `FAIL`) and no issue or blocked entry on it names `disclosure`.
- **The web player.** #172's `export` with `video: {codec: "web"}` and the same track, served and played in headless
  Chrome; seeks by `currentTime` (#172's `seekStep`), then two animation frames; the page's accessibility tree read as
  #1045 reads it (`[data-deep-id]` elements in the browser's own tree). The line is the node `data-deep-id="disclosure"`
  (chosen), its computed name equal to the app's `texts.disclosure`, whitespace collapsed.
- **Screenshots (chosen).** `deep-show run`'s `view` of a 1512 × 982 panel (the reference window's size in points)
  showing the fixture presented as it stands and with its variant default `restored` (at the base the snapshot comes
  at the document's own 1920 × 1080); the snapshot's bytes are written
  to `docs/evidence/1216/as-it-stands.png` and `restored.png` (ignored by git; `scripts/evidence-media.mjs` puts them on
  `refs/evidence/1216`).
- **Planted wrong programs (chosen names, the scenario's `planted`):** `certainty_line_from_document` (the line lists the
  document's kinds, not the frame's), `certainty_cover_from_color` (coverage read from the color pass, not the object-ID
  target), `certainty_line_faint` (the line drawn at 30% opacity). At the base each is an unknown name, so the scenario
  is refused `bad_input`.

## The fixtures

- **The cliff and the hall** (`hall()`): a 3D scene, 1920 × 1080, 60 fps, 10 s, `depicts: real`, an orthographic camera
  19.2 m across (100 px a metre) looking along −Z at the origin, unlit opaque boxes. `cliff` 4 × 8 m at x −9.4…−5.4,
  `measured` with `accuracy {value: 0.5, method: survey}` and a cited survey; `hall-front` 8 × 5.5 m at x −4…4, y −5…0.5,
  `documented`, citing a front elevation drawing; `mural` 4 × 3 m in front of it, `generated`, its material's
  `maps.base_color` a 64 × 48 PNG that the texture job's receipt names as its output. The roof is the
  tiles `roof-tile-1` … `roof-tile-4` (each 2.56 × 2.43 m, together 1024 × 243 px, 12.0% of the frame) in the assembly
  `roof`, marked `inferred`. The variant set `state`, default `now`, has `now`, whose patch deletes the tiles and the
  roof's card, and `restored`, with no patch, which keeps them. A document-class choice `state` names the set; tracks
  switch it. Each part has a card (`overlay.frame@1` anchored to it, a `frame@1` with a `rect@1` of the role `raised`
  and a `text@1` title of the role `ink`). The cliff-only frame is the same document with the camera 3.6 m
  across, aimed at the cliff's middle, so only the cliff is in it. AC2's twin takes `roof-tile-4` out of the roof and
  marks nothing on it; AC3's marks the mural `documented`; AC7's makes it a film (`profile: film`, `safe: 24`,
  `reduced_motion: hold`).
- **The vault** (`coverFixture()`): 1000 × 500 px, 100 px a metre, `disclosure: {min_cover: 0.005}`; an opaque
  `documented` wall behind an `inferred` vault 0.4 × 0.5 m (2,000 px, 0.4%) or 0.5 × 0.6 m (3,000 px, 0.6%). The
  see-through case puts a red wall (`alpha_mode: blend`, alpha 0.5) in front of a 1.5 × 1 m vault (3%), an opaque wall
  behind both.
- **The statue** (`statue()`): a `mesh.asset@1` panel, 1 × 1.6 m on a 16 × 16 grid, `photo_rebuilt`. From photographs:
  the panel 3 mm in front of the reference panel, made by a mesh job whose inputs are two PNG photographs by hash. From a
  prompt: the panel 4 mm in front, made by a mesh job with no inputs and the prompt "a weathered stone statue of a
  seated figure".

## Assumptions the issue leaves open

- The check reads every drawn item of the document, whichever option shows it. The roof is in the document and `now`
  deletes it, rather than `restored` creating it, because at the base an item a patch creates carries no layer and
  `eval` answers `bad_doc` for it.
- The mark on a drawn part covers the texture it draws (the mural's mark is on the part `mural`).
- The line shows whenever a kind is present at or over `min_cover`; with the mural always in frame it shows at every
  sampled time of AC5, AC7 and AC8.
- A chamfer between two equal parallel panels 3 mm apart is 3 mm (mean nearest distance) or 6 mm (summed both ways);
  either is accepted within 0.1 mm.
- AC3's text-made statue states `accuracy {value: 0.004, method: scan}`, so no other rule than the input's kind refuses
  it for its accuracy.
- "The same frame": an input track entry at t applies to the frame at t (#504's form).
- "Seeked and played": `eval` at the sampled frames in ascending order in one `deep-show run`, and in a seeded shuffled
  order in another.

## Twins

- AC1: `certainty_line_from_document` on the cliff-only frame: the check fails, naming Documented, Inferred and Generated.
- AC2: the fixture with `roof-tile-4` unmarked and outside the roof (a document twin).
- AC3: the mural marked `documented`; the prompt-made statue marked `photo_rebuilt` (document twins).
- AC4: the statue with a typed accuracy of 0.012 m (a document twin).
- AC6: `certainty_cover_from_color` on the see-through fixture: the check fails, naming `vault`.
- AC7: `certainty_line_faint`: the check fails, naming `disclosure`.
- AC5 and AC8 name no wrong program; the base, which draws no line, is theirs.

No `twins.json`: the twins are planted names the implementation adds to deep-show's planted list, and documents.

## The taste call

`ac9-taste.test.ts` judges no picture. It checks that the line and the badges are drawn in each state, takes the two
screenshots, writes them to `docs/evidence/1216/`, and reads `tests/acceptance/1216/TASTE.json`: `{issue: 1216,
criterion: "#1216.daab9cfb", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<file>: <sha256>}, note,
maker}`. No record, or a record on other pictures, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this
run's pictures passes.
