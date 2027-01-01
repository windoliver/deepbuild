# Acceptance tests for #6639: the see-through and cut pipelines are made beside the others

Written blind from issue #6639, AGENTS.md and the code at the base commit `1965ab4fbd`, by a job that never saw the
work. The issue links no design section. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft.

| ID | Criterion | Test | Wrong program |
|---|---|---|---|
| `#6639.2c28b3e7` | 1. The first `deep_show` of the built-in book answers with a picture and no error in a fresh home, and again after the drawing program is started again | `first-show.test.ts` | the merge base, on Linux with an NVIDIA card |
| `#6639.accf8ac8` | 2. A cold start makes the merge base's pipelines by name, each as often | `beside.test.ts`, first test | `twins/blend-made-twice` |
| `#6639.5c609940` | 3. A scene with a cut, a blended and a transmitting material draws the merge base's bytes | `beside.test.ts`, second test | `twins/blend-drawn-opaque` |

An ID is the first 8 hex digits of the SHA-256 of the criterion's text, its number included.

## What each test does

- **The first show.** A new home, a hub and an agent's session, as `packages/hub/test/gallery-session.test.ts` starts
  them. The agent asks for the gallery and shows the pop-up book at 2.38 s. The answer must be `presented`, with no
  issue and one picture. Then the hub stops and starts again in the same home, which starts a new drawing program, and
  the book is shown once more. The hub's own limit of 60 s a call stays as it is.
- **The pipelines and the bytes.** `probe/main.rs` is a small program that opens the GPU, makes one renderer as
  `deep-show` does and draws one picture of 320 × 240: a floor, a block cut open with its cut face filled, a half-clear
  box and a glass box under a sun. It prints the name of each thing the device compiled, the device's count of pipelines, the
  picture's SHA-256 and the device's errors. The suite builds and runs it once against this checkout and once against
  the merge base of `HEAD` and `origin/main`, on the same machine, and compares the two answers.

The list of names also holds the shader modules, since the device keeps one list for both. The blend over glass has the
name `scene3d.blend` on the device, so that name is there twice.

## How it runs

```sh
npx vitest run tests/acceptance/6639/beside.test.ts
npx vitest run tests/acceptance/6639/first-show.test.ts
```

- `first-show.test.ts` needs Linux with an NVIDIA card, `packages/cli` built, and `deep-show` and `deep-hook` in
  `target/debug`. Anywhere else it fails with `BLOCKED: …`.
- `beside.test.ts` needs a GPU, the Rust toolchain, the crates of `Cargo.lock` on disk and `origin/main` fetched. With
  no GPU, or with one that only the processor stands in for, it fails with `BLOCKED: …`. It keeps the merge base's tree
  in `target/acceptance-6639-base/` and each build in `target/acceptance-6639-probe/` of its tree.
- The NVIDIA driver can end a program by a signal as it exits. A probe that wrote its whole answer before that is read.

## Wrong programs

- `blend-made-twice`: the device makes `scene3d.blend` again each time it is asked for, so the count of that name is not
  the merge base's.
- `blend-drawn-opaque`: the see-through pipelines other than add write over what is behind them, so the half-clear box
  hides the floor and the bytes differ.

## Not proven here

- The suite has not been run: this job may only read on its machine. So there is no `BASE-FAILURE.txt`.
- On which thread a pipeline is made is not read: no criterion asks for it.
