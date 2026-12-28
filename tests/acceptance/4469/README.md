# Acceptance tests for #4469: single-use invites, revocation that closes live connections, channel threads across restarts

Written blind, by a job that saw only issue #4469, the design sections it links (One hub for a project shared by
several people; Socket roles and contract versions) and base commit `b9f09a6bf`. No implementation existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## Run them

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook
JAVA=<java 11+> TLA2TOOLS=<tla2tools.jar> scripts/lease node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/4469
node node_modules/typescript/bin/tsc -p tests/acceptance/4469/tsconfig.json
```

Run from the checkout's root with Node 24.22 on macOS. The folder runs alone (`lane.json`): `restart.test.ts` opens
#65's world (real hub, `deep install` of the chat channel in the platform sandbox, its provider stand-in on 127.0.0.1)
and `revoke.test.ts` opens #1338's (a hub with its network listener and a second machine joined by `deep join`). Every
hub runs under a temp home; processes are stopped by PID. AC1 is `BLOCKED` without `JAVA` and `TLA2TOOLS`.

## Criteria

| ID | Criterion | Test | Wrong program it fails on |
|----|-----------|------|---------------------------|
| `#4469.7093c578` AC1 | `MultiDeviceAndChannels.tla` passes with 0 violations | `model.test.ts`: TLC on `formal/tla/MultiDeviceAndChannels.tla` with its `.cfg`; each of `SingleUseInviteAtomic`, `ImmediateRevocationDisconnect`, `NoDuplicateChannelSendOnRestart` defined and checked; "No error has been found", exit 0 | the base, where the model doesn't exist |
| `#4469.5a95e8a0` AC2 | two concurrent `redeem()` of one invite succeed at most once; a planted unlocked `people.json` redeem fails | `redeem.test.ts`: two processes, each with its own `new People(root)` on one hub root, redeem the same 60 invites, call for call, at the same wall-clock instants (25 ms apart). Each invite must be redeemed exactly once. The same race against `fixtures/unlocked-people/people.mjs` (the base's read-modify-write redeem) must catch an invite redeemed twice | the planted unlocked redeem; the base |
| `#4469.c3fca25d` AC3 | `people.revoke(person)` closes all of that person's live TLS connections and refuses any in-flight frame | `revoke.test.ts`: (1) bob holds two TLS connections on the hub's network port with his credential and key; once `person.revoke` answers, both close within 1 s and a `status.read` on them gets no result. (2) `new People(<hub root>).revoke('bob')` in another process, as a CLI on the hub's root would call it: bob's next `status.read` on his open connection gets no result and the connection closes within 5 s | the base, for (2): its liveness is checked only at hello |
| `#4469.6f1c16ea` AC4 | a restart after a timed-out send keeps `tried` and `revision`; no duplicate card | `restart.test.ts`: (1) chat's send is held past the hub's fetch timeout, so it lands while the hub reads it `timed_out`; the provider then goes silent and the hub restarts. Chat must accept no copy of the card that landed, and once the app answers, the thread must still be told it closed. (2) a card's revision rises to 2 (your chat account is linked, so the card becomes answerable); after a restart chat must accept no card for it below revision 2 and no copy of the revision-2 card | the base, which keeps threads only in memory |

The criterion's last clause, "all `#65`, `#1337`, `#1338`, `#1579`, `#1580` tests pass", is those suites' own run; this
folder doesn't repeat them.

## Surfaces assumed

- `People` from `packages/hub/dist/people.js` (built from `packages/hub/src/people.ts`), `new People(rootDir)`, with
  `invite(person, forge)`, `redeem(secret, key)` and `revoke(person)`. They're awaited, so they may return promises.
  `redeem` gives `{ token }` when it spends the invite and nothing when it doesn't. No file name (`people.json`,
  a SQLite table) is assumed.
- The hub's network listener and the `person.invite` and `person.revoke` RPCs, `deep join`, and the credential
  `deep join` keeps in `~/.deepbuild/hubs/<hub>.json` with its key in `~/.deepbuild/keys/<hub>.key` (and `.cert`):
  #1338's surfaces, through `tests/acceptance/1338/helpers.ts`.
- `status.read` as a person's read over the network.
- #65's world and chat channel (`tests/acceptance/65/helpers.ts`, `fixtures/providers.ts`), `channel.link`,
  `channel.delivered` with `outcome: 'timed_out'`, and `ask.answer` from the app, signed in #1579's format
  (`tests/acceptance/1579/helpers.ts` `signNew`: the hub ID from the hub's hello, `at` from its `test.clock`). The hub is restarted by stopping its
  PID and running `deep hub run` again on the same home.
