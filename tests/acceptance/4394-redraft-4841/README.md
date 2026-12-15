# Blind redraft of #4394's acceptance tests after #4841 dropped the static Inter faces

A redraft of `tests/acceptance/4394/` (design: Dogfooding, a disputed test goes to a fresh run of the drafting job),
written blind at base commit `cc799f98c` (branch `claude/4841-drop-static-inter`). It runs in place of the first
draft's three test files; the first draft's README holds the criteria table and the surfaces, which are unchanged.

## What was read

- Issue #4394 (`gh issue view 4394`); `node scripts/design-section.mjs --issue 4394` printed no section (the issue is
  closed, so the script reads it as not open).
- AGENTS.md, GLOSSARY.md.
- At the base: `tests/acceptance/4394/{helpers.ts,README.md,BASE-FAILURE.txt,lane.json,tsconfig.json}` and its three
  test files, `crates/deep-text/fonts/` (8 faces) and `crates/deep-text/src/fonts.rs` (`FACES`: Inter only as
  `InterVariable.ttf`).

## The base fact

#4841 removed `Inter-Regular.ttf`, `Inter-Medium.ttf` and `Inter-SemiBold.ttf`; the folder now holds 8 faces. The
first draft names 11 face files in `FACE_FILES`, so its packs throw ENOENT before any assertion, and its size numbers
hold only while the merge base still has all 11.

## What changed, and why

Every test, criterion, surface and expected value is the first draft's. Only the face list changed: it is read from
the side under test, the `*.ttf`/`*.otf` files in that side's own `crates/deep-text/fonts/`, never a fixed 11 or 8.
The suite holds before and after #4841 is the merge base.

- `helpers.ts` holds only what changed: `faceFilesIn`, `sideFontFolder`, `sideFaceFiles`; `packBeside` copies a
  folder's own faces (head's for head, the merge base's for the base twins); `faceMappingProblems` excludes the faces
  listed in head's folder and in the pack, not `FACE_FILES`; `facesEitherSide`, `facesShippedNow` and `facesOf` build
  the size test's face sets. Everything else comes from `../4394/helpers.ts`.
- `size.test.ts`: no binary may hold any face of either side; the bundle must ship each of head's faces exactly once,
  with the merge base's bytes where the base has that file; the base twin ships each of the merge base's own faces
  twice. The face counts are printed as a `READING`.
- `refusal.test.ts`: packs copy the side's own folder; nothing else changed.
- `mapping.test.ts`: packs copy the side's own folder; the region filter uses the listed faces; nothing else changed.

## How it runs

On the reference Mac (vmmap and the replica are macOS only):

```
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
NO_COLOR=1 npx vitest run --root tests/acceptance/4394-redraft-4841 --no-file-parallelism
```

Builds, the merge base and work files are as in `../4394/README.md`. `lane.json` is the first draft's. Not run here:
this job builds nothing; the requester runs it.
