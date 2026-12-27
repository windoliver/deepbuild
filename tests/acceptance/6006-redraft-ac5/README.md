# Blind redraft of #6006's criterion 5 Linux x86_64 test

Criterion 5 (`#6006.def6b027`) asks for the same answer bytes from macOS arm64, Linux x86_64 and headless Chrome. This
folder replaces only the first draft's Linux x86_64 test, in `tests/acceptance/6006/ac5-hosts.test.ts`. The Chrome test
and the planted twin `shade_outline_hash_order` in that file stand as they are. The same blind job wrote it, at base
`ee0024e7c9`, from issue #6006, its design sections and the base alone; no other branch, worktree or pull request was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## The dispute

The first draft builds `deep-show` in the image `scripts/lane-x86.json` pins. The default build compiles `thorvg-sys`
(through `crates/deep-lottie-reader`), whose build script runs bindgen, which needs libclang. That image has none, so
the build stops at "Unable to find libclang: couldn't find any valid shared libraries" whatever the program is. The
base met this in `tests/acceptance/225-redraft-ac5/` and `tests/acceptance/1636/`, and both build in a local image made
from the pinned one with `libclang-dev`.

| Criterion | File › test | Replaces |
| --- | --- | --- |
| `#6006.def6b027` (AC5) | `ac5-linux.test.ts` › "AC5 #6006.def6b027 1,000 seeded lit requests and 64 footprints on the 40-caster village give Linux x86_64 the answer bytes of macOS arm64" | the test of the same title in `tests/acceptance/6006/ac5-hosts.test.ts` |

## What stays

The document, seeds, requests, programs, steps and comparison are the first draft's. The village, programs, layout and
judges are imported from `../6006/`. The request list and the sums' reader are copied, since a test file can't be
imported without running its tests. macOS arm64 answers first; each of its 1,064 sums must be the FNV-1a-64 of that
answer's 6,208 bytes in the services region. Linux x86_64 then runs the same document and program, and every sum must be
equal; a failure names the request. The assumed surfaces are `../6006/README.md`'s.

## What changes: the container

- **Image** `deepbuild-acceptance-6006-linux:1.99.1`, the pinned image with `libclang-dev`. The test checks that it is
  linux/amd64 and starts with the pinned image's layers. Without Docker, the pinned image or this one it fails
  `BLOCKED:` with the one command to run. It pulls and builds no image itself.
- **Cache** `target/acceptance-6006-linux/{target,registry,git}`, mounted at the first draft's paths, with two cargo jobs,
  since the Docker VM has 6 GB.
- **Compiler crashes.** The emulated compiler crashes at random (SIGSEGV or "internal compiler error"). The test resumes
  such a build in the same cache up to five times. That is more than #1636's two, because `thorvg-sys` compiles its
  files from the start after each crash. A sixth crash is `BLOCKED:`. Any other build error fails at once. Only the
  build is resumed, never an assertion.
- **Time.** The build has four hours, after which it is `INCONCLUSIVE:` with its cache kept. `timeout` runs inside the
  container, so none is left running. The run itself has 30 minutes and no network.

## Make the image, once

It downloads Debian packages:

```sh
printf 'FROM rust:1.99.1-bookworm@sha256:e6f2cff35d0f309acf8433b4f05878ed77092602c5065cc81801177da0bb3a9c\nRUN apt-get update && apt-get install -y --no-install-recommends libclang-dev && rm -rf /var/lib/apt/lists/*\n' | docker build --platform linux/amd64 -t deepbuild-acceptance-6006-linux:1.99.1 -
```

## Run it

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/6006-redraft-ac5 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/6006-redraft-ac5/tsconfig.json
rm -rf tests/acceptance/6006-redraft-ac5/node_modules
```

`lane.json` runs the folder alone. The first Linux build is cold and downloads the crates.

## What the implementer adds outside this folder

`lane.json` has no field for a replaced test, and listing the first draft's file in `byHand` would also drop its Chrome
and twin tests. One test is retired by name, in a new file `known-failures/acceptance-6006.json`:

```json
{
  "skips": [
    {
      "id": "tests/acceptance/6006/ac5-hosts.test.ts › AC5 #6006.def6b027 the service's answers are the same bytes on every host › AC5 #6006.def6b027 1,000 seeded lit requests and 64 footprints on the 40-caster village give Linux x86_64 the answer bytes of macOS arm64",
      "note": "",
      "reason": "retired by #6006: the first draft builds deep-show in scripts/lane-x86.json's pinned image, which has no libclang, and thorvg-sys's build script needs it, so the build stops there on any program; tests/acceptance/6006-redraft-ac5/ runs the same requests and comparison in a local image made from the pinned one with libclang-dev. It still runs, so the entry names its redraft and its run reads LISTED",
      "approval": "#6006, whose criterion 5 this test can't reach on any program; the merge of the PR that adds this entry approves it",
      "retired": true,
      "redraft": "tests/acceptance/6006-redraft-ac5/ac5-linux.test.ts"
    }
  ]
}
```

## Not verified

There is no `BASE-FAILURE.txt`: the suite wasn't run at the base, because no test grant came within 60 minutes. It
should fail there where the first draft's test did (`../6006/BASE-FAILURE.txt`), since its macOS half is that code: the
document is refused, "light.shade@1: no service in logic.service@1 answers it in this build". The type check passes.

The Linux build and run were never started: the image isn't on this Mac. The image check was run against the real
Docker and reads `BLOCKED:`. The resume, crash, build error and time limit paths were run only against a stand-in
`docker` command, outside this folder.
