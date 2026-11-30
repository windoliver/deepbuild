# 0029: What the extension host's options moved for size said in comments

Status: accepted. The size ratchet's fix moves one named concept to a file of its own, and a new file starts with no comments ([0001](0001-code-carries-no-comments.md)). `ReleaseEntry`, `Plant` and `ExtensionHostOptions` moved from `packages/extension-host/src/host.ts` to `packages/extension-host/src/host-options.ts`. Each note below is what a comment on the moved code said, lightly reworded with its meaning kept. Nothing here is a new decision.

## `ReleaseEntry`

A package inside DeepBuild's signed release, as the release's signed manifest lists it.

## `Plant`

The planted wrong programs the criteria name, selected per host; tests only. Its members, by the issue whose criteria name them:

- **#139:** `stable-may-call-preview` is a host that lets a stable package call a preview method, and `rewires-to-newest` an installer that wires a use to the newest interface its provider has.
- **#363:** `record-by-grant-words` is a record read filtered by the grant's words alone. `copies-report-changed` and `keeps-malformed-verified` are an `action.reported` that takes `changed`, or a malformed `verified`, from the handler's report.
- **#103:** `compares-names-alone` is a hub that wires a use by its interface's name alone, `serves-newest-minor` one that serves a use the provider's newest shape, `wires-by-name` one that keeps a use wired to the piece it prefers once that piece is gone, `detaches-silently` one that removes a required use's provider with no ask, `optional-reads-empty` one that reads an optional use with no provider as empty, and `call-under-provider-grant` one that runs a call through an edge under the provider's own grant.
- **#989, `TerminalPlant`:** hosted-terminal hosts that keep the start size, drop the bottom rows, keep every byte, read a FIFO or block their output on input; and hubs that leave a closed terminal's files, throw once input is full, or stop or read as ended a host of another protocol version.
- **#184:** `plays-any-seed` is a host that plays any seed a check runner passes to `deep.canvas.play`.
- **#2650:** `churn-keeps-every-answer` is a host that keeps every source call's answer, `churn-keeps-every-result` one that keeps every action call's result, `churn-keeps-every-name-set` a series store that keeps every set of names, and `forgets-request-runs-again` a host that forgets a request ID and runs its call again.
- **#2402:** `failures-never-cleared` is a host that counts a handler's failures and never clears them.
- **#2651:** `hands-one-writable-event` is a host that hands every package one value of an event, which any of them can write.
- **#2648:** `reads-files-at-start-only` is a host that reads `notices.json` once, at its start.

## `ExtensionHostOptions`

- `supervisor`: every out-of-process package starts through it, in the platform sandbox.
- `home`: your `~/.deepbuild`. Packages install under `extensions/`, pinned to a version.
- `safe`: safe mode, where the hub loads no extension at all.
- `asks`: the asks core resolvers are forwarded to. Without one, a package can't register a resolver.
- `leases`: the core's one lease table (#237). A manifest's lease kinds are declared in it, and `deep.lease` leases from it.
- `api`: the published extension API installs are held to (#139), with each method's stability. Default: `extensionApi()`.
- `unsupported`: methods this host answers `unsupported` to, as a shim that dropped them would. It is the contract step's planted twin (#139).
- `terminalProtocol`: the hosted-terminal host protocol this hub speaks, and the hosts it starts state (#989). Default: `TERMINAL_PROTOCOL`.
- `secrets`: the OS secret store a source's secret is read from (#364). Default: the Keychain on macOS, and none elsewhere.
- `browse`: opens your browser at a sign-in page. Default: macOS's `open`.
- `http`: the HTTP client every source call goes through. It never follows a redirect. Default: Node's fetch.
- `replay`: each source call is answered from this recording, never through the client, and no secret is read.
- `recording`: when false, this host keeps no source call's answer, so `recording()` stays empty, as the hub opens it (#2650).
- `evidence`: the evidence store a series' batch and rollup files go to and are read back from, through their hash (#262). Without one, a series call makes no reading.
- `runner`: the runner R1 built (#366). Every extension's model job goes through it, on your own agent. Without one, `deep.runner.run` refuses.
- `canvas`: the canvas core `deep.canvas.read` reads through (#411). It is the hub's own, which takes a `deep_query` call and answers its reply. Without one, a read is refused.
- `replica`: the replica `deep.canvas.play` plays through (#184). It is the hub's own, which takes a play call naming the piece by `<doc>@<rev>` and answers the replica's reply. Without one, a play is refused.
- `firstParty`: the first-party pieces the hub runs itself, env-local among them (#103). Each is a provider in the composition graph, whose users are the pieces whose runs used what it provides. A version the host last saw otherwise is a new one.
- `point`: marks each write of the hosted terminals index as a durable write point, as the hub's test disk numbers them (#996).
