# Acceptance tests for #1944: models on your hosts

Written first, blind, by a job that never saw an implementation of #1944; none exists at the base (`86b30fc9c`). The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- Issue #1944: its opening paragraph, Scope, the four criteria, Proof. #7, #71, #13, #237 and #1942 for the words it
  cites.
- `docs/technical-design.md`: Blocks for work on your other machines (Exposure, GPUs on hosts, Hosts, Remote runs);
  Extension API (`deep.registerModel(name, endpoint, host?)`, `deep.runner.run(job)`, `deep.lease`, `deep.secret`);
  Building blocks (the Runner bullet); Composition (Declared edges, Changes travel along edges, Visible, Hub slots and
  its table's row `deep.registerModel` / `model@1`); Lease; the Environment bullet on GPUs.
- The base, for call shapes and conventions only: `packages/hub/src/hosts.ts` (facts, `listening`, `gpus`),
  `server.ts`, `hub-control.ts`, `trusted-actions.ts` (`extension.install`, `secret.enter`), `held.ts`
  (`DEEP_HUB_TEST_SECRETS`), `heavy.ts` (the `gpu` kind); `packages/extension-host` (`host.ts`, `jobs.ts`,
  `compose.ts`, `runtime/deep.mjs`); `packages/conformance` (`slot-types.ts`, `slot-runner.ts`, `slots/channel.ts`,
  `slots/check-kind.ts`); `packages/runner/src/types.ts`; `packages/record/src/index.ts` (the writer rule);
  `packages/leases`; `packages/contracts/schemas` (`job.ended`, `runner.answered`, `lease.acquired`,
  `composition.used`, `composition.reopened`). The suites 1946, 1945, 999, 103, 366, 314 and 65.

## Criteria and files

Each `describe` title is the criterion's ID and text; each test's name starts with its criterion's ID (`#1944.` and
the first 8 hex of SHA-256 of the checkbox text, `scripts/proof-change.mjs`'s `criterionId`).

| AC | ID | File | Test | What it holds | Wrong program it fails on |
|---|---|---|---|---|---|
| 1 | `#1944.2b603952` | `host.test.ts` | a service bound wider than localhost is refused, while one bound to localhost … | the `0.0.0.0` service's piece is not opened with no ask approved and no key, no job reaches it, and one authority ask names it; the `127.0.0.1` service on the same host is served with no ask | `binding-from-endpoint-text` |
| 1 | `#1944.2b603952` | `host.test.ts` | with its authority ask approved and no API key it is still refused … | after your yes it stays refused, naming the API key; with the key entered it opens and its jobs carry the key | `binding-from-endpoint-text` |
| 1 | `#1944.2b603952` | `host.test.ts` | with an API key and its authority ask not approved it is still refused … | with the key entered and the ask unanswered it stays refused, naming the ask; after your yes it opens | `binding-from-endpoint-text` |
| 2 | `#1944.9494903c` | `host.test.ts` | a model registered with deep.registerModel(name, endpoint, host) runs a runner job … | the job's answer is the host's model's own, the host's server saw the job's prompt, this Mac's port of the same number saw nothing, and a `gpu` lease on that host precedes the answer | `cost-is-constant` (the next row) |
| 2 | `#1944.9494903c` | `host.test.ts` | each job's cost is recorded in GPU-hours … | each `job.ended` holds `cost_gpu_hours`, at least the time the model held the job and at most that host's two GPUs for the time the job could have run, and the 6 s job costs more than the 1.5 s one | `cost-is-constant` |
| 3 | `#1944.93c4cc27` | `kit.test.ts` | six tests, one per rule, and the kit's planted verdict fill | `model@1`'s reference fill passes; the same fill fails with an answer outside the job's schema, after its deadline, naming no model, no usage or no basis, and with canned text where it returned a failure, the failing case named; the kit's own planted `canned` and `verdict` fills fail with their messages | the planted models, made here |
| 3 | `#1944.93c4cc27` | `local.test.ts` | a model registered … passes model@1 at install | the piece installs and loads, and the kit's jobs were asked of the registered endpoint | none named |
| 3 | `#1944.93c4cc27` | `local.test.ts` | a planted model that returns canned text on timeout fails model@1 at install … | the install is refused, the refusal naming `model@1` and a case of its kit | the planted model, made here |
| 3 | `#1944.93c4cc27` | `local.test.ts` | a planted model's answer submitted as a verdict is refused by the core … | the piece's `verdict.made` is refused, the refusal naming `verdict.made` and the core, and the record holds none | the planted model, made here |
| 4 | `#1944.9b786cc0` | `local.test.ts` | a registered model shows in the composition graph as an output of the piece that registered it | the edge from the piece whose job used `alpha` names the piece that registered `alpha` as its provider | `every-piece-a-user` |
| 4 | `#1944.9b786cc0` | `local.test.ts` | its users are the pieces whose runner jobs used it, each once … | exactly two model edges: the piece whose two jobs used `alpha`, once, and the piece whose job used `beta`; the piece that ran no job has none | `every-piece-a-user` |
| 4 | `#1944.9b786cc0` | `local.test.ts` | a new version of the model's piece reopens the claims … | exactly one `composition.reopened`, for the piece whose jobs used it | `every-piece-a-user` |

### Wrong programs for the implementer to plant (`twins/<name>/lines.json`, `twins.json`)

No test selects a planted program. Each is the work with one fault:

- **`binding-from-endpoint-text`** (criterion 1): a hub that takes a service's binding from the endpoint the package
  wrote (`127.0.0.1`) and never reads what listens on the host, so a service bound to `0.0.0.0` opens with no ask and
  no key. All three criterion 1 tests fail on it, the first with "with no approved authority ask and no API key, the
  service bound to 0.0.0.0:<port> on <host> is not opened".
- **`cost-is-constant`** (criterion 2): a runner that records one GPU-second for every job on a registered model,
  however long it ran. The GPU-hours test fails on it with "the 1500 ms job held a GPU for at least that long".
- **`every-piece-a-user`** (criterion 4): a graph that records every installed piece as a user of every registered
  model once any job used one. The users test fails on it, its message listing the edges the graph should hold, and
  the new-version test with "composition.reopened for test/served-a's new version: test/asker-a once, and neither
  test/asker-b nor test/asker-idle".

## Run them

macOS, the repo's Node (24.22.0) first on `PATH`, `python3` on `PATH`, and for `host.test.ts` this Mac's Lima VM
`deep-ubuntu` running:

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci                                           # once
npm run build --workspaces                       # the tests run packages/cli/dist/main.js
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-hook    # the hub doesn't start without it
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/1944/kit.test.ts --testTimeout=600000
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/1944/local.test.ts --testTimeout=600000
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/1944/host.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1944/tsconfig.json
```

One file at a time (`lane.json`: alone, shared: the Lima VMs). Each file builds its world once and its tests read it,
so a world that can't be built fails every test of the file with one `BLOCKED:` message. Each hub world first installs
an `asker` that runs no job and waits for its `loaded` event: a hub where that piece can't install, load and report
is BLOCKED, and on the base it holds, so every failure there is an assertion on what #1944 adds.

## The worlds (`helpers.ts`)

- **`kit.test.ts`** needs no hub: `slotKits()`, `cleanFills` and `runKit` of `packages/conformance/src/index.ts`.
- **`local.test.ts`**: a real hub (`deep hub run`) in a temp home, with `DEEP_HUB_TEST_CONFIRM` (the OS confirming
  you, stubbed) and `DEEP_HUB_TEST_SECRETS` (the OS secret store, stubbed by a file in the temp home); the hub's
  socket as the cli role, on one connection that also follows the record (`stream.subscribe`); packages installed with
  the cli method `extension.install`; three stand-in model servers on `127.0.0.1` of this Mac.
- **`host.test.ts`**: the same hub, in a home whose `~/.ssh/config` names the VM under a name made for the run
  (`dh-ubuntu-<id>`), as a throwaway user `dh1944<id>` the harness makes over its own link as Lima's user and removes
  after the file (its sessions, user manager, lingering, processes, home and journal). Lingering is on for it, as on a
  host that has had DeepBuild's runs. Everything the suite puts on the VM is in that user's home: the folder
  `dh1944-<id>` with the stand-in model server, its settings and logs, `bin/nvidia-smi`, and `login`. Nothing is
  machine-wide; Lima's control socket is never used and no VM is started or stopped. `deep inbox answer` answers an
  ask, and `secret.enter` (what `deep secret add` calls) enters an API key.
- **The stand-in GPU tool** (`fixtures/nvidia-smi`): the vendor's tool is a boundary DeepBuild doesn't own, and the VM
  has no GPU. It lists two GPUs and answers `--query-gpu=<fields> --format=csv[,noheader][,nounits]` (the base's facts
  query among them), `-L` and a bare call. It is on the `PATH` of the test user's SSH sessions only: the user's
  `authorized_keys` runs each session through `login`, which puts the folder's `bin` first on `PATH` and then runs
  the command SSH was given, since a file under `/usr` or `/etc` is not this suite's to write. The file's world is
  BLOCKED unless `host.facts` with `refresh` reads two GPUs there.
- **The stand-in model server** (`fixtures/model-server.py`, run with `python3` here and on the VM): the served model
  is a boundary DeepBuild doesn't own. It speaks the OpenAI-compatible HTTP API, the API vLLM serves, which the design
  names as its example of a model server and #71 cites: `POST <endpoint>/chat/completions` (and
  `<endpoint>/completions`) with a JSON body, `GET <endpoint>/models`, where `<endpoint>` is the registered URL,
  `http://127.0.0.1:<port>/v1`. It keeps to the least a registered model needs:
  - It answers at once with status 200 and `{ id, object, created, model, choices: [{ index: 0, finish_reason:
    "stop", message: { role: "assistant", content } }], usage: { prompt_tokens, completion_tokens, total_tokens } }`
    (`choices[0].text` on `/completions`). `model` is its own served name, made for the run and never the registered
    name; `usage` holds two numbers made for the run. It doesn't stream.
  - `content` is JSON text. When the request carries a JSON Schema at `response_format.json_schema.schema` (or
    vLLM's `guided_json`, or `structured_outputs.json`), it is a value of that schema: every required property (every
    listed one when none is required), a string as its nonce, the first of an `enum`, a `const`, the first of
    `anyOf`/`oneOf`, `allOf` merged, `$ref` into the same schema, `minItems`, `minimum`, `maximum`, `minLength` and
    `maxLength` honoured; `pattern` and `format` are not. With no schema it is `{"value": "<its nonce>", "cites":
    []}`, the object the base's job prompt asks an agent for.
  - It answers whatever `model` a request names and reads only `messages[].content` (or `prompt`). A prompt holding
    `dh1944-hold-<ms>` is held that many ms before its answer.
  - With an API key it refuses a request without `Authorization: Bearer <key>` with 401; it holds only the key's
    SHA-256.
  - It never fails by itself, so a failure the kit needs at install has to come from the kit's side, such as a
    deadline no model meets.
  - The planted model (`fault: canned`) never finishes an answer: after its own time limit of 300 ms it answers 200
    with canned text, "Sorry, the model timed out before it could answer. Please try again later.".
  - It logs each request (method, path, whether it was authorized, the text, whether a schema came, its status),
    never a header's value.
- **The packages** (`fixtures/served.ts.fixture`, `fixtures/asker.ts.fixture`, their manifests written by
  `helpers.ts`): `served` calls `await deep.registerModel(name, endpoint)` or `await deep.registerModel(name,
  endpoint, host)` for each model its `probe.json` lists. `asker`, once it is loaded, appends an event of its own kind
  `ext.<name>.got` saying so (a store item, as the record holds every plug-in kind to: `{ key: "loaded", generation:
  1, value: { ok: true }, call: null }`), then runs each job its `probe.json` lists, one after another, with
  `deep.runner.run`, and appends what it got the same way under the job's key (`value: { ok, answer | error,
  submitted? }`), which the test reads from the record; with `submit`
  it then appends the answer as a `verdict.made` event and reports what came of that. At its conformance run nothing
  reaches the record, so it reports nothing then; once loaded it tries its first report again, a quarter of a second
  apart, until the hub takes it.

## Readings where the issue leaves a choice

The issue and the design name `deep.registerModel(name, endpoint, host)`, `model@1` with its two planted fills, a
runner job, GPU-hours, the GPU lease per host, localhost, an SSH tunnel, an authority ask, an API key kept as a secret,
the composition graph, its users and the claims a new version reopens. Where they leave a name or a shape open, this
job picked the smallest surface the design and the base imply. The implementer builds to each.

1. **`deep.registerModel(name, endpoint, host?)`**: `name` one lower-case word; `endpoint` the base URL of an
   OpenAI-compatible API (`http://127.0.0.1:<port>/v1`); `host` a name your SSH config gives. With a host, the
   endpoint is an address on that host, reached only over DeepBuild's SSH link to it, never by connecting from this
   Mac: the test listens on this Mac's port of the same number and it must see nothing. The package awaits the call,
   and lists `deep.registerModel` in `requires.preview`.
2. **What a manifest says of its model**: `"models": [{ "name": "<name>" }]`, and `"secret": "<secret name>"` on the
   row of a model that has an API key, that name being one of the manifest's `secrets` (`{ name, for }`, as at the
   base).
3. **How the hub asks a model** (the stand-in's protocol above): one `POST <endpoint>/chat/completions` per job, the
   prompt in `messages`, the job's schema as `response_format: { type: "json_schema", json_schema: { name, schema } }`,
   and with an API key `Authorization: Bearer <key>`, added by the hub from the secret, never by the package.
4. **How a job names a registered model**: `deep.runner.run({ prompt, inputs, budget: { usd }, deadline, model:
   "<name>" })`, the base's job with one more member. It resolves as at the base, `{ handle, value, cites, as_of,
   stale_at }`, `value` being what the model's content gave (the tests read that the stand-in's nonce is in it), and
   the record holds the base's `runner.answered` (`piece`, `reading`, `job`) for it.
5. **Where a cost in GPU-hours is recorded**: on the `job.ended` event of the job `runner.answered` names
   (`data.job`), as the number `cost_gpu_hours`, beside the base's `cost_usd`. It is counted from the time the job
   ran on the host's GPUs: at least the time the model held the job, at most every GPU the host lists for the time
   from the job's start to its answer.
6. **The GPU lease**: a `lease.acquired` whose `resource` is `{ host: <the host's name>, kind: "gpu", key }`, in the
   record before the job's `runner.answered`. The key isn't read.
7. **`model@1`'s kit**: `slotKits()` holds a kit with `slot: 'model@1'`, and `cleanFills` gives its reference fill.
   The tests wrap every function member of that fill and read only this: a job is among a call's arguments and
   carries its `schema` (an object) and its `deadline` (ms); an answer is an object that holds `value`, `model`,
   `usage` and `basis` somewhere in it, by those names; a failure is a rejection or an answer that holds no `value`;
   the kit measures the deadline on the real clock, so the same answer given after `2 × deadline + 1.5 s` fails; and
   the kit drives its reference fill into at least one failure. Its `planted` hold a fill whose name, message or
   rule says `canned` and one that says `verdict`, each failing under `runKit` with its own message.
8. **At install**: each model a package registers is held to `model@1`'s kit through its endpoint, so the kit's jobs
   reach the server. `extension.install` answers `{ status: "installed" }` with no `not_loaded` when it passes. A
   model that fails the kit refuses the install as every kit does at the base, the reason holding `model@1` and the
   failing case's ID (a fixture's `id`, or a seeded case's).
9. **A service and its binding** (criterion 1): the service is what a registered model's endpoint reaches on its
   host. Its binding is read from the host, never taken from the package: the address the host's `listening` fact
   (#1942, read with `ss`) gives for the endpoint's port, read when the model registers. `127.0.0.1` is localhost;
   `0.0.0.0` is wider. Both of the suite's services register as `http://127.0.0.1:<port>/v1` with the host.
10. **A refused service**: `extension.install` answers at once, never waiting for your answer, with `{ status:
    "installed", not_loaded: <why> }`: the piece is installed and not loaded, so its secret can be entered, and no
    job is sent to the service. `<why>` names the host and the port; with the ask approved and no key it also says
    `API key` or names the secret (`/api[ _-]?key/i`); with the key held and the ask not approved it names the ask by
    its handle, `ask:<id>`.
11. **The authority ask**: the first refused install raises one ask of kind `authority` (`ask.created`), its data
    naming the host and the port, with an option whose `decision` is `allow`; it is raised once however many installs
    follow. You approve it with `deep inbox answer <ask> <that option>`.
12. **The API key**: entered with `secret.enter { extension: <the piece's id>, name: <the secret's name>, value }`
    while the piece is installed and not loaded, answering `{ saved: true }`.
13. **Opening**: with the ask approved and the key held, the same `extension.install` answers `{ status:
    "installed" }` with no `not_loaded`, and the kit's jobs reach the service carrying the key.
14. **The composition graph** is read from the record, as the design's Visible says it lives there: a
    `composition.used` event `{ user, interface, provider }` for each piece whose runner job used a registered model,
    `provider` the piece that registered it, once per user and provider however many jobs. Only `user` and `provider`
    are read; `interface` is the slot's, `model@1`. A new version of the provider (the same `id` at another
    `version`, installed with `extension.install`) appends the base's `composition.reopened` `{ piece, provider,
    version }` once per such user, compared exactly.
15. **"Submitted as a verdict"** is tested through the one surface the base gives a piece to write the record:
    `deep.record.append` of a `verdict.made` event holding the model's answer. The record's writer rule refuses it
    ("verdict.made is appended only by the core, not by ext:…"), which holds at the base, so the sentence sits in a
    test that first needs the planted model registered and its job answered. The kit's own planted `verdict` fill is
    held in `kit.test.ts`.

## What was run

- On the base, each file alone through the throttle (`BASE-FAILURE.txt`): `kit.test.ts` 7 failed in 2 s (no `model@1`
  kit); `local.test.ts` 6 failed in 5 s and `host.test.ts` 5 failed in 79 s, each at an assertion on what #1944 adds
  (the base's manifest refuses `models`, so no model registers), after the world's own piece installed, loaded and
  reported, and in `host.test.ts` after the hub read the host's two GPUs through the stand-in tool, the stand-in
  servers listened on the VM at `127.0.0.1` and `0.0.0.0`, and the throwaway user was made and removed.
- `kit.test.ts`'s record is its run on the files as delivered. The other two records are their last runs with a
  hub: the one edit after them took the word `export` off ten declarations of `helpers.ts`, and the rerun after it was
  BLOCKED, since `target/debug/deep-hook` was gone from the checkout by then and the hub needs it to start.
- `tsc -p tests/acceptance/1944/tsconfig.json` passes; the studied-names check prints nothing for the folder;
  `scripts/repo-rules.mjs` passes `secrets:` and names no file of the folder.
- No implementation exists, so no hub test has been seen passing. The seven kit tests were tried once against a
  throwaway guess of a `model@1` kit kept outside the checkout and since deleted: all passed on it, and each failed
  alone when the guess dropped the rule the test names.

## Known limits

- **The Proof line** (a model served on a real GPU host behind an SSH tunnel) is the implementer's to show: this
  job's one host is a VM with no GPU, so the GPU tool and the model server are stand-ins, and no test here needs a
  real GPU.
- Criterion 1 reads a service only as a registered model's endpoint. A remote run that listens wider than localhost
  and registers nothing is not read here.
- Whether the API key truly protects the service is the service's own: the stand-in refuses requests without it, and
  the tests read that the hub's jobs carry it. A service that takes a key and checks none is not planted.
- "With their basis" is read at the kit only, as a member named `basis`; which bases exist is the implementer's.
- The one timer in `kit.test.ts` is the planted late model's own lateness, marked `// deadline:`; no test waits a
  fixed time.
- The hub's stub of the OS secret store (`DEEP_HUB_TEST_SECRETS`) holds the entered API keys in the temp home until
  the file ends; the suite writes no key's value anywhere else, and the keys are random and made at each run.
