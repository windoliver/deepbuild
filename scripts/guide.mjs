#!/usr/bin/env node
// Generates the extension guide (docs/extension-guide.md) from the published extension API
// (packages/contracts/extension-api.json) and its slot declarations (packages/contracts/hub-slots.json), the first-extension
// tier first (#351), and stamps the envelope digest of its two worked examples. `--check` is the guide's drift test, as
// skill.mjs's is the skill's: one entry per published method and per slot, none for anything the contract doesn't
// publish, each as the contract has it now. One `PASS guide` line, or one `FAIL guide: <name>: <reason>` line per
// finding; exit 1 on a finding. `--api <file>` and `--table <file>` point it at other copies of the contract. A panel's
// module, `@deepbuild/panel`, is written from crates/deep-app/panel-catalog.json, its names and props (#1425).
//   node scripts/guide.mjs [--check [--api <extension-api.json>] [--table <hub-slots.json>]]
import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const GUIDE = new URL('docs/extension-guide.md', ROOT);
const EXAMPLES = ['typescript', 'json-rpc'];

const arg = (flag) => {
  const i = process.argv.indexOf(flag);
  if (i === -1) return null;
  const value = process.argv[i + 1];
  if (!value || value.startsWith('--')) { console.log(`BLOCKED guide: ${flag} takes a file\n  Fix: node scripts/guide.mjs --check [--api <extension-api.json>] [--table <hub-slots.json>]`); process.exit(2); }
  return value;
};
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const CATALOG = new URL('crates/deep-app/panel-catalog.json', ROOT);

/** The guide's section on a panel's one module, from the panel catalog (#1425). */
function panelModule() {
  const catalog = read(CATALOG);
  const props = (c) => Object.entries(c.props).map(([name, what]) => `\`${name}\`: ${what}`).join('; ');
  return [
    '## A panel\'s module',
    '',
    `A panel imports only \`${catalog.module}\`, DeepBuild's own module, by name: \`import { View, div, v_flex } from "${catalog.module}"\`, as \`panel/main.js\` does. It never names the toolkit under it, so a change of toolkit breaks no extension. A panel that imports the toolkit, or a name off the list below, is refused at install and again at load, naming the file and line, and for a name off the list the closest name on it. The list is checked in at \`crates/deep-app/panel-catalog.json\`, with every component the toolkit has that isn't offered and why.`,
    '',
    ...catalog.core.map((c) => `- \`${c.name}\`: ${c.what}`),
    '- `needs_you`, `sessions`, `quotes`: the data the app serves a panel, as plain values. `sessions` lists each session in the sidebar\'s order as `{id, title, words, entry}`: its row\'s id is `session:<id>`, and it draws its title and its state\'s words, never an id.',
    '',
    'Its components, each with its props:',
    '',
    ...catalog.components.map((c) => `- \`${c.name}\`: ${props(c)}. For example \`${c.example}\`.`),
    '',
    'A component whose script runs per frame, such as a table drawing each cell or a list drawing each row through a callback, is never offered: a panel\'s rows are data.',
  ].join('\n');
}

/** The first-extension tier, in the order an extension reaches for them (design: A first extension). */
const TIER = ['deep.on', 'deep.registerView', 'deep.registerSource', 'deep.store', 'deep.schedule', 'deep.registerAction', 'deep.secret',
  'deep.notices.send', 'deep.send', 'deep.asks.create', 'deep.provide', 'deep.use', 'deep.readNow'];

/** What each method is for, in the design's words; the contract gives everything else in an entry. */
const DOCS = {
  'deep.on': 'Handles an event: session.start, tool.before, tool.after, prompt.submit, agent.stop, pr.opened, merged, released or schedule. A handler adds context for the agent or denies with a reason; outside DeepBuild\'s signed release, both only fill templates the manifest declares, with typed values.',
  'deep.registerCheck': 'A check kind: its runner gets a spec and the checkout and returns the run\'s outcome, the tests it ran, each failure from the tool\'s own report and the evidence. The verdict is the core\'s, never the runner\'s.',
  'deep.registerResolver': 'Answers an ask with an option and the decision that covers it. The core applies the answer only when that decision is active and of the ask\'s kind and scope; otherwise the ask reaches you.',
  'deep.registerSource': 'A source of readings, each with its unit, source and as-of time: polled from a host with a secret, a quota and a timeout, a stream read from a cursor, or an MCP tool counted as read. A polled source is one path on its host, query included, and its `parse(answer)` gets `{ status, headers, body }` and returns `{ value, unit }`: one finite number and its unit, such as `{ value: 187.25, unit: \'USD\' }`. A list or a record is no reading, unless the source declares `shape: \'series\'`: then `parse` returns `{ values, unit }`, up to 10,000 named numbers a call, which the hub keeps as one batch, each bound as `reading:<source>#<name>`. `while_shown: { every }`, at least 10 s, is a cadence the hub runs only while a view that binds the source is shown; one its quota can\'t serve is refused at install. A source\'s readings over time are its history, which the hub keeps: a chart draws from them, so an extension needs no source per point. A library source (`variant: \'library\'`, asset.library@1, #1731) names its one host in the manifest, which the install grants, and gives `search(ctx, {words, kind, size_m, license, limit})` and `fetch(ctx, {id})`: they read the library\'s API through `ctx.fetch`, the hub\'s call to that host, and the hub downloads every file a fetch names, so a library\'s rows reach the search of `deep_kinds`, and its licenses the fetch of `deep_job` and the evidence store with no byte through the extension.',
  'deep.registerStateSource': 'State outside a repo that a workspace keeps: read() returns its items, compare(item, expected) the difference from what was expected, and undo(change) a plan to undo a change, or that it cannot.',
  'deep.registerChannel': 'A way to reach you, such as your phone, a chat app or email: deliver({ summary, link, thread_key }) says delivered, stalled or timed out, and receive() gives an answer with its proof, which the hub checks and decides what it counts as.',
  'deep.channel.fetch': 'A channel\'s one call to its own service: a GET or POST to a path on the host the channel was granted, answered through the hub.',
  'deep.work.fetch': 'A work or library source\'s one call to its provider, as its context\'s `fetch`: a GET or POST to a path on the source\'s host, with its secret and under its quota, answered through the hub.',
  'deep.source.ask': 'An extension asks a model source its manifest lists for a reply to a prompt, and a running check may add `frame`, the hash of a frame its play drew, which the hub sends as its picture. The hub makes the call, from a recording when replaying, and the extension gets the answer\'s status and body, or no answer and why; it never reaches the network itself.',
  'deep.registerPort': 'An extension\'s side of a piece\'s port: `entries` and `rows`, the entries and occurrence rows it takes, and `sources`, the sources it gives for readings in, each one the extension registers. The piece must list each of them, and the port carries what the piece lists, which may be more. `sound` says whether its gear makes sound, which makes the extension a device gate owner whatever the document says. Registering opens nothing: a port opens only after a person clicks Connect on the app\'s prompt, and sends only while the piece plays live and forward, never on a seek, a replay or an export.',
  'deep.registerDevice': 'A device bridge: gear the input seam doesn\'t read, such as a phone used as a tilt controller, streamed into a piece\'s device controls. `class` is a registered device class or the extension\'s own `ext.<extension>.<name>@major`, whose `bridge` gives its integer fields, its `bytes` (at most 256), each field\'s `range`, `max_per_step` and `class`; it passes the class kit at install with a fixture recorded from the bridge, behind the access word `device:<class>`. The hub stamps each entry from its arrival as the extension\'s, from its connection and never with a gesture serial, checks its bytes against the layout and delivers it only to device controls whose `from` names the extension on the piece you focused; entries for any other piece are dropped and counted in `device.dropped`.',
  'deep.registerEnvironment': 'An environment a check runs against: up(spec, lease, checkout) starts it and returns a handle, down(handle) stops it.',
  'deep.lease': 'Leases a resource of a declared lease.kind@1 kind, the core\'s or one a manifest declares, exclusive or shared, held by the package itself: the grant, or the refusal naming the holder.',
  'deep.registerView': 'A JavaScript panel in the app, in the sidebar, the home screen, a tab or the line, under an empty policy plus DeepBuild\'s modules. `view` adds its pages, each opened from ⌘K with one parameter (a page per stock: `{ name: "Stock", param: "symbol", values }`, given to the panel\'s `init` as `props.page`), its ⌘K commands, each running one of its actions, and `binds`, the readings it shows (`reading:<source>` or `reading:<source>#<series>`), which Read now and while-shown cadences go by. A panel never calls the network itself: it reads what its sources read, and a panel that fetches is refused at install.',
  'deep.readNow': 'Reads every source a view binds again now, each through its own quota.',
  'deep.registerIndex': 'An index over the wiki: upsert claims, search with hits that name their sources, drop a source and rebuild from pages. The hub re-attaches each hit\'s provenance from the claim records, never from the index.',
  'deep.registerAdapter': 'An agent adapter: it maps the agent\'s hooks, delivers answers by the routes its caps allow, and names what it can\'t do rather than doing nothing.',
  'deep.registerRoute': 'An HTTP route served on 127.0.0.1, which reaches the package only once you turn it on.',
  'deep.record.append': 'Appends one of the package\'s own event kinds to the record.',
  'deep.record.query': 'Reads the record: the core\'s event kinds and the package\'s own, only those its grant names.',
  'deep.evidence.put': 'Stores a file as evidence and returns its SHA-256.',
  'deep.asks.create': 'Raises an ask: a question only you can answer, with its options, its deadline and its default.',
  'deep.config.get': 'Reads one of the package\'s settings.',
  'deep.notices.send': 'Sends a notice you asked for, citing fresh readings, once per key.',
  'deep.store': 'The extension\'s own data, kept in the record under a kind and a schema that only moves forward.',
  'deep.store.put': 'Writes one item of the extension\'s own store under its key, checked against the store\'s schema and tied to the action call that wrote it.',
  'deep.store.get': 'Reads the latest item of the extension\'s own store under a key, or nothing when there is none.',
  'deep.store.list': 'Reads the latest item under every key of the extension\'s own store.',
  'deep.schedule': 'Runs a job on a cadence: never overlapping, with a deadline per run and one catch-up run after sleep.',
  'deep.schedule.read': 'Reads a source the job declared among its readings, for the run under way: a job calls it as its context\'s `read`, and outside a run it is refused. Listing `deep.schedule` in `requires.preview` covers it.',
  'deep.secret': 'A handle to a secret: the hub adds its value to the request, and the extension never sees it.',
  'deep.send': 'Anything that leaves your machine for a person: an ask, or a standing rule. A send through a host its grant doesn\'t name is refused, and its first refusal asks you once, on the trusted path, to grant that host to this copy of the package; after your yes, its next send through that host goes out. The refused send isn\'t sent again on its own.',
  'deep.provide': 'An output other pieces may use, by its interface name@major: readings, actions, notice kinds, views or checks.',
  'deep.use': 'An output interface another piece provides, resolved by type to an installed provider, the one `from` names first; typed and pinned to a version.',
  'deep.read': 'Reads an output interface the package uses, through the provider the hub wired the use to: its value at the minor the use was built against, with a handle its model jobs may take, or missing when none provides it.',
  'deep.call': 'Calls an action output the package uses, through its edge: a read runs, and a change or a send asks you first, naming the calling package; it never borrows the provider\'s grant.',
  'deep.fetch': 'An outside call the hub makes for the package, only to a host its grant names and within that host\'s quota.',
  'deep.terminal.open': 'Opens a terminal the hub hosts for the package under run-as-you: its program, folder, size and title; its input comes only from the panel you focused.',
  'deep.terminal.list': 'The package\'s own hosted terminals, each with its run and process.',
  'deep.terminal.read': 'Reads a hosted terminal\'s output from an offset, in pages.',
  'deep.terminal.close': 'Closes a hosted terminal: stops its program and host process and removes its log and checkpoint.',
  'deep.runner.run': 'A model job on your own agent, headless on your plan, with its inputs by handle, a budget in USD and a deadline in ms. Each handle is checked against the extension\'s grant before the job starts. The job answers one JSON object, `{ value, cites }`; the extension gets a reading, `{ handle, value, cites, as_of, stale_at }`, as old as the oldest reading it cites, citing only handles its grant reaches. A job that fails rejects with its stop cause, never with text. With `model`, the name a loaded piece registered with `deep.registerModel`, the job runs on that model instead, under a GPU lease on the machine that serves it, and its `job.ended` records its cost in GPU-hours; the piece becomes a user of the piece that registered the model.',
  'deep.registerModel': 'A model the runner can use: its name, one per name and one its manifest lists under `models`, the `http://127.0.0.1:<port>/v1` address its OpenAI-compatible API answers at on the machine that serves it, and that machine when it is one of your hosts, a name your SSH config gives. DeepBuild reaches a host\'s service only through its own SSH tunnel. A service that listens wider than localhost is used only once you approve its authority ask and an API key protects it, the secret the manifest names on the model\'s row. At install each model is held to `model@1`\'s kit through its endpoint. A row with `provider: "images@1"` is an image model instead: its `model` ID, `license`, `sizes`, `timeout`, `max_bytes`, `concurrent` and, for a hosted one, `usd` per picture, at an https endpoint or plain http on loopback. At install two seeded prompts qualify it, and it joins each job kind that turns pictures into outputs, such as `drawing` and `texture`, as the tool `<name>@<version>`.',
  'deep.canvas.read': 'For a check runner: a canvas revision\'s evaluated values by stable ID at the times it names, with their content keys and a coverage block, read only and only for the documents its grant names. A pass built on a read holds only with those keys as its evidence.',
  'deep.canvas.play': 'For a check runner: a piece played headless in a replica on its virtual clock, a step at a time, from a seed and entries the running check\'s input gives (its seed or hash(it, i) for one of its runs, one of its bots, or a track it gives or a play of this run recorded), as the writer bot, and only for the documents its grant names. It answers the recorded track by hash, the values at the paths asked for at each step, any trap, each step\'s time and fuel and the frames asked for by hash; frames are evidence, never values. With `sees`, it draws the frames a player sees at those steps through the piece\'s camera, each by hash with the fingerprint of the machine that drew it. A pass built on plays holds only with every run played, its track among its evidence and values read.',
  'deep.canvas.replicas': 'For a check runner: how many of its runs it may play at once, as many as it asks up to what the machine\'s replica lease grants from its performance cores and free memory, and why. Checks running at once share that bound, and each play waits its turn for a replica, first asked first played, so no check holds every replica while another waits.',
  'deep.registerAction': 'What panels, your words and agents\' MCP tools can do to the extension\'s data. It declares read, change or send, and a change or send returns its report.',
  'deep.registerJob': 'An offline job kind, one per name: its params schema, its outputs, its key (hash of the tool\'s name@version, the canonical params and each input\'s hash), the output checks an output passes before any item names it, and the fixtures a tool must qualify on.',
  'deep.registerJobTool': 'A tool for a registered kind, pinned by name@version, its files the program the hub runs outside its process. It joins the kind once it writes each qualification fixture\'s expected bytes, and stays the build it qualified as. A tool that calls a provider names its one host as `provider` in its manifest\'s `job_tools` entry; each run gets `call: {provider, key, journal}` on stdin, and the tool appends `{key, provider}` to the journal before its request leaves and `{key, provider, task}` when the provider answers. A key whose journal holds a call and whose outputs aren\'t kept is never run again: it is BLOCKED with one unblock ask.',
};

const typeOf = (schema) => {
  if (schema.enum) return schema.enum.map((v) => `\`${v}\``).join(' · ');
  if (schema.pattern) return `${schema.type}, \`${schema.pattern}\``;
  return schema.type ?? 'any';
};
/** One method's entry: its heading, its release and stability, what it is for, and its parameters. */
function method(entry) {
  const params = Object.entries(entry.params?.properties ?? {});
  const required = new Set(entry.params?.required ?? []);
  return [
    `### \`${entry.method}\``,
    '',
    `${entry.since === 'R1' ? 'In R1' : `Arrives in ${entry.since}`} · ${entry.stability} · \`${entry.digest}\`${entry.variants ? ` · variants: ${entry.variants.map((v) => `\`${v}\``).join(', ')}` : ''}`,
    '',
    DOCS[entry.method] ?? '',
    ...(params.length ? ['', '| Parameter | Type | Required |', '|---|---|---|', ...params.map(([name, schema]) => `| \`${name}\` | ${typeOf(schema)} | ${required.has(name) ? 'yes' : 'no'} |`)] : []),
  ].join('\n');
}
const slotName = (row) => `slot ${row.method}${row.variant ? `, ${row.variant}` : ''}`;
const slotRow = (row) => `| \`${row.method}\` | ${row.variant ? `\`${row.variant}\`` : '-'} | \`${row.interface}\` | ${row.fills} | ${row.kit ? `\`${row.kit}\`` : 'none'} | ${row.planted.map((p) => `\`${p}\``).join(', ') || 'none'} | ${row.since} |`;

/** The guide: its text, and each entry by name (a method, or `slot` and its method and variant) with its text. */
function render(api, table) {
  const tier = TIER.map((name) => api.find((e) => e.method === name)).filter(Boolean);
  const rest = api.filter((e) => !TIER.includes(e.method));
  const entries = new Map([...tier, ...rest].map((e) => [e.method, method(e)]));
  for (const row of table) entries.set(slotName(row), slotRow(row));
  const text = [
    '# The extension guide',
    '',
    '<!-- Generated by `node scripts/guide.mjs` from packages/contracts/extension-api.json and packages/contracts/hub-slots.json; edit those, or the script\'s text, never this file. The lint lane\'s `node scripts/guide.mjs --check` fails when it drifts from them. -->',
    '',
    'A package is a folder: `deepbuild.json`, its manifest in the one package envelope (an `owner/name` ID, a version, the digest of its files and, when signed, its publisher\'s key and signature), and its code: `index.ts` for TypeScript, or an executable `main` that speaks JSON-RPC 2.0 on stdio in any language. Every package outside DeepBuild\'s signed release runs sandboxed, out of process, whoever wrote it. Each method below is marked with the release it arrives in; a preview method can still change before a shipped piece of its release calls it.',
    '',
    'The installer refuses a package whose digest isn\'t its files\', whose signature doesn\'t verify, or whose key isn\'t the one trusted for it; one that replaces a piece of the trusted ring (`app-shell`, `canvas-core`, `supervisor`, `installer`) or the done gate; one that conflicts with an installed package (`conflicts`); one that registers a check kind an installed package holds without declaring it `replaces` it; one an agent built, or a project\'s pack, that replaces what an installed package holds or DeepBuild ships without your approval of its exact digest and list; and one that runs on a contract version (`kernel`) the core doesn\'t publish.',
    '',
    '## Two worked examples',
    '',
    'The same check twice, `ext.<plugin>.relative`: it passes when every input a check names is a path inside the checkout, and fails naming each one that isn\'t. Each folder\'s `example.json` lists the runs it answers.',
    '',
    '- [`extension-guide/typescript`](extension-guide/typescript/): `index.ts`, calling `deep.registerCheck` in-process style through the `deep` object the host hands it.',
    '- [`extension-guide/json-rpc`](extension-guide/json-rpc/): `main`, a Python program that answers the host\'s `load` by calling `deep.registerCheck` over JSON-RPC, then answers each `run`.',
    '',
    'And an extension, [`extension-guide/plugin`](extension-guide/plugin/): a weather panel with a source behind a secret, a store, two actions, a schedule that sends a notice, a view with a page per city and a ⌘K command, its panel in `panel/main.js`, and its own tests in `tests/`.',
    '',
    '## The manifest',
    '',
    '`deepbuild.json` holds `id`, `version`, `digest` and `access.words` (`hosts` for a source\'s host, `agent` for model jobs), then every name the package adds, each `ext.<plugin>.<name>` with `<name>` in lower-case letters, digits and underscores (`ext.stocks.quote_nvda`, never `ext.stocks.quote.nvda`): `stores`, `actions`, `notices`, `checks` and `events` as lists of names; `secrets` as `{ name, for }`; `sources` as `{ name, variant }`. `requires.preview` lists every preview method its code calls, or the call is refused. Nothing else goes in it: a view, a schedule and a source\'s host and quota are declared in code, and the hosts it may reach are granted at install.',
    '',
    'To build one, copy the folder, write `packageDigest` of it into `deepbuild.json`\'s `digest`, and point a `main`\'s `#!/usr/bin/env` line at its interpreter. Then install it, run its conformance, load it, and run its check.',
    '',
    '## A package\'s own tests',
    '',
    'Put them in `tests/`, each file named `*.test.ts` or `*.test.mjs`. A file\'s default export is an object of named tests, each an async function given `t`: `t.call(action, input)` calls one of the package\'s actions as the app would and returns its output, `t.read(source)` reads one of its polled sources through the hub, and `t.now()` is the hub\'s clock. A test fails by throwing; `node:assert` works. DeepBuild runs them in the package\'s sandbox on recorded source calls and a clock it controls, never live.',
    '',
    panelModule(),
    '',
    '## A first extension',
    '',
    '<a id="a-first-plug-in"></a>',
    '',
    `Most extensions need few methods. Start with these ${tier.length}, in this order.`,
    '',
    tier.map((e) => entries.get(e.method)).join('\n\n'),
    '',
    '## The rest of the API',
    '',
    rest.map((e) => entries.get(e.method)).join('\n\n'),
    '',
    '## Slots',
    '',
    'Each kind of thing a package registers fills a slot: its interface with a frozen digest, how many pieces may fill it, its kit in the conformance package and the planted wrong fills that kit must fail. A second fill of a slot that takes one is refused at install unless its manifest says it replaces the first.',
    '',
    '| Method | Variant | Interface | Fills | Kit | Planted wrong fills | Since |',
    '|---|---|---|---|---|---|---|',
    ...table.map(slotRow),
    '',
  ].join('\n');
  return { text, entries };
}
/** The entries a guide's text holds: each method by its heading, each slot by its table row's method and variant. */
function parse(text) {
  const entries = new Map();
  const sections = text.split(/^(?=### `)/m).slice(1);
  for (const s of sections) entries.set(/^### `([^`]+)`/.exec(s)[1], s.split(/\n\n## /)[0].trimEnd());
  for (const line of text.split('\n')) {
    const row = /^\| `(deep\.[^`]+)` \| (?:`([^`]+)`|-) \|/.exec(line);
    if (row) entries.set(`slot ${row[1]}${row[2] ? `, ${row[2]}` : ''}`, line);
  }
  return entries;
}

const api = arg('--api') ? read(arg('--api')) : read(new URL('packages/contracts/extension-api.json', ROOT));
const table = arg('--table') ? read(arg('--table')) : read(new URL('packages/contracts/hub-slots.json', ROOT));
const want = render(api, table);
if (process.argv.includes('--check')) {
  const have = parse(readFileSync(GUIDE, 'utf8'));
  const fails = [];
  for (const [name, text] of want.entries) {
    if (!have.has(name)) fails.push(`${name}: the contract publishes it, and the guide has no entry for it`);
    else if (have.get(name) !== text) fails.push(`${name}: its guide entry differs from what the contract publishes`);
  }
  for (const name of have.keys()) if (!want.entries.has(name)) fails.push(`${name}: the guide has an entry for it, and the contract doesn't publish it`);
  for (const name of api.map((e) => e.method).filter((m) => !DOCS[m])) fails.push(`${name}: scripts/guide.mjs says nothing of what it is for`);
  if (!fails.length && readFileSync(GUIDE, 'utf8') !== want.text) fails.push('docs/extension-guide.md: its text differs from what scripts/guide.mjs writes');
  for (const f of fails) console.log(`FAIL guide: ${f}\n  Fix: run node scripts/guide.mjs and commit docs/extension-guide.md`);
  if (!fails.length) console.log(`PASS guide: docs/extension-guide.md has one entry per published method (${api.length}) and slot (${table.length}), each as the contract has it`);
  process.exitCode = fails.length ? 1 : 0;
} else {
  const missing = api.map((e) => e.method).filter((m) => !DOCS[m]);
  if (missing.length) { console.log(`FAIL guide: ${missing.join(', ')}: scripts/guide.mjs says nothing of what each is for`); process.exit(1); }
  writeFileSync(GUIDE, want.text);
  // Each example's envelope digest, as its build would write it.
  const { packageDigest } = await import('../packages/extension-host/dist/index.js');
  for (const name of EXAMPLES) {
    const folder = new URL(`docs/extension-guide/${name}/`, ROOT);
    const manifest = read(new URL('deepbuild.json', folder));
    writeFileSync(new URL('deepbuild.json', folder), `${JSON.stringify({ ...manifest, digest: packageDigest(folder.pathname) }, null, 2)}\n`);
  }
  console.log(`wrote docs/extension-guide.md: ${api.length} methods, ${table.length} slots`);
}
