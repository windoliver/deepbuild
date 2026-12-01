# #85 blind redraft, after #1531: an offline Mac waits with no ask and carries on once the network is back

`tests/acceptance/85/hub/network.test.ts` reads #85's "A network you must reconnect is found by trying it": a failed try
makes the stop yours and one shared unblock task in Needs you, closed by the same try every 5 s. #1531 replaces that, and
says so: "With no network, a run or research job waits: its row reads that the Mac is offline and it carries on when the
network is back, with no ask and no attempt spent". The owner ruled on 2026-11-30 that this replaces #85's shared network
task: an offline Mac (a stop the record shows as a server error, with the API host unreachable) raises no ask, and waits,
with no ask and no continue, until a network try of the same host made since the stop succeeds; then it continues once.

Written from issue #1531 (its body), issue #85 (its body), the design sections both link (`docs/technical-design.md`: An
ask, and your answer getting back, with **Tasks close themselves.** and **A network you must reconnect is found by trying
it.**; How it installs; States people see; One event log, with tables built from it; The done loop; Decided),
`tests/acceptance/85/hub/` and base `774f8c737`, read only to learn how to drive the hub. Its writer never saw an
implementation of #1531.

## The tests replaced

| Original (`85/hub/network.test.ts` ›) | Criterion | Why no program meeting #1531's rule can pass it |
|---|---|---|
| shares one task across sessions in different folders, and a real connection closes it and resumes each without you typing | `#85.0fa0b6d4` | it waits for each stop to be made `owner: you` and for one task in Needs you (`theOneTask`), then for that task's `ask.moot` (`network_reached`) and a `session.continued` whose `because` is `task_closed` naming it. An offline Mac raises no ask, so there's no task to find, close or name |
| raises no task for a stop stamped over 10 minutes old on a closed port, while a fresh stop on it does | `#85.0fa0b6d4` | its second half requires the fresh stop on the closed port to raise the task (`theOneTask`) |
| shows what's missing on the card while the port stays closed, and stays open | `#85.0fa0b6d4` | it reads the task's card in Needs you; with no ask there is no card |
| still closes an open task and resumes its sessions after a hub restart | `#85.0fa0b6d4` | it requires the task open after the restart, then its `ask.moot` and resumes because it closed |
| tries HTTPS_PROXY over ANTHROPIC_BASE_URL | `#85.0fa0b6d4` | it proves the proxy was tried by the task it raises, and closes that task |

Two tests still hold as they are, and the redraft carries them over, since a swap is by file: "with the port listening at
the stop leaves it to the service: one automatic continue and no task", and "doesn't try the host for a stop stamped over
10 minutes old, while a fresh stop does". Their assertions and values are the original's; only their waits changed (How
the tests wait). The second now reads "no try for the old stop" as one connection in all once the fresh stop's continue
lands, where the original read no connection after a fixed 7 s.

## What changed, and what didn't

| | In #85's test | In the redraft |
|---|---|---|
| A stop on an unreachable host | each stop `owner: you`, one task in Needs you, the same `cause` (`timed_out`) and `signature` in every session | no ask that names the stopped sessions, the host or the network (`ask.created`), nothing about it in Needs you (`inbox.read`), and each session's row reads offline. `owner`, `cause` and `signature` aren't asserted: they existed to make the one shared task, and an implementation may carry "offline" in the cause |
| While the port stays closed | the task stays open, the card shows what's missing, no continue, the waiter waits | the row keeps reading offline, no ask, no continue, the waiter waits |
| When the port opens | the first try within 7 s; the task's `ask.moot`, `because: network_reached`, naming the host; each session resumes `because: task_closed` within 30 s of the first accepted connection | the first try within 7 s; each session's one `session.continued` within 30 s of the first accepted connection. Its `because` isn't asserted: the rule names none |
| After it | no try again, the try carries nothing, each continues once, nothing typed, Needs you empty | the same |
| A stop over 10 minutes old on a closed port | not made yours, no task, no continue, `cause` `timed_out` on its row; a fresh stop raises the task | the same for the old stop; a fresh stop waits offline with no ask, and neither continues |
| The hub restart | the task open after it, closed by the reopened port | no continue after it while the port stays closed, no ask, and each continues once when it opens |
| The proxy | the closed proxy raises the task; the moot names the proxy | the closed proxy keeps the stop waiting offline (the base URL listens, so a try of it would continue at once); the base URL is never tried; each continues once when the proxy opens |
| New: `#1531.d143aa65` | | a stop stamped 9 minutes ago on a closed port, held closed until the stop is over 10 minutes old: the row reads offline, no ask, no continue, and the attempt count at the network's return equals the count at the stop; then it continues once and the count is still unchanged |
| New: the planted twin | | the same scenario with a flow that spends an attempt while offline fails, naming the count |
| `helpers.ts` | | imported from `../85/hub/helpers.ts`, unchanged |

## How #1531's words were read

- **"The session's row reads offline"**: the session's row in `rows.read` (the list's row, #1463) or in `sessions.read`
  contains the word "offline", in any case. Which field carries it isn't required.
- **"No ask is raised"**: no `ask.created` whose data names a stopped session or the host tried, or speaks of the
  network, being offline or reconnecting, and no open `inbox.read` row that does. An ask unrelated to the stop, such as
  one of #1531's own doctor items, doesn't fail these tests.
- **"Mid-run" and "off for 10 minutes"**: the stop is stamped 9 minutes before it reaches the hub, so it's under the 10
  minutes #85 keeps for a stop to be tried, and the port stays closed until the stop is over 10 minutes old by its stamp.
  The real clock runs about 75 s of it.
- **"Its attempt count"**: the session's turns that ended failed, its `agent.stop` events with `outcome: failed` (a
  normal `Stop` records `finished`). Each turn DeepBuild starts while the host is unreachable fails on it and spends one. The Claude Code stand-in
  acts on every wake as Claude Code does: a wake's turn ends in `StopFailure` `server_error` while the port is closed, and
  in a normal `Stop` once it's open.
- **"A planted flow that spends attempts while offline"**: planted at the test's side around the real hub, as
  `85/hub/cutoff.test.ts` plants its wrong programs: a continue delivered into the session while the port is closed, whose
  turn fails on it. No product code is needed; the original suite has no plant of its own to keep.
- **The 5 s cadence and the 30 s resume** are #85's values, which #1531 doesn't change: the try every 5 s is now what the
  wait reads, and "resume within 30 s of its check passing" is read as within 30 s of the first try that reaches the host.

## How the tests wait

The test waits for events, not for time to pass (the wait ratchet, `scripts/wait-ratchet.mjs`). Each wait is a poll
through `../85/hub/helpers.ts`'s `until`, which returns nothing at its bound, and the test then fails.

- **Ended on an event.** A turn's end waits for its `agent.stop` in the record, before a waiter starts or a stand-in's
  turn moves on. A stop's settling waits until each stopped session's row reads offline or an ask about it is raised,
  whichever comes first (`settledOffline`). The old stop's try waits until the fresh stop's continue lands: a hub that
  tried the old stop would have connected first, so one connection means no try for it. "It continues once" in the
  10-minute test waits until the continue's turn has ended normally, then reads the count twice around a `rows.read`,
  which waits behind every hook and the state pass, and requires the two reads to agree.
- **#85's values as bounds** (marked `// deadline:`): the first try within 7 s of the port opening (`firstTry`, and the
  restart test's own wait), and each session's continue within 30 s of the first accepted connection
  (`allContinuedOnce`). A wait that reaches its bound fails the test. No assertion reads a clock difference.
- **Ended by real time** (marked `// deadline:`), because nothing marks their end. A refused try on a closed port leaves
  no trace to count, and a host reached, or a continue given, is never followed by an event to count. Each window ends
  early on the thing it guards against: a continue, an ask, a wake or a further connection.
  - Test 1: one try's span (7 s) with the port closed, and one more after the host is reached.
  - The listening-port test: 7 s after its one continue.
  - The closed-port test: two tries and a second (11 s).
  - The restart test: one try and a second after the restart, and 7 s after the continues.
  - The 10-minute test: until the stop is over 10 minutes old by its stamp, since the hub records no reading of a
    stop's age.

- **Before the home is removed** (`quietBeforeEnd`, marked `// deadline:`): each test where a session continues waits
  for a stop after its last continue (bounded at 15 s, since no turn may start). It then stops the hub, ends the
  stand-ins and waits for the hub and every process it started to exit, stopping any left by its PID. This stops a turn
  the continue started from writing into the home while `withHub` removes it.

## Files

- `network.test.ts`: `#85.0fa0b6d4`, 7 tests; `#1531.d143aa65`, 2 tests.
- `BASE-FAILURE.txt`: the run on base `774f8c737`, which still raises the network task.
- `lane.json`: alone, in the slow list.
