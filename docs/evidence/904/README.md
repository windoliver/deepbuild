# #904 taste pictures

`shoot.test.ts` exports the acceptance suite's lamp as a web player with its share card, serves it on a local port, reads it with the suite's 16 KB crawler, then draws it in Chrome (the #169 driver, with networking off):

- `share-still.png`: `share.png` as exported, at its own 1200 × 630.
- `share-card.png`: a chat-style link card built from the og: tags the crawler read and the image it fetched.

After `cargo build --locked --bin deep-show --no-default-features --features full`, from the repository root:

```
node node_modules/vitest/vitest.mjs run --root docs/evidence/904 shoot.test.ts
```

The taste call on these two pictures is in `tests/acceptance/904/TASTE.json`.
