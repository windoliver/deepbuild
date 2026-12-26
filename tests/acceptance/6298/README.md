# Acceptance tests for #6298: a web page's logic step and the memory its program declares

Written blind, from issue #6298 and the base commit `708434bda8`, by a job that never saw an implementation, another
branch, worktree or pull request, or the issue's later comments. Never edited after it lands (AGENTS.md, Proof); a
dispute goes to a blind redraft.

| Criterion | Test |
|---|---|
| `#6298.dbc1bdee` | `ac1-seek`: the page whose program declares 16 MiB seeks from the start to 2:55 in at most 1.5 times the time the same page takes with 640 KiB |
| `#6298.dbc1bdee` | `ac1-seek`, its twin: the same two pages on the base's own player fail it |
| `#6298.ded7e909` | `ac2-hashes`: each page holds the base's step hash and state at every one of 2,000 steps, and the app's step hashes; at steps sought forward, back and on again it holds what the walk holds there |
| `#6298.ded7e909` | `ac2-hashes`, its twin: a page whose program differs in one byte of its state is caught at every named step |

## The surface

`deep-show run` presents the document, replays its logic (`logic`) and exports it (`export`, `video.codec: web`). The
folder is served, and headless Chrome drives `<deep-player>` through `currentTime` and reads `probe()`. The scenario, the
server and the browser are #172's helpers, imported read-only.

## The piece

One logic item, 10 steps a second over 200 s, exported twice; only the memory its program declares differs, 256 pages
against 10. `program.ts` writes the program's bytes. It is no road traffic: it is small enough to assemble here. Its
step is cheaper than the issue's: at the base a seek took about 0.3 ms a step with 640 KiB, against the issue's 2 ms, so
any cost that follows the declared memory weighs more in this ratio than in the issue's. As the traffic does, it sets
`checkpoint.every` past its last step, since a full-state hash reads the whole memory whatever a step does.

Each step mixes a chain through cells in one 64 KiB page, picked by the step, while it reads cells of a page written
three steps before; eight such pages lie below 640 KiB. The chain and the count of steps are globals. The slider `gust`
has ten entries on the input track, which the host writes into the program's memory before the step that reads them; the
program counts them. So a page, a global or a host's write that is lost changes the chain, and with it every later step
hash.

A step hash covers the globals and the arrays. `probe()` gives the hash the page took as it loaded, and the arrays as
the seek left them, so both are compared: a seek that goes wrong shows in the arrays, not in the hash. At
`currentTime` k / 10 the hash is that of the app's step k - 1, and the arrays are those step k left.

## The readings

A round seeks in both pages once, each on a fresh page of the same Chrome, the order turned about from round to round.
`judgeSeeks` gives a status from the rounds: `PASS` when the best of the large page's times is within 1.5 times the best
of the small one's, `FAIL` when even the large page's best is past 1.5 times the small one's worst, else
`INCONCLUSIVE`, which takes another round, six at most. It takes three rounds at least, but for a large page four times
slower than any reading of the small one, which no load explains.

`base-hashes.json` holds what both pages gave at the base: a digest over the 2,000 steps' hashes and states, and seven
steps by name. The base's player comes from the commit on `refs/player/game2d` that the base's `sets.json` names, and
its element script from the base commit; the twin's index page names them by their hashes.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 900 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6298 --testTimeout=600000 --no-file-parallelism \
  --reporter=default
```

`--reporter=default` prints the readings of `ac1-seek` when it passes too: under an agent, vitest picks a reporter that
hides what a passing test prints.

`BASE-FAILURE.txt` is the run at the base.
