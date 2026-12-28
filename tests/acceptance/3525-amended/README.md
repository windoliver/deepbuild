# Acceptance tests for #3525, amended criteria

Written blind from issue #3525 (as amended 2026-12-03), the design sections it links, `AGENTS.md` and the base commit
b134dd38f, with no implementation seen. The implementer doesn't edit these files; a dispute goes to this job's blind
redraft.

## Criteria and files

| ID | File | What it asserts |
|---|---|---|
| `#3525.0c68e8b9` | `forms.test.ts` | Every form in `deep_kinds`' `op` enum, as `tools/list` gives it at run time, is called over `deep mcp` on a fixture hub with a fixture library serving one model. Afterwards the record holds no new `ask.*`, `job.*`, `evidence.*`, `asset.*`, `doc.*`, `canvas.*`, `revision.*`, `run.*`, `process.*`, `library.*` or `pack.*` event, no process was started under the hub or `deep mcp`, and the evidence store holds no new file, with the cached-by-hash exceptions below. The second test runs the same check through a planted `deep mcp` whose `deep_kinds` still takes `fetch`, and expects a failure that names the model and its glTF's hash. |
| `#3525.32723ce2` | `tokens.test.ts` | At `f11dcfe02` against `f11dcfe02^1`, by `gpt-tokenizer` o200k_base: `deep_kinds`' entry got smaller by at least the tokens of the first parent's `fetch` fields, the merge's `deep_kinds` keeps none of those fields unchanged, and the sum over every listed tool, each counted whole as JSON, is no larger. The second test copies the fields back into the merge's list and expects a failure naming both entry counts. |

Helpers: `world.ts` (hub, fill, `deep mcp`, record, store, process watch, the forms check), `library.ts` (the one-model
library), `planted/fetching-mcp.mjs` (the plant), `commits.ts` (the lists at the two commits and the token check).
Proof JSON goes to `$TMPDIR/deep-3525-amended-proof/`.

## Run

```sh
npm ci && npm run build --workspaces
NO_COLOR=1 npx vitest run tests/acceptance/3525-amended/ --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3525-amended/tsconfig.json
```

Needs `openssl` and `git` with history (`f11dcfe02` and its first parent). Hub folders go under `/tmp/dh3525-*`.
Everything is removed after its file. Nothing leaves 127.0.0.1, and processes are stopped by PID.

## Expected

- `forms.test.ts` at base b134dd38f: the first test fails at its own assertion. The base's `fetch` form brings
  `oak-stool` in: `evidence.stored` events and new store files for its `.gltf` and `.bin`, each named as the model's
  bytes. The plant test passes there too, because the plant forwards `fetch` to the base's own form. On a correct
  work, both tests pass.
- `tokens.test.ts` reads two fixed commits, not the running tree. So it reads the same at base and at the work's
  head: it passes if PR 3716's merge meets the criterion, and the plant always fails. If either commit is missing
  from the clone, it fails `BLOCKED: ...`.

## The world (`#3525.0c68e8b9`)

- A real hub (`deep hub run`) runs in a temp home. The fill is #1731's `fixtures/shelf`, copied and installed with
  `deep install`. It talks to a local HTTPS library (`library.ts`, test CA via `NODE_EXTRA_CA_CERTS`) that serves one
  CC0 model, `oak-stool`: a glTF box, its `.bin` and a thumbnail. Over the cli socket, setup turns the library on and
  sets a standing rule `library.rule {licenses: [CC0-1.0]}`. That way a `fetch` that is still there brings the asset in
  with no ask, and the check can name the asset.
- A first `deep_kinds list` runs before the snapshot. That first lookup starts the canvas core and installs the
  shipped packs. The criterion exempts those packs, and the core is the hub's own reader, not something a form
  starts. Every form, `list` included, is then called after the snapshot.
- Arguments per form: `list`, `gallery`, `sheet` and `step_ceilings` take none. `search` gets `query: "a"`, `word`
  gets `word: "box"`, and `field` gets `path: "patch"`. `closure` gets the listing's first `field_lists` name, else
  `camera@1.projection`. `read` gets the gallery's first example hash, else a guide a search hit names. `assets` gets
  `query: "stool"`. `fetch` gets the library and the model id. `bindings` names a document and logic item that don't
  exist (see Open). Any answer, refusals included, is accepted: the check is what changed. A form in the enum
  this job didn't know (the work added `coverage`) gets schema-valid arguments from the listed schema: `op` alone,
  each nullable field left null, any non-nullable field its enum's first value or an empty value of its type. Only a
  field of a type that can't be built that way fails `BLOCKED: ...`, naming the form.

## Reading of the criterion

- **The store** is the hub's content-addressed evidence store, `~/.deepbuild/evidence/<2 hex>/<62 hex>`. A new file
  passes only if its path, joined, is the SHA-256 of its bytes and that hash is either a thumbnail the `assets` call
  returned or a file of a shipped pack: any file under `packs/`, or any `sha256`/`hex` asset in a `pack.json` there.
  A new file holding the model's bytes always fails, named. The store's journal `records.jsonl` isn't a stored file
  and isn't judged.
- **The record**: #1731's thumbnail cache records `evidence.stored` for each thumbnail it keeps. Such an event, for a
  hash in the allowed cached set, is read as part of the same exception. Any other event of the kinds listed above
  fails, named.
- **Processes**: the process tree under the hub and `deep mcp` is sampled every 100 ms while the forms are called. A
  PID that wasn't there before fails, named, unless its command is an OS probe under `/bin`, `/usr/bin`, `/sbin` or
  `/usr/sbin` (for example `security` for the keychain, or `ps`).

## The plants

- `#3525.0c68e8b9`: `planted/fetching-mcp.mjs` is a test-applied stand-in. It runs the real `deep mcp` as its child
  and relays every line. When the real `deep_kinds` lists no `fetch`, the stand-in adds `fetch` (with `library` and
  `id`) to the `tools/list` entry. It then answers a `fetch` call itself: it downloads the record's files from the
  library and writes them into the evidence store under their hashes. When the real tool still lists `fetch`, as at
  base, it forwards the call. In both cases the check must name `oak-stool` and its glTF hash.
- `#3525.32723ce2`: `copyFieldsBack` takes the merge's list and puts the first parent's `fetch` fields (properties
  whose description starts `fetch:`, and their `required` entries) back into `deep_kinds`. The same `judge` must fail
  it, naming the planted entry's count and the first parent's.

## The lists at the two commits (`#3525.32723ce2`)

For each commit, `git archive <rev> packages/hub` is unpacked into a temp folder, with `node_modules` linked to the
clone's. Each `src/*.ts` is transpiled with the repo's `typescript` (`transpileModule`, ESM), and a child `node`
prints that commit's `toolList()` with no `DEEP_*` in its environment. With no hub reachable, `deep mcp`'s
`tools/list` answers exactly that list. The fetch fields' tokens are the first parent's `deep_kinds` entry minus the
same entry with those fields removed.

## Open (not settled here)

- `bindings` gets schema-valid arguments for a document that doesn't exist. A real logic item needs a shown document
  with a built module, which a blind job can't build within its time. The call still runs through the form, and its
  answer isn't judged.
- Whether the `evidence.stored` events of cached thumbnails count as "new evidence" in the record: read here as part
  of the amendment's cached-by-hash exception.
- Running the first lookup before the snapshot: it moves the canvas core's start and the shipped packs' install out
  of the window. A work whose every lookup starts a new process still fails.
- If the merge's `toolList()` needs a module that the clone's `node_modules` lacks, the token test reads `BLOCKED`,
  naming it.
