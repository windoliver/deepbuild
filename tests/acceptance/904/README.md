# Acceptance tests for #904: share card, a web player or playable page link unfurls with its title, a line and a still

Written first, blind, from issue #904 (live, December 1, 2026: its Scope, Fields, eleven acceptance criteria and Proof
line), the design sections it links and the base commit `513165b9d` ("Merge pull request #4208"), by a job that never
saw an implementation. No other worktree, branch, PR, stash or plan was read, and every repo file was read at the base
commit. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

**Not run.** The suite builds `deep-show` and exports through the GPU, the machine is shared, and the surface plainly
doesn't exist at the base (the export ignores `share`), so no Rust was built and no test was run. `BASE-FAILURE.txt`
gives, per test, the first assertion it meets at the base, read from the base's code. The type check passes
(`tsc -p tests/acceptance/904/tsconfig.json`, exit 0) and `vitest list` collects the 15 tests below. `html.ts`'s card
reader was checked by hand once against a written head, a relative `og:image`, an unescaped title and a page with no
url (each failure named its tag). That check was not kept as a test.

## What was read

- The issue, live (`gh issue view 904 --repo windoliver/deepbuild`).
- `docs/technical-design.md`: Films and figures on the canvas (its Export bullet).
- `docs/canvas-primitives.md`: Export (Semantics: canonical raw buffers, BLAKE3 of BGRA8), Export: web player, Export:
  playable page (the `share` line), Asset (its `made_by`, `license`, `redaction`, mesh assets), Document envelope.
- `AGENTS.md`, `scripts/proof-change.mjs` (`criterionId`).
- At the base, for surfaces only: `crates/deep-show/src/export.rs` (`parse`, the planted export names),
  `export/web.rs` (`index_html`: today's head order), `export/page.rs` (`redaction`), `main.rs` (the scenario's
  `planted`, `bad_input`), `time.rs` (the `export` call), `crates/deep-canvas/src/document/mod.rs` and `check.rs`
  (`ENVELOPE_KEYS`; any other envelope key is `unknown_field`). The suites `169/`, `172/`, `501/` and `1729/` are used
  through their helpers.

Code was read only to learn the surfaces. Every expected value comes from the issue and the design.

## Run them

Put Node 24 and the pinned Rust toolchain first on PATH; in a fresh worktree run `npm ci` once; then one file at a
time:

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci
for f in card crawler still escape page reproducible made-by taste; do
  NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/904 $f.test.ts --testTimeout=3600000
done
node node_modules/typescript/bin/tsc -p tests/acceptance/904/tsconfig.json
rm -rf tests/acceptance/904/node_modules
```

Each file builds `deep-show` (`full`) once in `beforeAll`, through #169's `useShow`. Temp folders are removed after
each test. `crawler.test.ts` runs #172's `Server` as a child process and stops it by its PID. `lane.json` says the
folder runs alone.

## Criteria to tests

IDs are `#904.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed
(`criterionId`, computed from the live issue). Each test's name starts `AC<n> #904.<h8>`.

| AC | ID | File (tests) | What it asserts, and the wrong program it fails on |
|---|---|---|---|
| 1 | `#904.6e5dd476` | `card.test.ts` (2) | The lamp to a web export with `share.url` set. The first 8 KB of `index.html` hold `<meta charset="utf-8">` first, then exactly one of each card tag with its exact value, in the order the issue gives, before any script, style or stylesheet. `og:image` is the url plus `share.png`. `share.png` is 1200 × 630 and its BLAKE3 of BGRA8 equals the receipt frame hash of a png_seq still at `t: 0s`, size 1200 × 630. `receipt.share` names share.png's SHA-256, index.html's byte count and every tag. Fails on: the base; planted `share_relative_image`, naming `og:image` |
| 2 | `#904.87114eb2` | `crawler.test.ts` (1) | The bundle served by #172's `Server`. A stand-in crawler reads at most 16 KB of `index.html` and finds the whole card in it. It maps the url's address onto the local server, fetches `og:image`, and gets 200, `image/png` and share.png's bytes. `index.html` ≤ 32 KB. Its log and the server's log are printed. Fails on: the base (no card, no share.png) |
| 3 | `#904.5b9b53a1` | `still.test.ts` (1) | `share.still: "turn"` (a section marker at 1.5 s). share.png's pixels equal the png_seq still at `{marker: "turn"}`, which the fixture makes differ from the still at 0 s. Fails on: the base (no share.png); a still taken at 0 s |
| 4 | `#904.8984b827` | `still.test.ts` (2) | `share.still: "3s"`, when the camera has panned off every item: refused, naming the time, with nothing written. `"1s"`: exported with a share.png. Fails on: the base (exports); planted `share_empty_still_allowed`; an export that refuses every still (fails at 1 s) |
| 5 | `#904.c80fdd18` | `escape.test.ts` (2) | `share.title: Lamp "</title><script>alert(1)</script> & <b>co</b>`. Read as HTML parses it, the head holds exactly one `<title>`, whose text is the title as given, and no `<script>` up to the card's last tag. `og:title` carries the same text. Fails on: the base (the title is the document's); planted `share_unescaped` |
| 6 | `#904.a3d5a6a7` | `escape.test.ts` (1) | `share.description` holding `lamp.owner.904@example.com`: refused, naming `share.description`, with nothing written at `out` or beside it. The same block without the address exports. Fails on: the base (exports) |
| 7 | `#904.ce576d10` | `card.test.ts` (1) | `share` without `url`. The head carries the title and the description, and none of `og:image`, `og:image:width`, `og:image:height` or `og:url`. `receipt.share.warnings` holds `share_no_url`. Fails on: the base (no `receipt.share`) |
| 8 | `#904.ec75db91` | `page.test.ts` (1) | One run exports the lamp to web and to page with one `share` block. The page's first 8 KB carry the whole card, and its share.png has the web's pixels and bytes, which its receipt names. Fails on: the base (no `receipt.share` on the page) |
| 9 | `#904.81cad949` | `reproducible.test.ts` (1) | Two runs, each exporting to web and to page. `index.html` and `share.png` are byte-identical per codec. Fails on: the base (no share.png); an export time or a run-dependent name written into either file |
| 10 | `#904.5c4009b3` | `made-by.test.ts` (2) | The shop: an image asset used as a texture, with `made_by: {tool, version, model, prompt, input, synthetic: true}`, and a mesh asset with a hand import's `made_by` (`synthetic: false`, no model). After the card, the page lists exactly one model-made entry, the texture's, with its tool, version and model and never its prompt. Nothing is listed for the mesh. `receipt.share.model_made` names the texture's hash and not the mesh's. The same shop with `data.ai: ["none"]` lists the same. Fails on: the base; planted `share_reads_ai_field`, which lists 0 and fails naming the texture's hash |
| 11 | `#904.7dc33026` | `taste.test.ts` (1) | The recorded taste call on exactly `docs/evidence/904/share-still.png` and `share-card.png` says `looks_right`. With no pictures or no call it is INCONCLUSIVE, `looks_wrong` fails, and a call on other bytes is INCONCLUSIVE |

## The surface under test

### `export` with a `share` block *(placement chosen)*

`share` sits at the top level of the export call, beside `video`, `doc` and `out`, on both `video.codec: "web"` and
`"page"`:

```json
{"call": "export", "doc": "<id>", "out": "<folder>", "video": {"codec": "web"},
 "share": {"url": "https://cards.example.test/pieces/lamp/", "title": "…", "description": "…", "still": "1.5s" | "<marker>", "size": [1200, 630]}}
```

The issue's fields are used as given: `still` is a time string (`"3s"`) or a marker ID (`"turn"`), and `size`
defaults to `[1200, 630]`. The tests never send `size`. The url ends in `/`, and `og:image` is the url with
`share.png` appended.

### The bundle

`share.png` sits beside `index.html` in `out`, at `out/share.png`. The tests compare its pixels as BLAKE3 over BGRA8
rows top-down (#501's canonical raw buffer), and its bytes as SHA-256.

### The index page's head *(tags and attribute forms chosen)*

The head starts with `<meta charset="utf-8">`, then, in this order:

- `<title>`
- `<meta name="description" content>`
- `<meta property="og:title" content>`, `og:description`, `og:type` (`website`) and `og:url` (the declared url)
  *(og:url's value chosen)*
- `og:image` (absolute), then `og:image:width` (`1200`) and `og:image:height` (`630`)
- `<meta name="twitter:card" content="summary_large_image">`

Open Graph tags are on `property`, the others on `name`. Each appears exactly once. No `<script>`, `<style>` or
`<link rel=stylesheet>` comes before the last of them. The base's viewport, CSP, referrer and `exported` metas may sit
anywhere after the charset. Values are compared after HTML entity decoding, as a parser reads them.

### The model-made list *(chosen)*

Somewhere after the card's last tag (in the body, or later in the head), one element carries `data-deep-made-by`.
Inside it, each model-made asset is an element carrying `data-deep-asset="<the asset's sha256>"`, whose text names the
asset's tool, version and model. With none, the element is there and holds no `data-deep-asset`; the tests don't read
its words.

### The receipt *(key names chosen where the issue gives none)*

`receipt.share`:

- `still`: share.png's SHA-256
- `index_bytes`: index.html's byte count
- `tags`: the card tag names, as `title`, `description`, `og:…` and `twitter:card`
- `warnings`: holds `share_no_url` without a url
- `model_made` *(chosen)*: a list with one entry per model-made asset that mentions the asset's hash (for example
  `{asset, sha256, tool, version, model}`). The tests read only that the texture's hash is mentioned and the mesh's
  isn't.

### The refusals *(shapes chosen)*

- **Empty still:** `{"outcome": "refused", …}` whose JSON names the time, as `3s`, `3.0s`, `2116800000` (flicks) or
  `00:00:03`, and nothing at `out` or anywhere in its parent folder.
- **Redaction:** `{"outcome": "refused", …}` whose JSON names `share.description` (or `share/description`), and nothing
  at `out` or anywhere in its parent folder.

The `code` is not read in either refusal.

## Planted programs (the scenario's `planted`)

At the base each name answers `{"ok": false, "code": "bad_input"}`.

| Name *(chosen)* | What it does wrong | Criterion | A failure must name |
|---|---|---|---|
| `share_relative_image` | writes `og:image` as a relative address (`share.png`) | 1 | `og:image` |
| `share_unescaped` | writes the card's text without HTML escaping | 5 | the title count, the title's text or the script before the card |
| `share_empty_still_allowed` | skips the empty-view refusal and writes the still | 4 | that the empty still wasn't refused |
| `share_reads_ai_field` | builds the model-made list from the document's `data.ai` instead of each asset's `made_by` | 10 | the texture's SHA-256, with 0 listed |

## Fixtures

- **The lamp** (`lampDoc`): a 2D figure of 1200 × 630, the card's size, so every still is a 1:1 render. It has an
  orthographic camera over the page, an accent block at `[100, 100, 400, 300]` and an ink band over the lower third.
  - The block's x is held at 100, then 700 from 1.5 s; the section marker `turn` is at 1.5 s.
  - The camera's target x is held at 600, then 20,000 from 3 s, so from 3 s it sees no item, only the ground.
  - The span is 4 s at 30 fps.
- **The shop** (`shopDoc`): a 3D scene of 640 × 360 (#1729's camera, sky, sun and `material@1.1` `maps`).
  - A white unlit slab shows the texture, a 64 × 64 PNG in the evidence store, as `maps.base_color`.
  - A `mesh.asset@1` places a box glTF (#1729's `boxGltf`).
  - The asset `texture` (`kind: image`) has `made_by: {tool: deep-image-job, version: 2.1.0, model: test-diffusion-xl,
    prompt, input, synthetic: true}`.
  - The asset `shade` (`kind: mesh`) has `made_by: {tool: mesh-import, version: 0.9.4, input: shade.blend, synthetic:
    false}`.
  - With `ai`, the envelope adds `data: {ai: ["none"]}`.
- **The share block** (`SHARE`):
  - `url: https://cards.example.test/pieces/lamp/` (a reserved test domain, never fetched)
  - `title: A lamp that turns`
  - a plain one-line description
  - AC5's hostile title and AC6's email address are written in their tests.

## Legs that read BLOCKED or INCONCLUSIVE

None of these is ever a pass.

- AC11 is INCONCLUSIVE without the pictures in `docs/evidence/904/`, or without a recorded call on exactly them.
- No other leg has a platform gate of its own. An export that this machine's GPU can't draw fails with the export's
  own reply; it is not skipped.

## The taste call

The check run takes `share-still.png` (share.png as a browser shows it at 1200 × 630) and `share-card.png` (the link
card a crawler reads from the served page, drawn in a browser), puts them in `docs/evidence/904/` *(names chosen)*,
attaches them to the PR and shows them in the session. The call is recorded in `tests/acceptance/904/TASTE.json`:
`{issue: 904, criterion: "#904.7dc33026", verdict: "looks_right" | "looks_wrong", who, when (ISO 8601), screenshots:
{"share-still.png": sha256, "share-card.png": sha256}, note?}`. This job writes no TASTE.json and makes no picture.

## Readings where the issue and design leave a choice

- **"The canonical still at t = 0 at 1200 × 630"** (AC1) is the app's own png_seq still export (`range: {still: {t:
  "0s"}}`, `size: [1200, 630]`) and its receipt frame hash, compared with share.png decoded to BGRA8. The PNG's bytes
  aren't compared, since the encoder may differ.
- **"That marker's first frame"** (AC3) is the png_seq still at `{marker}`.
- **"Every tag with its exact value"** (AC1, AC8): the declared title and description, `website`, the url, the url plus
  `share.png`, `1200`, `630` and `summary_large_image`, each exactly once.
- **"The first 8 KB"** is the first 8,192 bytes, read as HTML stops there. **"Before any script or style"** reads
  `<script>`, `<style>` and stylesheet links.
- **The crawler** (AC2) runs no script. Its request for the url's address is sent to the local server, as a resolver
  would send it; the server's own content type is read.
- **"Only the camera sees the background"** (AC4) is a camera panned 19,400 px past every item. **"Naming the time"**
  is one of the time's spellings in the refusal's JSON.
- **"No script before the card"** (AC5) is none up to the card's last tag. The base's own scripts after it are allowed.
- **"Naming the field"** (AC6) is `share.description`. **"No file is written"** is nothing at `out` or anywhere in its
  parent folder, which the test made empty.
- **"The title and description only"** (AC7): the tests assert that the title and description are there and that no
  image tag or `og:url` is. Whether `og:title`, `og:description` or `twitter:card` stay is left to the implementation.
- **"The same still"** (AC8) is the same pixels and the same bytes.
- **"A document field `ai: none`"** (AC10): `ai` is no envelope key at the base (it would be `unknown_field`, and the
  document wouldn't present), so it is written in the envelope's `data` map as `data.ai: ["none"]`, the form `data`
  takes. **"Lists the texture with its tool and model"** also asks for its version, as the Scope says.

## Not tested, and why

No criterion asks for these:

- a `share.size` other than the default;
- a title past 70 characters or a description past 200;
- a non-https url;
- "a piece with none says so" (the words);
- "fetch anything" (the export's own network use);
- the title's default, the document's title;
- a still at a marker that doesn't exist;
- per-site card variants, hosting and link shortening (out of scope).
