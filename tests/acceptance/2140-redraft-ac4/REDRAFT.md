# Blind redrafts of #2140's AC4 test

`tests/acceptance/2140/asset-hash.test.ts` (AC4 `#2140.ee6595b6`) was disputed on PR #4329. Its harness,
`sessionWatchingWorkers` in `tests/acceptance/2140/helpers.ts`, copies `deep-canvas-render`, starts the copy, and at
once renames the file and writes a logging script at its path, while macOS may still be loading it. Driven alone, with
the same binary of this change and of main `628e1ffef` alike (`node docs/evidence/2140/launch-race.mjs <bin> <dir> <mode> 6`, load about 7.5):

```
plain  4105ms:2 1102ms:2 1050ms:2 1096ms:2 1097ms:2 1087ms:2
rename 5ms:SIGKILL 3ms:SIGKILL 3ms:SIGKILL 3ms:SIGKILL 3ms:SIGKILL 3ms:SIGKILL
full   13ms:2 176ms:2 93ms:2 95ms:2 114ms:2 96ms:2
```

`plain` starts the copy and leaves it; `rename` renames it at once, and the kernel kills each start; `full` is the
suite's sequence, which sometimes leaves the process in `_dyld_start` (sampled) and never answers. Main's binary
hangs the same way. The same swap made after the process has answered once gave 10 of 10 answers, the hash-named
movie with one `decode-worker-live`. On this change the test answered 8 of 8 on `167457329` and hung on `81bb64bdc`,
also at load 4.8.

As the design's Dogfooding section says, the dispute went to two fresh runs of the test-writing job, each given only
issue #2140, the design sections it links and the base `ebd6c3edf`, never the work, the diff or the dispute:

- `tests/acceptance/2140-redraft-ac4/` (this folder)
- `tests/acceptance/2140-redraft-ac4-second/`

Each reads started processes from a library loaded with `DYLD_INSERT_LIBRARIES`, not from a swapped file, and each
fails at the base on the worker started on the path-named movie (its `BASE-FAILURE.txt`). On the change both pass,
three runs each: this folder 2 of 2, the second 3 of 3. Two drafts that pass decide against the disputed test with no
ask. The original is not edited or deleted.

Run:

```sh
npx vitest run --root tests/acceptance/2140-redraft-ac4
npx vitest run --root tests/acceptance/2140-redraft-ac4-second
```
