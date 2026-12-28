# circuit@3's layouts

circuit@3 (#5620) is circuit@2 with a longer state: the same exports, parts, built table, solve, rules and constants,
as `packs/circuit-2.0.0/LAYOUT.md` gives them, and **`circuit.state@3`**, which publishes each node's rms volts as
phasors after circuit.state@2's head. An item's `circuit` is circuit@3's when its program imports `lib:circuit@3` or
links a library that implements it. The library is `packs/circuit-2.0.0/src/circuit.rs` built with `--cfg circuit3`.

## circuit.state@3

From `s`. The head is circuit.state@2's fourteen arrays, in its order, types and counts, then two more, each 8-aligned,
for the table's N nodes and P parts. A piece declares the sixteen first and publishes them by copying the head over
its write region after its calls; a bound value then reads each as `<logic ID>.<name>[<index>]`.

| Array | Type × count | Unit | Holds, at the step solved |
|---|---|---|---|
| `v_re` | f64 × 8N | V | element q × N + j: node j's rms phasor above node 0 in the circuit's frequency group q, its in-phase part |
| `v_im` | f64 × 8N | V | the same element's quadrature part |

Node j's volts are v_j(t) = Σ_q √2 (v_re[qN + j] sin 2π f_q t + v_im[qN + j] cos 2π f_q t), the sum circuit.state@2's
`v` holds at the step's time; a DC group's volts are in `v_re`, with `v_im` 0. Group 0 is 0 Hz while the circuit holds a
DC source, then each AC source's frequency as it stands, in the order `circuit.parts` lists them, each once, at most 8
groups; the groups past the last hold 0. The rms volts between nodes a and b are √(Σ_q |V_a,q − V_b,q|²), which holds
at any step rate: at 100 steps a second on 50 Hz every step falls on a zero crossing, where `v` reads 0.

For 64 nodes and 128 parts the head is 21,504 bytes. The library's own bytes start at `s + 21,504` and run to under
`s + 1 MiB`, as circuit@2's do from `s + 13,312`.

## Its fixtures and planted libraries

circuit@2's ten fixtures, each item writing circuit.state@3's head, and two that read the phasors: `switched`, a 60 W
lamp behind a switch on the 230 V, 50 Hz mains at 100 steps a second, open to step 19 and closed from step 20, and
`two_supplies`, the mains with a lamp beside a 9 V cell across a 90 Ω buzzer, whose phasors fill groups 0 and 1. Its
planted libraries are circuit@2's seven, its kind kit's twins as there, and `instant_volts`, which writes each node's
instantaneous volts as its phasor and fails both.
