# #4378 evidence

- `formulas.png`: the typeset job's SVG for seven formulas. Left is the base's tool (Typst 0.15.1 and mitex, a 28.8 MB WebAssembly module); right is the new tool on deep-math-layout (328,741 bytes). The aligned 100-token formula's top row is no longer clipped. Drawn by headless Chrome from each tool's own `typeset(params)` output.
- `live.png`: frames 0, 15 and 29 of a 30 fps export (`deep-show run`, `export` with `video: {codec: png_seq}`) of a film holding two live formulas `r = \sqrt{\value{k}}`. The top one's k comes from a channel and the bottom one's from a driver, k going 1 → 1000 over 2 s. No typeset job runs. The item fits its formula to its 600 × 120 size, so the formula scales to fit as k gains digits.
