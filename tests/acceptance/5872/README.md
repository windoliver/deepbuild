# Acceptance tests for #5872: a relay on a host you named

Written blind, from the issue, the design sections it links and one base commit, `2313de081e`, which holds no
implementation: `main` b15d8b1968 and the decision page `docs/adr/0106-a-relay-on-a-host-you-named.md`. No other branch,
worktree or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Criteria

Each `describe` title is the criterion's ID and its checkbox text.

| Criterion | Test | File | Planted twin |
|---|---|---|---|
| `#5872.140ef954` installed | one approved root plan leaves the relay a boot service of its own user that passes the relay suite from this desktop, and the claim is PASS | `setup` | the set-up `relay-binds-localhost` fails, naming the refused connection (`plants`) |
| `#5872.bb125d82` release | a release's relay folder holds deep-relay for both processors, each hash in its listing and the manifest's (`release`); a file whose hash differs is refused by name, before the ask and before it is copied (`blocked`) | `release`, `blocked` | the release that holds no relay: the claim is BLOCKED, naming the missing file (`blocked`) |
| `#5872.7fa97585` match | a copy in the app and one in the web player play 600 match steps through the host with equal full-state hashes | `setup` | none named |
| `#5872.fc89320c` port | setting the relay up asks you once, for the port, and the port opens after your yes (`setup`); with a no the claim stays BLOCKED with that ask and nothing listens (`blocked`) | `setup`, `blocked` | none named |
| `#5872.e998ad4d` restart | a restarted relay answers within 10 s with the same limits, and the host was never rebooted | `setup` | the set-up `relay-not-enabled` fails the boot check, naming the unit (`plants`) |
| `#5872.649f4456` key | the certificate's key is read by the relay's user alone and is nowhere on this desktop | `setup` | the set-up `relay-copies-key-back` fails the scan, naming the file (`plants`) |
| `#5872.e5091683` remove | Remove it closes the port and takes the unit, the binary and the user away, as its check shows; an undo stops at a unit you edited, keeps a backup and is reported partial, naming it | `setup` | none named; the same check must fail while the relay is still there |
| `#5872.30c14227` refused | a host whose port is taken reads BLOCKED with one ask naming the port; a host of another system reads BLOCKED with one ask naming its system | `blocked` | none named |

The judges (`judges.ts`, `match.ts`) return a list of failures. A set-up and its twin go through the same ones.

## What was read

- The issue, and `node scripts/design-section.mjs --issue 5872`: Blocks for work on your other machines, Blueprints,
  Relay and Join, Net: relay and Join.
- `docs/adr/0106-a-relay-on-a-host-you-named.md`, for the surface: `deep host relay`, the check kind `relay` and its
  fields, the release's `relay/` folder, the files on the host and the three planted set-ups.
- For harness patterns: the suites `1947-redraft-a`, `1945`, `1946`, `549`, `551` and `553`, and
  `scripts/net-interop.mjs`. What was needed is copied here; nothing is imported from another suite.
- At the base, for surfaces only: `packages/hub/src/hosts.ts` (root plans, `deep host`), `crates/deep-relay` (the suite's
  binary, the hello), `scripts/release-artifacts.mjs`.

Every expected value comes from the issue or the decision page.

## Run it

macOS on Apple silicon, Node 24.22.0 or later, the pinned Rust toolchain with both Linux musl targets, zig, Lima 2,
the openssl CLI, Google Chrome with WebGPU headless, and the SSH host `mac-gpu` in your own SSH config, which reaches this
same Mac.

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list -p deep-relay
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
for f in release blocked plants setup; do
  NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/5872/$f.test.ts --testTimeout=600000
done
node node_modules/typescript/bin/tsc -p tests/acceptance/5872/tsconfig.json
```

Each file runs `node scripts/release-relay.mjs --out <tmp>/relay` itself. `setup` and `blocked` use one fresh host each and
`plants` three at once. `release` uses none. A missing tool, build or VM reads `BLOCKED:` and fails.

## What ran

- **The base run**, on 2026-12-18, after the waits were redrafted to wait on events: 16 tests, 16 failed, each for the
  missing surface (`BASE-FAILURE.txt`). Its clones were deleted after it.
- **The harness**, by a probe at the base with the check kind `setting` in the relay check's place, on a fresh host: a
  claim that holds read `PASS`, and one that doesn't read `FAIL`.
- **Headless Chrome's waits**, by a probe on a stand-in page: its DevTools line on stderr, the tab's load event, a
  `ready` event and a wait paced by the page's frames.
- **Not run:** `match.ts`. `deep-show` wasn't built in the time this job had, and at the base the match test stops at the
  set-up. The first run on an implementation is the first that plays the two copies. The other judges' passing side has
  had no implementation to run on either.

## The world

- **A fresh host** is a clone of the stopped Lima VM `deep-relay-fresh` (Ubuntu, arm64, systemd), named `dh5872-<id>` and
  deleted after the file. `fixtures/relay.yaml` is its recipe, and the harness makes the image when it is missing. It
  listens beyond localhost at port 22 alone.
- **Its public name** is `lima-dh5872-<id>.local`, which this Mac resolves to the VM's own address. That path is not SSH,
  and Lima forwards no other port. The image answers mDNS twice, by avahi and by systemd-resolved, and the two race for
  the name, so the harness turns systemd-resolved's mDNS off and restarts avahi before it waits for the name's answer.
- **The host you named** is `game-box`, the only `Host` in the SSH config of the temp home the hub runs in.
- **The certificate** is signed by a throwaway authority in the test's temp folder. Its key is made on the host, under
  `/etc/dh5872`, root's alone, and goes to `deep host relay` as `--key`. The hub and `deep` get the authority's
  certificate as `SSL_CERT_FILE`.
- **You** answer with `deep inbox answer` and run the plan with `deep host run` in a pseudo-terminal. The VM's user has
  sudo with no password.
- **The claim** is a session's: its prompt opens a task whose definition holds one requirement, checked by
  `.deepbuild/checks/relay.json`, `{"kind": "relay", "host", "name"}`, and the session's stop claims it.
- **The two copies** play `fixtures/paddle.json`, a two-player physics and logic piece with a hash at every step. The app's
  copy is `deep-show run` with a person's click on Join, then `play_match`. The web player's is the exported bundle in
  headless Chrome, joined by the first player's link and a click. No test relay is between them.

## Readings where the issue leaves a choice

1. **The check's route.** The decision page takes a `relay` check in `.deepbuild/done.yaml` or in a definition. These
   tests use a definition, so each claim is judged by that one check and raises that check's asks alone.
2. **"Asks for no API key".** The set-up raises one ask and no other, and that ask may say "API key" only to say that none
   is needed.
3. **"Named on a claim"** is read in the claim's verdict and its checks' finished runs, as the record holds them.
4. **"A release holds".** The folder `scripts/release-relay.mjs` builds, read by the function the release's manifest is
   made with. A whole `release-pack` isn't run here: it is the release's own, and builds every package for three systems.
5. **"Refuses a file whose hash differs"** is tried at both moments the decision page names: before the ask, and after
   your yes, before the copy.
6. **"A reboot runs only with your yes".** The host's boot ID is the one it had before the set-up, and nothing asked to
   reboot it.
7. **"600 match steps".** The app's copy plays 640, and both copies' hashes are compared at steps 0 to 599.
8. **The second set-up**, for the edited unit, asks for port 8443, so it is another plan than the first.
9. **Not read here:** the hand-off's sentence, and a certificate from certbot, which no criterion names.

## Alone

`lane.json`: the files share the Lima image and this Mac's VM network, and each starts hubs and VMs of its own.
