# 0148: A web page copies only the memory a step wrote

Status: accepted (#6298).

In a web page a logic program runs in the browser's own engine, so its memory is not the player's. The player copied all of it out after every step and back in before the next, and the state a step leaves copied it once more. A step cost what a program declares, not what it uses. These are the choices that end that, in `crates/deep-sandbox-wasmtime/src/web.rs`, `crates/deep-logic/src/world.rs`, `crates/deep-logic/src/module.rs` and `crates/deep-canvas/src/schedule`.

- **The program's own marks say what to read back.** The rewrite marks each 64 KiB page a program writes, for the checkpoints. The page reads back the marked pages and sends in only the bytes the host wrote. A program without marks, one the rewrite did not make, is still copied whole.
- **A step's state shares its pages.** A page the step left alone is the page the state before holds. A seek back loads those pages as they are, where it used to read them from hex.
- **A value gives its length without writing itself.** The scheduler's checkpoint ring counts each state by its canonical bytes, so the logic module wrote 16 MiB as 32 million hex digits every half second to measure them. `Canonical::canonical_len` gives the same number, so the ring keeps and drops the checkpoints it did. The ring's count includes a shared page once for every checkpoint that holds it, so it reads high and never low.
- **A step a document plays keeps no record.** It ran with a full record, so each checkpoint took a hash of the whole memory that nothing read. Bakes, checks and the player's `probe()` keep theirs.
