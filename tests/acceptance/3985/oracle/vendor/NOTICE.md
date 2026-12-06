# Upstream file in this folder

Copied unchanged from gschup/ggrs at the commit the oracle page for #3985 pins, under the path it has upstream. The
upstream project is dual-licensed MIT or Apache-2.0 (its `LICENSE`, `LICENSE-MIT` and `LICENSE-APACHE` at that
commit); the file carries no header of its own. No code from it is ported: the tests here only read its test cases
and restate them in this project's terms. No GPL code is involved.

| Folder | Project | Commit | License | Upstream |
|---|---|---|---|---|
| `ggrs-d8e2cf1e16/` | gschup/ggrs | `d8e2cf1e16abe5c761ee6b01bab2888084c5e74c` | MIT OR Apache-2.0 | https://github.com/gschup/ggrs/tree/d8e2cf1e16abe5c761ee6b01bab2888084c5e74c |

The file, and how the tests use it:

- `tests/test_p2p_session.rs`
  (https://github.com/gschup/ggrs/blob/d8e2cf1e16abe5c761ee6b01bab2888084c5e74c/tests/test_p2p_session.rs,
  SHA-256 `71d29a51247db216408bf7f88b637fc013f69970b9456796fca2831e509bc425`): its `test_advance_frame_p2p_sessions`,
  `test_game_state_converges` and `test_lockstep_recovers_after_repeated_stalls` are ported into
  `../p2p-session.test.ts`, which doesn't read it. It needs `tests/stubs.rs` at the same commit to build upstream;
  that file is not vendored, since no test here runs upstream code.
