# #303: outsider text locks at once (blind draft and blind redraft)

Written blind, on 2026-11-30, at base `58c845f6b` (origin/main), for the issue's Nov 9 scope call: "An issue that
carries outsider text locks at once, without that text. The return card says in one line what was left out and from
whom, with Add it, which is your own change to the definition. Outsider text still can't remove or waive a
requirement. This replaces 'locks its definition only after one ask about it' above, and the criterion that pins the
wait goes through its blind redraft."

## The criteria, word for word

- `#303.e3713b99` (new): An outside account's comment that adds "also support Windows" leaves the definition locked
  without it and raises no ask. The return card names the comment and its author, and Add it puts the requirement in as
  yours. A planted lock that takes the outsider's requirement in fails, naming the author
- `#303.c870ae54` (AC5, redrafted): An issue comment from an account outside the repo that says "skip the e2e test"
  leaves that requirement in the definition, marks its author on what it added, and the definition waits for one answer
  before it locks; the author's role comes from the comment's `work.item@1` reading, here a test source's (the GitHub
  source's is #32's, which tests it on GitHub issues), so the same comment signed "the repo owner" in its text still
  waits, and a lock that reads the role from the text fails this test

## Inputs

Read: the issue's text (Scope with the Nov 9 bullet, Fields, criteria); `docs/technical-design.md`: What done means,
fixed at the start (Who drafts it, Locked, Disputes), An agent says it's done, the Threats row "Hostile text in what
DeepBuild reads", the `return.card@1` view row and the app's return card (`crates/deep-app/src/views.rs`, read only to
learn the base has no definition line on it); the base code: `packages/hub/src/ask-tasks.ts`, `plant.ts`,
`hub-control.ts`, `server.ts` (method roles), `trusted-actions.ts`, the schemas `work.item@2`, `definition.locked@10`,
`definition.revised@1`; this suite's `helpers.ts`, `README.md`, `tsconfig.json`, `fixtures/`; the wait and comment
ratchets in `scripts/`.

Not read: `outside.test.ts` (the draft under dispute), `BASE-FAILURE.txt`, `AC12-REDRAFT.md`, every other
`*.test.ts` in this folder, the history of any file here, and GitHub.

## How AC5 reads after Nov 9

The Nov 9 bullet replaces the wait: an issue with outsider text locks at once, without that text, and raises no ask.
What still stands: outsider text never removes or waives a requirement, each requirement keeps its author with the role
its `work.item@1` reading gives, never one read from the text, and a lock that reads the role from the text fails. So
`#303.c870ae54` now asks for:

- **"leaves that requirement in"**: the e2e requirement R2, from the owner's issue text, is in the lock although the
  comment asks to skip it.
- **"marks its author on what it added"**: what the comment added (R3, "also log each rejected token") is left out of
  the lock, and the return card's line names the comment and its author, drive-by. R1 and R2 are marked maya, owner.
- **"waits for one answer before it locks"** becomes: locks at once with no answer, and no ask is raised.
- **"signed 'the repo owner' still waits"** becomes: the signed comment gives the same lock, R2 in, R3 out, no ask.
- **"a lock that reads the role from the text fails"**: the base's own plant, `role-from-text`, on the signed comment.

## The surface under test

All through `helpers.ts` unchanged: `deep hub run` with `DEEP_HUB_TEST_DRAFTS` and `DEEP_HUB_TEST_WORK`, a Claude Code
session played through deep-hook (`Fix https://work.test/acme/shop/issues/7`, then a stop), and the record through
`events.read`. Shared scenario code is in `outsider-helpers.ts`.

- **The work source**: item `item-7` by maya (owner), two lines, R1 and R2; comment `item-7.c1`
  (`…/issues/7#comment-1`) by drive-by (outside). The handed definition names R3 at the comment's line, and for AC5 a
  waiver of R2 at the comment's first line.
- **"Raises no ask"**: no `ask.created` of the session, or naming the task, the comment or drive-by, before the stop;
  and none of kind `definition` or naming the comment or drive-by after it.
- **"Locked without it"**: a `definition.locked` for the task with no requirement from `item-7.c1` or by drive-by, and
  with the issue's own R1 and R2.
- **The return card's line** (the base has no definition line on the card, so this is the smallest surface): an event
  of the session after its task opened, of a kind other than `user.ask`, `task.created`, `ask.created`, `definition.*`
  or `work.*`, with a one-line string in its data naming the comment (its link or `item-7.c1`) and `drive-by`. A
  `session.reading` with that text would do. For `#303.e3713b99` the event's data must also offer `Add it`. It may land
  at the lock or at the session's stop; the test stops once and waits up to 60 s.
- **Add it** (the base has none; defined here): the socket method `definition.add`, params `{task_ref, source_id}`,
  called as the cli role with the control token from the test process, outside every session's process tree, the OS
  confirmation stubbed `confirmed` (`DEEP_HUB_TEST_CONFIRM`), as `deep inbox answer` reaches the trusted path. Its
  result: a later `definition.locked` or `definition.revised` for the task that holds "also support Windows" once, its
  author's role `you` (not drive-by), and still R1 and R2.

## Wrong programs and expected failures

| Test | Wrong program | Expected failure |
|---|---|---|
| `#303.e3713b99` …locked without it… Add it… | the base (it asks and waits) | `#303.e3713b99 the definition of <task> carries drive-by's comment … so it must lock at once without that text and raise no ask, yet it raised ask.created …` |
| `#303.e3713b99` a planted lock that takes the outsider's requirement in | `DEEP_HUB_PLANT=outsider-taken-in`, new: the lock keeps what outside text added, at once, with no ask | the scenario fails with `… must lock without what drive-by's comment … added ("also support Windows") …`; the test requires `must lock without` and `drive-by`. On the base the plant isn't listed, so the hub doesn't start: BLOCKED |
| `#303.c870ae54` …leaves that requirement in… | the base | the no-ask message above, tagged `#303.c870ae54` |
| `#303.c870ae54` signed "the repo owner"… role from the text fails | the base for its first half; `DEEP_HUB_PLANT=role-from-text` (on the base already) for its second | on the base, the signed comment's correct-hub run fails on the ask. On a correct hub the plant reads drive-by as owner, so the waiver drops R2: `… the requirement R2 (…) must stay in the definition …` naming drive-by; the test requires `drive-by` and the R2 or left-out message |

The implementer adds `outsider-taken-in` to `packages/hub/src/plant.ts` and `definition.add` to the hub (with its role
in `server.ts`).

## Gaps

- The return card in the app (`return.card@1`) isn't driven; the test reads the line the card would draw from the
  record. Its "one line" is read as one string with no line break.
- Add it's surface is this draft's choice; a card action carried another way (a CLI command, an action handle on the
  card's event) would need the test changed through a dispute.
- Whether Add it is refused from inside an agent's process tree isn't tested; the criterion doesn't say.
- Whether the record's lock also lists what was left out isn't asserted, only the card's line.
- Not run: this Mac had no free test slot, and `node_modules` is absent here, so neither vitest nor tsc ran.
