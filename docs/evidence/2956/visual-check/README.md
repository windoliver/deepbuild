# #2956 visual check: main 4743e9592 against the PR head 8248c4d7d

Run on the MacBook Pro (Mac18,1, M6, 32 GB), 2026-11-30 07:08–07:10Z, from two full fresh GitHub clones with their own
targets, through `tests/acceptance/2494` unchanged: a real hub, `deep show` of the suite's `fixtures/sliding-box.json`,
and the real deep-app window (`deep-app --canvas`, the canvas-fixture build) at 480 × 360 points, captured at 2×.
8248c4d7d is the PR's end merge: main 4743e9592 merged into the PR. Main later moved to 32f181d72, which changes no
file under `crates/`, so nothing drawn changes.

The screen was unlocked with Finder in front at every 0.5 s sample (98 on main, 97 on the head), so the window was
never covered by a Claude window. The PNGs were copied from the suite's capture folder while it ran.

- `main-frame-271-slot.png`, `head-frame-271-slot.png`: the GPU-layer slot's frame the 9 s capture asked for.
- `main-frame-390-window.png`, `head-frame-390-window.png`: the window at 13 s (main 13008 ms, head 13025 ms).
- `before-after.png`: the four side by side.

All three pairs are pixel-identical (960 × 720, 0 differing pixels). The change draws nothing differently: it adds the
Mac18,1 to the reference lists, and no render code moves.

On both sides the suite passes 2 of 3: AC2 takes no window capture at 9 s, though the app draws every frame (420)
and paints that frame's slot. Main 4743e9592 fails the same way in three runs (05:50Z, 07:01Z, 07:08Z), so it is
main's, listed and not proven.
