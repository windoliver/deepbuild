# #1910 two hubs, one cache by hash (Dec 2, 2026)

`record.test.ts` drives two real hubs on one Mac through the #1910 acceptance helpers, one started with
`DEEP_HUB_TEST_TRIPLE=arm64-darwin` and one with `x64-linux`, and writes every command and the hub's reply to
`steps.json`. Nothing in it stands in for DeepBuild: the stub tools are the suite's own, and each hub runs the kind's
fixtures on its own triple.

```
node node_modules/vitest/vitest.mjs run --root docs/evidence/1910 --testTimeout=1800000
```

It needs the repo built (`npm run build --workspaces`) and `target/debug/deep-hook`. `view.template.html` with
`STEPS` replaced by `steps.json` (it writes temp folders as `/tmp/dh1910-…`) is the page `two-hubs.jpg` and
`two-hubs.mp4` were shot from, one frame per step.

What it shows:

1. `deep_job list` on the Linux hub: `twin-same` and `twin-drift` have `same_bytes: true` on both triples;
   `twin-differ` (fixture bytes differ by one byte) and `twin-one` (run on one triple only) have `same_bytes: false`.
2. Mac runs `twin-same` on `abc`: a miss, one process, key `104753df7f44…`.
3. Mac exports; Linux imports: 2 taken, 1 differed. `twin-drift`'s Mac note differs from the one Linux holds, so the
   import raises `bytes_differ` and keeps Linux's bytes.
4. Linux runs `twin-same` on `abc`: a hit, 0 processes, the same key and the Mac's bytes.
5. Linux runs `twin-one` and `twin-differ`: misses, each with its own key carrying the triple and build;
   `twin-differ`'s reply names the differing bytes in a `bytes_differ` notice.
6. Linux reruns `twin-drift`: a hit on its own held bytes.
