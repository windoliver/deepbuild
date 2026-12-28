# Blind redraft of #4479's safe-mode test: the app half

Written blind as a redraft of `#4479.1c09098d`, from the issue, the design (safe mode starts the hub with no
extension loaded), AGENTS.md and GLOSSARY.md. No implementation was read. `tests/acceptance/4479/safe.test.ts`
starts only `deep hub run --safe`; this suite adds the app: the criterion says "hub + app".

## Criterion and test

| Criterion | Test |
| --- | --- |
| `#4479.1c09098d` hub + app with `--safe` over corrupted manifests start cleanly and answer asks | `app-safe.test.ts` |

The test cuts off `extensions/installed.json`, one extension's `deepbuild.json` and `packs/acme-broken.json`, as
4479's suite does. It then starts `deep hub run --safe` on that home (4479's `startHub`). The app has no `--safe` flag
of its own, so "the app" is `deep-app --hub-check` run with `HOME` set to the safe hub's home. It must exit 0, print
`hub ok` and write no `refused a call` to stderr. An `agents.propose` ask raised on the safe hub must then show up in
the app role's `inbox.read`. Answering the ask on the trusted path is already proven in 4479's `safe.test.ts`, so this
test doesn't repeat it. Not on macOS, or a `deep-app` that won't build, is `BLOCKED:`.

## Planted twin

`../4479/twins/safe-boot-fails` (`runHub` throws before `hub.open` when `--safe`) must fail this test too: the hub
prints no ready line, so `safeHubOverCorruptDisk` throws. `twins.json` takes only bare folder names, so it can't point
at another suite's twin. That's why this suite has no `twins.json`.

## How to run

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook
npx vitest run tests/acceptance/4479-redraft-app/
node node_modules/typescript/bin/tsc -p tests/acceptance/4479-redraft-app/tsconfig.json
```

`appBinary` (from 41's app helpers) builds `deep-app` through `scripts/lease cargo` when it isn't built yet. The
tsconfig turns off `noUnusedParameters` because `tests/acceptance/41/app/helpers.ts`, which this suite imports, has an
unused `req` parameter.
