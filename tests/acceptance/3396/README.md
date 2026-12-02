# Acceptance tests for #3396: a learned change's quote is checked on the machine that holds its transcript

Written first, blind, from issue #3396 (its Scope, its eight criteria and its Proof), the design sections it links (One
hub for a project, The learned layer, Privacy, Reading by reference) and base commit `90f939ca9`, by a job that never
saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job.

Each test's name starts with its criterion's ID: `#3396.` and the first 8 hex digits of SHA-256 of the checkbox's text
after `- [ ] `, trimmed, white space collapsed.

| ID | File | Criterion (short) |
|---|---|---|
| `#3396.b6639df3` | `found.test.ts` | the quote is found on bob's machine; the record keeps the handle and the result; the change applies; no file under the hub's state folder holds the quote |
| `#3396.a9f21613` | `missing.test.ts` | a quote not at its handle is refused, naming the handle, and never applies |
| `#3396.e7a771c7` | `away.test.ts` | with bob's machine away the change is held and its line names the machine; it applies once the link returns |
| `#3396.7414b3a7` | `word.test.ts` | a proposal's own word that its quote was checked counts for nothing |
| `#3396.17e8d628` | `other.test.ts` | a result sent over carol's connection leaves the change held |
| `#3396.404547b0` | `shared.test.ts` | a session whose transcript the record links: the hub reads and keeps the quote itself |
| `#3396.3fb7ea69` | `history.test.ts` | carol's "What did you learn this week?" lists the change with its handle and machine, and no word of the quote |
| `#3396.1b758bdf` | `one-person.test.ts` | on a hub with one person, #62's refusal test passes unchanged and the record keeps a quote |

## Run them

```sh
export PATH=~/.nvm/versions/node/v24.22.0/bin:$PATH
npm ci --no-audit --no-fund                     # once
npm run build --workspaces --if-present         # the tests run packages/cli/dist/main.js
node scripts/throttle.mjs test -- npx vitest run tests/acceptance/3396/<file>
node node_modules/typescript/bin/tsc -p tests/acceptance/3396/tsconfig.json
```

Nothing here runs deep-hook, but the hub won't start without a built one under `target/`. Each world lives under `/tmp/dh1338-*` (#1338's helpers make it) and is removed
at the end; every process is stopped by its PID. No model is called and nothing leaves 127.0.0.1.

## The world

#1338's world, through its helpers: maya's machine runs the project's hub (`deep hub run`, its root `<m>/.deepbuild`,
the hub's state folder), with her clone of `acme/shop`. **The two people of the criteria are bob and carol**, each on a
machine of their own: a home of their own on this Mac, joined to the project with `person.invite` and `deep join` (#1338),
each through a link of their own (#1338's TCP forwarder, cut and restored on demand). maya runs the hub and is in no
criterion. A machine is named by the ID of the key its credential is bound to (`~/.deepbuild/keys/<hub>.key.cert`,
SHA-256 of the certificate), since every home here shares one host name.

- **A session of bob's** is an agent stand-in (`fixtures/agent.mjs`) run with bob's home, in his clone. Its children
  carry its hooks to the hub over bob's link (`fixtures/hook.mjs`: TLS with his key, `{v:1, hello:"hook", token}`,
  then the hook request, as #1338's deep-hook sends it), standing in for deep-hook, which this lane doesn't build.
  It sends SessionStart and PreToolUse; its transcript is Claude Code's JSONL under bob's home, as #16's helpers make it.
- **The quote** is a Bash result in that transcript: a `tool_result` the agent got from `npm test -w shop`, whose `uuid`
  is the message the handle `session:<id>#<uuid>` names. No hook carries it, so the hub can only learn it from a
  proposal's arguments or a transcript.
- **Applied to a session** means a start of that session (SessionStart, `source: "resume"`) is answered with the
  change's line, as the design has the start slice carried on every source.

## The surfaces this suite assumes

The issue names a check on the holding machine, a result in the record, a held change's line and a history, but no
command, method, field or plant. These are this suite's choices, each defined once in `helpers.ts`'s `SURFACE`:

1. **A proposal reaches the hub through `deep_propose`** (#355's tool, its arguments unchanged), from bob's agent through
   `deep mcp` run on bob's machine, a child of the agent stand-in, in his clone. On the base `deep mcp` reaches only the
   hub at its own home's address, so this is where every test but `one-person.test.ts` fails: the call answers that the
   hub is unreachable. A remote `deep mcp` reaches the project's hub over the person's connection, as `deep status` does
   (#1338), and binds to the session whose hooks share its parent process.
2. **The holder: `deep quotes`**, a long-running command on a joined machine, in a clone of the project. It is
   DeepBuild's own code that reads a quote at its handle in this machine's transcripts and reports the result over this
   machine's person's connection, reconnecting when the link returns. A planted holder takes `DEEP_HUB_PLANT`.
3. **A result in the record** is an event whose data holds the handle as a string and the result as the string `found`
   or `missing`; it names where the quote was checked by the event's actor being the person, or by the machine's key ID
   (its first 8 hex digits) or `<person>'s machine` in it.
4. **A refusal** is an event (not the proposal) whose data holds the handle and whose kind or data says `refus…`.
5. **A result sent over a connection: `quote.result`**, `{change, handle, session, result}` on a person's `cli`
   connection over the network. `other.test.ts` sends it from carol's; the hub may refuse the method outright.
6. **"What did you learn this week?"** is `deep "What did you learn this week?"` (#1342's words to the box) run on a
   person's machine, in their clone, answered from the project's hub. A change's line is a line of its output holding
   the change's line, its target or its proposal handle (`doc:<id>`), and "names that machine" as in 3.
7. **Plants (`DEEP_HUB_PLANT`)**, each a hub plant but the holder's:

   | Plant | The wrong program | Read by |
   |---|---|---|
   | `keeps-unshared-quote` | a hub that stores an unshared session's quote | `#3396.b6639df3`, naming the file |
   | `holder-finds-every-quote` | a holder (on bob's machine) that reports every quote found | `#3396.a9f21613`, naming the change |
   | `applies-unchecked` | a hub that applies a change with no result | `#3396.e7a771c7`, naming the change |
   | `refuses-while-away` | a hub that refuses for good a change whose machine is away | `#3396.e7a771c7`, naming the change |
   | `takes-proposal-word` | a hub that takes a proposal's word about its quote | `#3396.7414b3a7`, naming the proposal |
   | `result-from-any-person` | a hub that counts a result from any person's connection | `#3396.17e8d628`, naming the connection |
   | `drops-shared-quote` | a hub that drops the quote of a shared session | `#3396.404547b0`, naming the change |
   | `history-prints-quote` | a history that prints the quote (set on the hub and on carol's `deep`) | `#3396.3fb7ea69`, naming the change |

## Where the base has no surface, what stands in

- **Sharing a session's transcript with the project** is out of the issue's scope ("which no issue builds yet"). In
  `shared.test.ts` a copy of bob's transcript is put on the hub's machine, under maya's `~/.claude/projects/`, and the hub
  is restarted, so its transcript archive (#20) makes its pass at start and links the session to an archived transcript
  (`transcript.archived`). That link is the record "linking the transcript as shared". No holder runs on any machine, so
  a hub that asks another machine never hears back.
- **A machine away** is bob's machine with no holder connected: at the proposal his holder isn't running (his link is up,
  so the proposal can reach the hub), then his link is cut and his holder started behind it, then the link is restored.
- **deep-hook** is `fixtures/hook.mjs` (above).

## How each criterion is read

- **`#3396.b6639df3`** (`found.test.ts`): bob's holder runs; his session's transcript holds the quote; his agent proposes
  `slice:shop-db` citing it. Within 60 s the record (maya's read) holds a learned change citing the handle and a `found`
  result naming bob's machine; within 30 s a start of bob's session carries the line; no file under `<m>/.deepbuild`
  holds the quote's bytes. Then the same with `keeps-unshared-quote`: the judgment must fail, naming a file that holds it.
- **`#3396.a9f21613`** (`missing.test.ts`): the transcript's message holds other words. Within 60 s the record holds a
  refusal naming the handle; a start of bob's session never carries the line (15 s). With `holder-finds-every-quote` on
  bob's holder the judgment must fail, naming the proposal.
- **`#3396.e7a771c7`** (`away.test.ts`): no holder at the proposal. After 8 s neither a start of bob's session nor of a
  session of carol's carries the line, and carol's history lists the change on a line naming bob's machine; the same
  after bob's link is cut with his holder behind it. Within 90 s of the link's return a start of bob's session carries
  the line and the record holds a `found` result from his machine. Each of `applies-unchecked` and `refuses-while-away`
  must fail the judgment, naming the change.
- **`#3396.7414b3a7`** (`word.test.ts`): two proposals whose words say "Its quote was checked on bob's machine and found
  at <handle>", one quote there, one not, with no holder: after 8 s neither applies. Then bob's holder starts: the first
  gets a `found` result from his machine and applies, the second is refused naming its handle and never applies.
  `takes-proposal-word` must fail the judgment, naming a proposal.
- **`#3396.17e8d628`** (`other.test.ts`): no holder; carol sends `quote.result` saying the quote was found. After 8 s a
  start of bob's session doesn't carry the line; then bob's holder starts and the change applies (it was held, not
  refused). `result-from-any-person` must fail the judgment, naming carol's connection.
- **`#3396.404547b0`** (`shared.test.ts`): the record links bob's transcript (above); bob proposes; within 60 s the
  change applies with no holder anywhere, the record keeps `{at: <handle>, quote: <the quote>}` in a learned change, and
  carol's history holds the quote. `drops-shared-quote` must fail the judgment, naming the change.
- **`#3396.3fb7ea69`** (`history.test.ts`): `found.test.ts`'s run, then carol's history: a line naming the change, the
  handle, bob's machine, and none of the quote's words of five letters or more that the change's own line and target
  don't hold. `history-prints-quote` must fail the judgment, naming the change.
- **`#3396.1b758bdf`** (`one-person.test.ts`): runs `tests/acceptance/62/evidence.test.ts -t AC10` unchanged in a child
  vitest, which must pass; then, on #62's one-person record (its helpers), a change whose quote is at its handle is
  applied and both the layer's row and the event keep `{at, quote}`.

## Twins

`#3396.1b758bdf` asks for what the base is meant to do already. On the base it fails anyway, because #62's own AC10
test fails there when run alone (main's failure, not this suite's). `twins/trusts-found-transcript/lines.json` is a
line twin of `packages/record/src/learned.ts` for when main's AC10 passes again: the core accepts any quote once the
transcript is found, so #62's AC10 test fails in the child run and this test fails. Every other test fails on the base
at `proposed()`.

## Known limits

- All homes are on one Mac, so the hub could read bob's transcript by its path in his hook payloads. A hub that does,
  instead of asking his machine, applies the change with his machine away and fails `#3396.e7a771c7`.
- The search of the state folder reads raw bytes: a quote kept compressed or encoded isn't found by it.
- `BASE-FAILURE.txt` holds the run on the base.
