# #271: nav.graph@2 on macOS arm64 and Linux x86_64

The blind suite's AC8 test reads a `deep job export` made on Linux x86_64, named by `DEEP_271_X64_LINUX_EXPORT`. One was made on Dec 7, 2026 by a real Linux x86_64 hub, and AC8 passes against it (1/1).

The hub is #183's (`docs/evidence/183/README.md`), run by `docs/evidence/183/linux-hub.sh 271`:
- a `colima` VM made with `--arch x86_64` (kernel 6.8);
- the `deep183-linux-hub:bwrap` image, with this checkout's built `packages/` and `crates/` mounted over it;
- `deep-supervisor`, `deep-hook` and `deep-evidence` cross-built for `x86_64-unknown-linux-gnu` from this checkout's sources.

It installs `packages/jobs/asset-tools`, runs the three jobs the suite writes to `$TMPDIR/deep-271-proof/` through `deep_job {op: run}`, and exports them. The export's `jobs.json` says `x64-linux`.

| Job | Linux x86_64 and macOS arm64 (Node v26.14.0) |
| --- | --- |
| three-blocks | `0f53d6eeac3f84c4749ce47652b0cda6eefe3f556b6843a201e07a5edc96e1d4` |
| slab | `4dd04f240e5032d9bdafe3fcbe702fe5c6e491e535d8d48b5ba16567348e09a5` |
| wall | `349742a23237ff1c3add723ccc60a0cc7070b63ee591725491fee0d58c5058e9` |
