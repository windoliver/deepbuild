# Acceptance tests for #5445: the Paseo sidebar's loading state and per-revision answer feedback

Drafted blind from: issue #5445 as saved verbatim for this job; `docs/technical-design.md` ("Where asks reach you, and
how answers are delivered", "An ask, and your answer getting back", and "How we know version 0 works": Dogfooding,
Wrong programs, Failing on an assertion, Criteria to tests); AGENTS.md; and the base commit `b1666359ca`, where I read
`packages/paseo/` (`index.client.tsx`, `index.server.ts`, `shared/needs-you.ts`, `server/needs-you.ts`,
`server/hub.ts`'s `deepRoot`, its README) and, for conventions only, `tests/acceptance/1582/` and `1832/README.md`.

## Criteria and their tests

| ID | Criterion (short) | Tests | Wrong program |
|---|---|---|---|
| `#5445.dd80d474` | loading before the first snapshot; "Nothing needs you" only on a confirmed empty one | `sidebar.test.ts` (one) | the base: it reads "Nothing needs you" before any snapshot |
| `#5445.1934b378` | revision 1's success or refusal never shows on revision 2, in both arrival orders; the provider's revision check stays | `sidebar.test.ts` (four: reply after / before revision 2, each for success and refusal); `provider.test.ts` (one) | the base for the four; twin `provider-takes-stale-revision` (drops the provider's revision check) for `provider.test.ts` |
| `#5445.2f3d0fc6` | a reply to the current revision shows its own result; another thread keeps its feedback; a view-only item offers no choice | `sidebar.test.ts` (four) | twins `reply-result-blank` (both own-result tests and the other-thread test), `feedback-cleared-on-any-snapshot` (other-thread test), `view-only-offers-options` (view-only test) |

The twins are in the line form of `tests/acceptance/1832/README.md`, named in `twins.json`.

## Surfaces

- **The published sidebar client**, `packages/paseo/index.client.tsx`, loaded through its default export as Paseo's
  app loads it (`addSidebarView`) and rendered. Mocked only at the boundaries this repo doesn't own, which Paseo's
  apps supply: `react` (a small hook runtime in `app.ts`: state, reducer, ref, memo, callback, effect), its JSX
  runtime, `@getpaseo/plugin/client` (`useSubscription(contract, input, onEvent)` and `useRpc(contract)` as the base
  calls them; each event and RPC input and reply passes through the contract's own `parse`), and
  `@getpaseo/plugin/client/ui` (any component name renders as a host element). The tests choose when each
  `needs_you.items` snapshot and each `needs_you.answer` reply arrives, and read the displayed text (labels, titles,
  hints, text children) and the offered actions (elements with a press handler, not disabled) at each step.
- **The provider**, through `packages/paseo/index.server.ts` as Paseo's daemon loads it: items reach it by
  `POST /needs-you` on the loopback API that `~/.deepbuild/channels.json` names (under a temporary `HOME`), answers go
  through its `needs_you.answer` handler, and `GET /needs-you/answers` reads what the hub would collect.

"Shows that it is loading" is read as displayed text matching `/\bloading\b/i`, or an element named for loading
(`/loading|spinner|activityindicator/i`).

## Run

```sh
npx vitest run tests/acceptance/5445/
```

On a checkout whose workspace packages aren't built, this checkout's `vitest.config.ts` doesn't load; a config whose
`include` names only this folder and keeps `tests/vitest-setup.ts` runs the same files. No test starts a hub, Paseo or
a build; the provider test binds one free loopback port.

## The base

`BASE-FAILURE.txt` holds the run on `b1666359ca`: the loading test and all four late-reply tests fail at their
assertions; the five others pass there and fail at their assertions on their twins.
