# Acceptance tests for #1339: a hub on Linux can confirm a person with no Secure Enclave, and its service stays up after logout

Written first, blind, by a job that saw only the issue, the design and the base commit `7e0f5eeee`; no implementation
of #1339 existed and none was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding).

Each `describe` and `it` name carries its criterion's ID: `#1339.` and the first 8 hex digits of SHA-256 of the
checkbox's text after `- [ ] `, trimmed, white space collapsed, as `scripts/proof-change.mjs` reads it.

## Sources read

- Issue #1339 as the job's brief quoted it: Scope, the four criteria, Proof ("A pairing and an answer on the Linux host,
  and a logout"), Depends on #1336 and #1579. Issue #1572's Scope (`gh issue view 1572`), for `deep pair` and its code.
- `docs/technical-design.md` as `scripts/design-section.mjs --issue 1339` prints it: One hub for a project ("Where it
  runs"), Socket roles and contract versions ("The trusted path is a device you paired": the console, the one-time
  code, lingering, `deep doctor`, the signature's shape), Threats ("Signatures used again"), Blocks for work on your
  other machines ("Remote runs": `loginctl enable-linger`). `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces and conventions only: `packages/hub/src/{confirm,trusted,trusted-actions,doctor,service,plant}.ts`,
  `server.ts` (roles per method), and the suites `16` (hub process, socket), `1579` (the signer of the design's
  format, `approve`), `34` (the OS stand-in `Confirmer`), `26`, `668` and `3596` (temp homes, `deep setup` through the
  launcher stand-in, `deep doctor --json`, a written unit, a promoted build), `70` and `1156/linux` (the polkit seam).

## Criteria to tests

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1339.3ba2d2fc` | `ac1-signed-answers.test.ts` | (1) A Linux hub where polkit confirms nobody (its stand-in answers as `pkcheck` does with no agent). `deep pair` at the console makes a code; a device pairs with it at the console. From the CLI: an approval signed by that device counts; an unsigned approval is refused, its error naming a signature or a paired device, and its ask stays open; an approval signed afresh but reusing the first one's `once` (the challenge) is refused at `/params/signature/signed/once`, its ask open. (2) Twin: the same check on `DEEP_HUB_PLANT=answer-on-token` (the base's plant) fails, naming the unsigned answer that counted |
| AC2 | `#1339.21ffdf6c` | `ac2-console-pairing.test.ts` | (1) On that hub: a valid code from the console, spent by `device.pair` while the caller sits in an SSH session, is refused naming the console, and the device's signature then counts for nothing (`/params/signature/signed/device`); `deep pair` from an SSH session exits non-zero, prints no code and names the console; the same device then pairs at the console with a fresh code. (2) Twin: the check on `DEEP_HUB_PLANT=pairs-off-console` fails, naming the pairing from an SSH session |
| AC3 | `#1339.e868e82f` | `ac3-linger.test.ts` | (1) `deep setup` in a #668 home on Linux hands `deepbuild-hub.service` to the launcher stand-in and calls `loginctl enable-linger` (for this user, if it names one), leaving the stand-in's lingering on; `deep doctor --json` then fails nothing about lingering. (2) A unit written by the test (`3596`'s `writeService`, running a promoted build), lingering off: `deep doctor --json` fails an item about lingering whose evidence or fix names `deepbuild-hub.service`, and exits 1; with lingering on, no item about lingering fails. (3) Twin: setup on `DEEP_HUB_PLANT=setup-skips-linger` fails (1), naming lingering left off. (4) Twin: the doctor on `DEEP_HUB_PLANT=linger-never-checked` fails (2), naming the unit |
| AC4 | `#1339.50fe2d88` | `ac4-macos.test.ts` | macOS only. (1) A hub with #34's OS stand-in and the seat stand-in saying `ssh`: `device.pair` with no code is refused while the OS doesn't confirm you and pairs once it does; an unsigned CLI answer is refused and stays open without the OS confirming you, and counts once it does. (2) Twin: on `answer-on-token` the check fails, naming the answer counted unconfirmed |

AC1 to AC3 skip off Linux, AC4 off macOS, each naming why in its `describe`. A skip is not a pass: AC4 needs a run on
the reference Mac.

"The hub survives logout" is proven through the state the `loginctl` stand-in reports after `deep setup`: the unit is
handed to the user's service manager and lingering is on for the user, which is what keeps a systemd user service
running after the last session ends. No real logout is made: the tests never touch the real systemd user manager or
real lingering.

## Stand-ins the implementation must honour

- **`DEEP_HUB_TEST_SEAT`** (new), set on the hub: a file the hub reads at each pairing call (`deep pair`'s code and
  `device.pair` spending one) in place of asking logind where the calling process's session is. `console` means the
  caller sits at the host's own console (a local seat); anything else (`ssh`, a missing file) means it doesn't, as an
  SSH or network session. The tests also run `deep pair` with `SSH_CONNECTION`, `SSH_CLIENT` and `SSH_TTY` set as an
  SSH session has them for `ssh`, and removed for `console`.
- **`DEEP_HUB_TEST_LOGINCTL`** (new), set on the CLI (setup, doctor) and inherited by the hub: a program run in
  `loginctl`'s place with `loginctl`'s own arguments. The stand-in takes `enable-linger [user]`, `disable-linger [user]`
  and `show-user <user> --property=Linger [--value]` (or `-p Linger`), printing `yes`/`no` with `--value` and
  `Linger=yes|no` without; anything else exits 1. Lingering is read through it, never from `/var/lib/systemd/linger`.
  It is also first on `PATH` as `loginctl`.
- `DEEP_HUB_TEST_POLKIT` (the base's): run in `pkcheck`'s place; here it always exits 1 with "No authentication agent
  found", as on a host nobody sits at.
- `DEEP_HUB_TEST_CONFIRM` (the base's, #34's `Confirmer`): AC4's OS confirmation.
- `DEEP_HUB_LAUNCHER` (the base's, #3596's `fixtures/launcher.mjs`) and #668's `systemctl` stand-in on `PATH`: the
  service manager.

## Planted wrong programs the implementation adds to `packages/hub/src/plant.ts`

- `pairs-off-console`: the hub never checks where the caller sits; a valid code pairs from anywhere and `deep pair`
  makes a code from anywhere. Everything else as shipped.
- `setup-skips-linger`: `deep setup` as shipped but never turns lingering on.
- `linger-never-checked`: `deep doctor` as shipped but never reads lingering, so no item fails on it.
- `answer-on-token` (the base's) serves AC1 and AC4.

## Surfaces this suite assumes

- **`deep pair`** (#1572) at the console prints the one-time code alone on its own line of stdout, 12 characters from
  `[0-9A-Za-z]` once any `-` is taken out, and exits 0. From off the console it exits non-zero, prints no such line,
  and its output names the console (`/console/i`).
- **`device.pair {name, public_key, code}`** on the hub's socket from a `cli` connection: with a code `deep pair` made
  and the caller at the console, it pairs with no OS confirmation and returns `{device}`; off the console it is refused,
  the error naming the console (`/console/i` anywhere in it). Without `code`, on macOS, it pairs once the OS confirms
  you, as on the base.
- **A signed answer** is the base's trusted path (#1579): `ask.answer` params with `signature: {signed: {device, method,
  hub, at, once, params}, sig}`, signed by `1579/helpers.ts`'s `signNew`. "A challenge for that confirmation alone" is
  read as what `signed` covers; "a reused challenge" as its `once` spent already, refused at
  `/params/signature/signed/once` (the base's pointer).
- **An unsigned answer from the CLI** on a Linux host nobody sits at is refused, its ask open, and the error's text
  names the remedy: a signature (`/sign/i`) or a device you paired (`/paired/i`). The base's "the OS didn't confirm
  you" names neither.
- **`deep doctor --json`** fails one item (any name) about lingering (`/linger/i` in its item, evidence or fix) whose
  evidence or fix names `deepbuild-hub.service`; exit 1 by the base's rule.
- **`deep setup`** on Linux calls `loginctl enable-linger`, for the current user if it names one.

## Run

```sh
npm run build --workspaces
CARGO_INCREMENTAL=0 cargo build --locked -p deep-hook
NO_COLOR=1 npx vitest run tests/acceptance/1339 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1339/tsconfig.json
```

Everything lives in temp homes under `/tmp/dh16-*`, `/tmp/dh26-*` and `/tmp/dh668-*`; every process is stopped by PID
by the imported suites' `cleanup`. No test was run by this job; the typecheck passed.

## Files

`helpers.ts` (IDs, plants, stand-ins, the host nobody sits at, the macOS host, pairing and answering), the four test
files, `lane.json` (alone, binary), `tsconfig.json`.
