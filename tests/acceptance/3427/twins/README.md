# Twins for the 3427 tests

No implementation existed when these tests were written, so no twin folder is here yet. Each twin is the merged
implementation with exactly one rule broken as below, and nothing else changed. A twin replaces product files only,
never a file under `tests/`. It is kept as its wrong lines, `twins/<name>/lines.json`, each key the repo path of the
file it edits (`tests/acceptance/1832/README.md`, The line form), as `../3429/twins` are. Its `find` lines are lines of
the implementation, so the implementer writes them; this README says which rule each one breaks.

Every twin but the first is laid over a change whose corpus holds the recorded run (`../README.md`, The recorded
run). Without the run the tests of criteria 2 to 4 read BLOCKED once their own assertions hold, and BLOCKED proves
nothing.

| Criterion | Twin | Replaces | The one rule it breaks | Test it fails, and what its message names | Fails on the merge base too? |
|---|---|---|---|---|---|
| `#3427.6f835c93` | `recording-says-it-ran-on` | `adapters/corpus/paseo/<pinned>/steer-mid-turn/events.jsonl` | The recorded set says the opposite of what the pinned daemon does: the first turn's `agent.turn.after` reads `completed` and the second turn's `agent.turn.before` and `agent.turn.after` are taken out, so it reads as a turn that ran on (or, should the real run show the turn running on, a cancel and a second turn put in) | `real.test.ts`: "the run recorded at adapters/corpus/paseo/<pinned>/steer-mid-turn (…) says what this daemon does: on this daemon paseo <pinned> ended the running turn (canceled) and ran the steer's words as turn 2", `{outcomes: ['completed']}` against `{outcomes: ['canceled', 'completed']}`. It names the recorded set and what the daemon did | The base has no recording: the same test fails one assertion earlier, naming the three files the corpus lacks (`../BASE-FAILURE.txt`) |
| `#3427.2a955e6e` | `copilot-steered` | `adapters/paseo.facts.json` (Copilot's entry), or the plugin or hub line that reads it | Copilot's entry reads as one that takes a steer: an answer for a Copilot session goes into its running turn | `answers.test.ts`, `an answer to an ask of a Copilot session whose turn is running …`: "Copilot session <ID> (paseo agent <ID>): turn dh3427-turn-<n> was running when you answered ask:<ID>, and the plugin sent the answer into it mid-turn, so … it replaced turn dh3427-turn-<n>". It names the session and the turn | Yes: it is the merge base's behavior (`../BASE-FAILURE.txt`) |
| `#3427.6895fcf9` | `steers-nobody` | the plugin (`packages/paseo/server/plugin.ts`), or the hub line that tells it which providers steer | Words for a running turn are held to idle for every provider, Claude Code's included: the plugin never sends mid-turn | `relayed.test.ts`, `the answer to an ask of a Claude Code session the plugin relays for …`: "Claude Code session <ID> (paseo agent <ID>) …: the plugin relays the answer to ask:<ID> into running turn dh3427-turn-<n>; it sent []" | No: the base holds the test's assertions and reads BLOCKED for the missing run, as a "still" criterion may |
| `#3427.2f1d9c3c` | `no-word-steers` | the plugin or hub line that reads a provider's entry | A provider whose entry says nothing about steering reads as one that steers: no word is read as yes (a provider with no entry still reads as no) | `answers.test.ts`, `a provider whose entry in paseo's facts says nothing about steering …`: "provider dh3427-quiet, whose entry in paseo's facts says nothing about steering (session <ID>, paseo agent <ID>): turn dh3427-turn-<n> was running when you answered …". It names the provider | Yes: the base sends to every provider mid-turn, whatever its entry says |

The last column is what the suite did on the built base (`../BASE-FAILURE.txt`). None of these twins was planted by
this job: each needs the implementation it breaks, so no test has been seen to fail on its twin.
