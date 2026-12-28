# Acceptance tests for #49: PR comment and deep report

Written first, blind, at base commit `513165b9` from the issue, the design and the base alone, before any
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- Issue #49: Scope, its 8 criteria (AC1 to AC8, in issue order), Proof, Depends on #46.
- `docs/technical-design.md`: the `github`, `journeys` and `view` rows of First-party extensions that ship on by default,
  Privacy, Evidence.
- The base: `packages/github/` (README, `src/index.ts`, `src/delivery.ts`, `src/rest.ts`), `packages/cli/src/main.ts`,
  `packages/checks-journey/src/index.ts` and `png.ts` (end-state records with selector, box and screenshot; the
  highlight strip), `packages/evidence/src/index.ts` (the evidence shape).
- The conventions of `tests/acceptance/46/` and `tests/acceptance/2750/`.

## How to run

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # deep report runs from packages/cli/dist/
node node_modules/vitest/vitest.mjs run --root tests/acceptance/49 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/49/tsconfig.json
```

Use the repo's Node (24.22.0). Playwright's Chromium must be installed (`npx playwright install chromium`). Delete
`tests/acceptance/49/.vite/` before committing. Nothing reaches GitHub: the forge is `forge.ts` on 127.0.0.1. Temp
folders are `$TMPDIR/dh49-*`. No hub is started: no criterion needs one.

## The surface under test

The issue names `deep report` and `deep report --highlight` and no API. These tests define the smallest surface they
need. Every name below is **yours** to spell exactly this way.

### 1. Exports of `@deepbuild/github`, from `packages/github/src/index.ts`

The tests reach them through `subject.ts`, which is exactly one line re-exporting them from
`packages/github/src/index.ts`, so a twin is laid over that one file.

```ts
export interface GitHubSettings {
  delivery: Record<string, 'on' | 'off'>;
  screenshots?: Record<string, 'on' | 'off'>;
}
export interface ReportChange {
  change: string;
  repo: string;
  commit: string;
  verdict: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED' | 'INVALID';
  openItems: string[];
  maps: { change: string; sentence: string }[];
  checks: { id: string; oracle: 'code' | 'model' | 'person'; outcome: string; message: string | null; screenshot: string | null; box: { x: number; y: number; width: number; height: number } | null; atMs: number | null }[];
  pageText: string[];
  evidence: { sha256: string; kind: 'screenshot' | 'video' | 'log' | 'trace' | 'receipt'; path: string; origin: 'deepbuild' | 'you' | 'agent'; redaction: 'complete' | 'incomplete' | 'unknown'; license: { name: string; allows: readonly ('export' | 'report' | 'post')[] } }[];
  receipt: string[];
}
export function commentBody(change: ReportChange): string;
export function postComment(o: { api: string; token: string; repo: string; pull: number; change: ReportChange; settings: GitHubSettings }): Promise<void>;
export function writeReport(change: ReportChange, o?: { out?: string; highlight?: boolean }): Promise<string>;
export function highlightCopy(png: Uint8Array, boxes: { x: number; y: number; width: number; height: number }[]): Uint8Array;
```

- `ReportChange` is a change's data as the hub would hand it: `checks` are the end-state records (selector's box, the
  screenshot's sha256, `atMs` for the video), `pageText` the page text a run quotes, `evidence` the evidence records
  with the local `path` each file is read from. A real hub feeding it is the implementation's; the tests build it.
- `commentBody` is the PR comment's markdown: the verdict, the commit's short SHA, open items, and the issue sentence
  each change maps to (`maps`).
- `postComment` keeps one comment per PR: it lists `GET /repos/{o}/{r}/issues/{n}/comments` (paged), finds its own,
  and `PATCH /repos/{o}/{r}/issues/comments/{id}` it, else `POST`s one. How it knows its own is yours (a marker in the
  body is enough; the forge shows the gate's comments as `deepbuild-gate[bot]`). With `settings.delivery[repo]` not
  `on` it writes nothing, as #46's statuses.
- `writeReport` writes one self-contained HTML file to `out`, by default under `~/.deepbuild/reports/`, and returns its
  path. With `highlight`, it adds a highlight copy for each check with a `screenshot` and a `box`, as an `<img>` whose
  `data-original` attribute is the original screenshot's sha256. Every screenshot appears as an `<img>` whose bytes are
  the original's, byte for byte; the video as a `<video>` whose bytes are the original's.
- `highlightCopy` returns a PNG: the frame's pixels unchanged at the top left, a strip beside it (right or below) with
  each box marked in the strip at the box's rows (right) or columns (below), and a `tEXt`, `zTXt` or `iTXt` chunk
  keyed `deepbuild-original` holding the original PNG's sha256 in hex.

### 2. The CLI: `deep report --change <file.json> [--highlight]`

`<file.json>` holds one `ReportChange`. It writes the report as `writeReport` does, to its default place under your
home, and prints the file's path on stdout, your home folder written as `~` (for example
`~/.deepbuild/reports/claim-49-cart.html`). It exits 0. No hub runs in these tests; `deep report` must not need one
when given `--change`. Reading a change from the record by its ID is yours, and isn't tested here.

### 3. Your settings: what "the repo opts in" means

`~/.deepbuild/config.json`, under `github`, as #46's `delivery`:

```json
{ "github": { "delivery": { "acme/shop": "on" }, "screenshots": { "acme/shop": "on" } } }
```

`screenshots["owner/name"]` is `"on"` or `"off"`; absent is off. Off, no write to that repo carries a screenshot's or a
log's bytes. The tests pass these as `settings`; the hub reads them from the file. A **public repo** is one whose
`GET /repos/{o}/{r}` answers `private: false` (`visibility: "public"`). The tests only show a public repo with the rule
absent or `off` receiving none; a private repo and an opted-in repo are left as the implementation chooses.

## The fixture forge (`forge.ts`)

Real HTTP on 127.0.0.1, GitHub's field names, unknown routes 404, every call kept in `forge.calls` with its body.

| Route | Answers |
|---|---|
| `GET /repos/{o}/{r}` | `full_name`, `private`, `visibility`, `default_branch` |
| `GET /repos/{o}/{r}/issues/{n}/comments` | the comments, `per_page` up to 100 (30 by default), the next page in `Link` |
| `POST /repos/{o}/{r}/issues/{n}/comments` | 201, the comment as `deepbuild-gate[bot]`; 401 with no token; 422 for a body past 65,536 characters |
| `PATCH /repos/{o}/{r}/issues/comments/{id}` | 200; 403 on a comment someone else wrote; the same 401 and 422 |

AC1's PR holds 120 comments of a reviewer's before the gate's, so the gate's own sits past the first page.

The change's evidence is built by `helpers.ts` (`changeWith`): 320×200 PNG frames drawn in code, a log naming the
worktree under the home, and `fixtures/journey.webm`, a copy of `tests/acceptance/3464/fixtures/journey.webm`
(1280×720 VP9, 84 KB). `png.ts` decodes PNGs (RGB, RGBA and palette, 8-bit) and reads their text chunks;
`browser.ts` opens a file in headless Chromium with `offline: true` and every non-`file:`/`data:`/`blob:` request
aborted.

## Criteria

| AC | Test | The wrong program it must catch |
|---|---|---|
| AC1 `#49.1686f16e` | `comment.test.ts`: two commits' runs on one PR leave one comment of the gate's, the same ID, showing the second commit and its PASS; one POST, then one PATCH; people's comments untouched | a poster that POSTs each run (`posts-each-run`); one that reads only the first page |
| AC2 `#49.eecfc4eb` | `report.test.ts`: the report file, moved away and its evidence folder deleted, opens in Chromium with networking off; every screenshot shows byte for byte, the video is playable (`readyState >= 2`) with the original's bytes, the log's text shows; no request but `data:`, `blob:` and the file itself | a report that links evidence by `file://` path (`links-evidence-by-path`) |
| AC3 `#49.e4fe5f09` | `report.test.ts`: `highlightCopy`'s frame equals the original pixel for pixel, each box is marked in the strip, the copy names the original's sha256; `deep report --highlight`'s highlights each name an original the report holds and keep its pixels | marks drawn over the frame (`highlight-over-frame`); a copy that names no original (`highlight-without-hash`) |
| AC4 `#49.d8a840c4` | `comment.test.ts`: a public repo with no screenshot rule, then `off`, gets the comment, and no write carries a screenshot's bytes (raw or base64), the log's text, or a `data:image` | a poster that embeds the screenshots in the comment (`screenshots-to-public`) |
| AC5 `#49.401f5cdd` | `report.test.ts`: `deep report` in a home `…/Users/maya-q7` prints `~/…`, the report shows `~/shop` and holds no path with the home or `maya-q7`, in its HTML or in text it embeds as `data:text/…;base64`; the same for `writeReport` and `commentBody` with a message naming a file under the home | a report and a comment that keep the home path (`home-left-as-is`) |
| AC6 `#49.e7d95c1d` | `budgets.test.ts`: `lane.json` lists the file as timed; on the reference Mac, `deep report --highlight` on 12 screenshots and the video, a warm-up and five runs, each under 3 s by the design's rule, each file under 50 MB, and no median regression past 50% from the merge base | a report slower than 3 s or past 50 MB |
| AC7 `#49.72d301c2` | `comment.test.ts`: a run whose page shows `@maintainer`, `#12` and URLs, and a failing case's message with them, gives a body (built and posted) in which none of them is outside a code span or fence, while each is still quoted; a comment of 1,500 open items fits 65,536 characters, names the number left out and `deep report`, and GitHub takes it | a reporter that quotes plain (`quotes-plain`, the issue's named twin); one that cuts without saying so (`cut-silently`) |
| AC8 `#49.befb8f7e` | `shown.test.ts`: writes the report with highlights, opens it offline in Chromium, saves `report.png`, `video.png`, `highlight.png` and `run.json` (each file's sha256) to `$DEEPBUILD_49_SHOTS`; reads `TASTE.json`, and without a call on exactly these files skips as INCONCLUSIVE | none: a taste call. It asserts nothing about how the pictures look |

The issue's Proof line ("a test repo with the comment updated across two commits, and the report opened with
networking turned off") is AC1's and AC2's tests, on the fixture forge and in Chromium offline. A run on real GitHub is
not written here.

## Lanes

`lane.json`: alone, for timing; `budgets.test.ts` is timed. Off a reference Mac (Mac15,7 or Mac15,12), with Low Power
Mode on, a thermal warning or a load past the core count, its budget test skips as INCONCLUSIVE with its readings.
`shown.test.ts` runs with the suite and skips INCONCLUSIVE until a person records the call in `TASTE.json`;
`lane.json` takes no by-hand list, and this file needs no account or secret.

## Values the issue and the design leave open, and what these tests chose

1. **The comment's API** is `postComment` over the REST routes above, called with a change's data. Which hub event
   calls it is yours.
2. **Opting in** is `github.screenshots["owner/name"]: "on"` in your settings, apart from `delivery`, since delivery
   on is what makes a comment post at all.
3. **"Local screenshots" and logs** are read as their bytes or text in any write to the forge. A hash or a count may
   go.
4. **"Shown as code"** is read as: inside a markdown code span or fenced or indented code block, or an HTML `<code>` or
   `<pre>`. The suite's reader (`helpers.ts`, `noticesOf`) removes those and looks for the quoted logins, issue
   numbers and hosts left as `@login`, `#n`, a bare URL or a link.
5. **GitHub's size limit** is 65,536 characters for an issue comment body.
6. **The change's data** is a JSON file given with `--change`, so the CLI's report is tested without a hub.
7. **The report's highlights** are `<img data-original="<sha256>">`. Taste calls and visual diffs getting them by
   default, and the view's button, are in Scope with no criterion and are not tested.
8. **Oracles, redaction labels, licenses and opening the video at a check's step** are in Scope with no criterion and
   are not tested.
9. **Compared with the merge base**: the base has no `deep report`, so its side has no reading and nothing regresses.
   Once main holds this work, the same driver compares medians.
10. **The user name** is `maya-q7`, the home `…/Users/maya-q7`, so it shows in a path exactly as a Mac's does.
