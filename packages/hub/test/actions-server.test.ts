// #824: deep-hook's deep-actions server, which `deep setup` now writes, serves what `deep mcp actions` serves. Both run
// as the same agent's servers against one real hub with a plug-in installed (#363's world), and each request gets the
// same answer from both; a tool text is compared as the JSON it holds. Its data file matches the hub's tool list.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { pkg, requestId } from '../../../tests/acceptance/363/helpers.ts';
import { hubWorld, REPO, type HubWorld, type Line } from '../../../tests/acceptance/363/hub.ts';
import { CODES } from '../src/codes.js';
import { hookResources } from '../src/llms.js';
import { actionToolList, instructionsFor, leanData, toolList } from '../src/tools.js';

const HOOK = join(REPO, 'target/debug/deep-hook');
const SERVERS = { node: [process.execPath, join(REPO, 'packages/cli/dist/main.js'), 'mcp', 'actions'], rust: [HOOK, 'mcp', 'actions'] } as const;
type Side = keyof typeof SERVERS;

/**
 * One request to this side's server, a child of the world's agent stand-in, as #363's Agent.request sends it. A
 * server holds its hub connection from its first call, so a test of where it connects names a server of its own.
 */
async function ask(w: HubWorld, side: Side, method: string, params?: Line, id: unknown = `${side}-${method}`, server = `actions-${side}`): Promise<Line> {
  // The stand-in takes any server's argv; #363's Agent names only its own two, so its send is called directly.
  const send = (w.agent as unknown as { send(c: Line, ms: number): Promise<Line> }).send.bind(w.agent);
  const line = id === undefined ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id, method, params };
  const r = await send({ op: 'mcp', server, argv: SERVERS[side], line, timeoutMs: 90_000 }, 95_000);
  return (r.reply ?? {}) as Line;
}
/** A reply with its ID dropped and each tool text read as the JSON it holds. */
function shape(reply: Line): Line {
  const { id: _id, ...rest } = reply;
  const read = (text: unknown) => { try { return JSON.parse(String(text)); } catch { return text; } };
  const result = rest.result as Line | undefined;
  if (Array.isArray(result?.content)) result.content = result.content.map((c: Line) => ({ ...c, text: read(c.text) }));
  if (Array.isArray(result?.contents)) result.contents = result.contents.map((c: Line) => ({ ...c, text: read(c.text) }));
  return rest;
}

async function sentToThisHub(address: string, body: () => Promise<void>): Promise<void> {
  const file = join(w.agent.home, '.deepbuild', 'config.json');
  const kept = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
  const config = kept ? JSON.parse(kept) : {};
  config.hub = { ...config.hub, address, use: { [realpathSync(w.session.cwd)]: `unix:${w.hub.socket}` } };
  writeFileSync(file, JSON.stringify(config));
  try {
    await body();
  } finally {
    if (kept === undefined) rmSync(file); else writeFileSync(file, kept);
  }
}

let w: HubWorld;
beforeAll(async () => {
  if (!existsSync(HOOK)) throw Error(`BLOCKED: build deep-hook first (cargo build -p deep-hook): ${HOOK}`);
  w = await hubWorld([await pkg('rules', { probe: { case: 'fixed' } })]);
  for (const side of ['node', 'rust'] as const) {
    await ask(w, side, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'actions-server', version: '0' } });
    await ask(w, side, 'notifications/initialized', {}, undefined);
  }
}, 240_000);

describe('deep-hook mcp actions answers as deep mcp actions does', () => {
  it('its data file is the hub\'s action tools, codes and instructions', async () => {
    const file = JSON.parse(readFileSync(join(REPO, 'crates/deep-hook/src/actions.json'), 'utf8'));
    expect(file, 'run node scripts/actions-server.mjs after building the hub, and rebuild deep-hook').toEqual({ tools: actionToolList(), codes: CODES, instructions: instructionsFor('deep-actions') });
    const deep = JSON.parse(readFileSync(join(REPO, 'crates/deep-hook/src/deep.json'), 'utf8'));
    expect(deep, 'run node scripts/actions-server.mjs after building the hub, and rebuild deep-hook').toEqual({ tools: toolList(), instructions: instructionsFor('deep') });
    const resources = JSON.parse(readFileSync(join(REPO, 'crates/deep-hook/src/resources.json'), 'utf8'));
    expect(resources, 'run node scripts/actions-server.mjs after building the hub, and rebuild deep-hook').toEqual(hookResources());
    const lean = JSON.parse(readFileSync(join(REPO, 'crates/deep-hook/src/lean.json'), 'utf8'));
    expect(lean, 'run node scripts/actions-server.mjs after building the hub, and rebuild deep-hook').toEqual(leanData());
    const { generate } = (await import(pathToFileURL(join(REPO, 'scripts/skill.mjs')).href)) as { generate: () => { instructions: { lean: unknown } } };
    expect(leanData(), 'run node scripts/skill.mjs after changing an adapter\'s facts').toEqual(generate().instructions.lean);
  });

  it.each([
    ['initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'again', version: '0' } }],
    ['ping', {}],
    ['tools/list', {}],
    ['resources/list', {}],
    ['resources/read', { uri: 'deep://codes/required' }],
    ['resources/read', { uri: 'deep://codes/nothing' }],
    ['tools/call', { name: 'no_such_tool', arguments: {} }],
    ['tools/call', { name: 'find_actions', arguments: { query: null } }],
    ['tools/call', { name: 'find_actions', arguments: { query: 'rules', extra: 1 } }],
    ['no/such/method', {}],
  ] as const)('%s %j', async (method, params) => {
    const [node, rust] = await Promise.all([ask(w, 'node', method, params), ask(w, 'rust', method, params)]);
    expect('result' in node || 'error' in node, `deep mcp actions answered: ${JSON.stringify(node)}`).toBe(true);
    // What an agent reads, its texts and structuredContent alike, and a hook's failure signature is taken from, is the
    // same to the byte, its ID aside (read before shape reads the texts as JSON in place).
    const bytes = (reply: Line) => JSON.stringify({ ...reply, id: null });
    expect(bytes(rust)).toBe(bytes(node));
    expect(shape(rust)).toEqual(shape(node));
  }, 120_000);

  it('a session in a worktree sent to a dev hub (hub.use) reaches that hub, as deep mcp does', async () => {
    // The default address leads nowhere; only the worktree's entry names the hub that knows the session.
    await sentToThisHub(`unix:${join(w.agent.home, 'nowhere.sock')}`, async () => {
      const r = await ask(w, 'rust', 'tools/call', { name: 'find_actions', arguments: { query: null } }, 'rust-use', 'actions-rust-use');
      expect(r.result?.isError, JSON.stringify(r).slice(0, 800)).toBe(false);
    });
  }, 120_000);

  it('hub.use reaches the dev hub even when hub.address isn\'t unix:<absolute path>, on both', async () => {
    await sentToThisHub('tcp:nowhere', async () => {
      for (const side of ['node', 'rust'] as const) {
        const r = await ask(w, side, 'tools/call', { name: 'find_actions', arguments: { query: null } }, `${side}-use-bad-address`, `actions-${side}-use-bad-address`);
        expect(r.result?.isError, `${side}: ${JSON.stringify(r).slice(0, 800)}`).toBe(false);
      }
    });
  }, 180_000);

  it('a plug-in action that throws is a failed call on both, not the hub unavailable', async () => {
    for (const side of ['node', 'rust'] as const) {
      const r = await ask(w, side, 'tools/call', { name: 'call_action', arguments: { action: 'ext.rules.boom', request: requestId(), input: JSON.stringify({ symbol: 'NVDA' }) } });
      expect(r.result?.isError, `${side}: ${JSON.stringify(r).slice(0, 800)}`).toBe(true);
      expect(r.result?.structuredContent, side).toMatchObject({ status: 'failed' });
    }
  }, 180_000);
});

function llmsLines(side: Side, spec: string | undefined, config?: string): { checks: string; packs: string } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'deep-llms-')));
  try {
    const home = join(root, 'home');
    const folder = join(root, 'work');
    mkdirSync(join(home, '.deepbuild', 'packs'), { recursive: true });
    mkdirSync(join(folder, '.deepbuild'), { recursive: true });
    writeFileSync(join(home, '.deepbuild', 'packs', 'a.json'), JSON.stringify({ ref: 'acme.maps@1.0.0' }));
    if (config !== undefined) writeFileSync(join(home, '.deepbuild', 'config.json'), config);
    if (spec !== undefined) writeFileSync(join(folder, '.deepbuild', 'done.yaml'), spec);
    const [bin, ...args] = SERVERS[side].slice(0, -1) as [string, ...string[]];
    const lines = [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'llms', version: '0' } } },
      { id: 2, method: 'resources/read', params: { uri: 'deep://llms.txt' } },
    ].map((line) => `${JSON.stringify({ jsonrpc: '2.0', ...line })}\n`).join('');
    const r = spawnSync(bin, args, { cwd: folder, input: lines, encoding: 'utf8', timeout: 60_000, env: { HOME: home, PATH: process.env.PATH, TMPDIR: root } });
    const reply = r.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Line).find((line) => line.id === 2);
    const text = String(reply?.result?.contents?.[0]?.text ?? `${side} gave no page: ${r.stdout}${r.stderr}`);
    const line = (name: string) => text.split('\n').find((l) => l.startsWith(`${name}: `)) ?? text;
    return { checks: line('Spec checks'), packs: line('Packs') };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const UNREAD = 'Spec checks: unknown: .deepbuild/done.yaml could not be read here; open it for its checks.';
const SPECS: [string, string | undefined, string][] = [
  ['no spec', undefined, 'Spec checks: none: this folder has no .deepbuild/done.yaml, so no check can decide a task here; propose one with deep_propose.'],
  ['an empty spec', '', 'Spec checks: none: .deepbuild/done.yaml names no check.'],
  ['block style, quotes, comments and scalars', 'claims:\n  done:\n    checks: # needed\n    - unit\n    - \'it\'\'s\'\nchecks:\n  unit:\n    run: |\n      npm test # all\n\n      echo "x: y"\n  "lint two": { run: "a # b" }\n', 'Spec checks: unit, lint two, it\'s; a done claim needs unit, it\'s.'],
  ['flow style over lines', 'checks: {\n  a: {}, # one\n  b: { run: "x",\n    kinds: [p, q] }\n}\n', 'Spec checks: a, b.'],
  ['one JSON object', '{ "claims": { "done": { "checks": ["a"] } }, "checks": { "a": {}, "b": null } }', 'Spec checks: a, b; a done claim needs a.'],
  ['CRLF lines and names past ASCII', 'checks:\r\n  café: {}\r\n  test[unit]: {}\r\n', 'Spec checks: café, test[unit].'],
  ['conflict markers', 'checks:\n<<<<<<< HEAD\n  a: {}\n=======\n  b: {}\n>>>>>>> x\n', UNREAD],
  ['a check named twice', 'checks:\n  a: {}\n  a: {}\n', UNREAD],
  ['a list left open', 'checks: [a', UNREAD],
  ['a tab for indentation', 'checks:\n\ta: {}\n', UNREAD],
  ['two documents', 'checks:\n  a: {}\n---\nchecks: {}\n', UNREAD],
  ['a document marker inside one JSON object', '{"checks": {"a": 1},\n--- "b": 2}', UNREAD],
  ['a repeated key spelled with an escape', 'x: 1\n"\\x78": 2\nchecks: { a: 1 }\n', UNREAD],
  ['a colon in a plain command', 'checks:\n  a:\n    run: test && echo "a: b"\n', UNREAD],
];

describe('deep-hook mcp reads a folder\'s deep://llms.txt as deep mcp does', () => {
  it.each(SPECS)('%s', (_title, spec, expected) => {
    expect(llmsLines('node', spec).checks).toBe(expected);
    expect(llmsLines('rust', spec).checks).toBe(expected);
  }, 120_000);

  it('names no check it can\'t be sure of, where deep mcp reads more YAML than it does', () => {
    for (const [spec, read] of [['claims:\n  done:\n    checks: &c [a, b]\n', 'Spec checks: a, b; a done claim needs a, b.'], ['checks:\n  1.0: {}\n', 'Spec checks: 1.'], ['"\\x63hecks": { a: {} }\n', 'Spec checks: a.']] as const) {
      expect(llmsLines('node', spec).checks).toBe(read);
      expect(llmsLines('rust', spec).checks).toBe(UNREAD);
    }
    expect(llmsLines('rust', `checks: ${'['.repeat(100_000)}`).checks).toBe(UNREAD);
  }, 120_000);

  it.each([
    ['no address', '{"hub":{}}', 'Packs: acme.maps@1.0.0. deep_kinds lists each one\'s kinds and recipes.'],
    ['a config that isn\'t JSON', '{', 'Packs: unknown: ~/.deepbuild/config.json gives no hub address that reads.'],
    ['a config of null', 'null', 'Packs: unknown: ~/.deepbuild/config.json gives no hub address that reads.'],
    ['an address that isn\'t unix:', '{"hub":{"address":"tcp:nowhere"}}', 'Packs: unknown: ~/.deepbuild/config.json gives no hub address that reads.'],
    ['a relative socket', '{"hub":{"address":"unix:hub.sock"}}', 'Packs: unknown: ~/.deepbuild/config.json gives no hub address that reads.'],
  ])('its packs with %s', (_title, config, expected) => {
    expect(llmsLines('node', undefined, config).packs).toBe(expected);
    expect(llmsLines('rust', undefined, config).packs).toBe(expected);
  }, 120_000);
});

function deepLines(side: Side, client: { name: string; version: string }, requests: [string, Line][]): Line[] {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'deep-lean-')));
  try {
    const home = join(root, 'home');
    mkdirSync(home);
    const [bin, ...args] = SERVERS[side].slice(0, -1) as [string, ...string[]];
    const lines = [['initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: client }] as [string, Line], ...requests]
      .map(([method, params], at) => `${JSON.stringify({ jsonrpc: '2.0', id: at, method, params })}\n`).join('');
    const r = spawnSync(bin, args, { cwd: root, input: lines, encoding: 'utf8', timeout: 60_000, env: { HOME: home, PATH: process.env.PATH, TMPDIR: root } });
    return r.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Line);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const namesOf = (reply: Line | undefined): string[] => ((reply?.result?.tools ?? []) as Line[]).map((tool) => String(tool.name)).sort();
const everyName = () => toolList().map((tool) => tool.name).sort();

describe('deep-hook mcp starts a client with the list deep mcp starts it with', () => {
  const lean = Object.entries(leanData().clients).map(([name, versions]) => ({ name, version: versions[0]! }))[0]!;
  const grouped = Object.values(leanData().groups).flat();

  it('a client the lean data names gets the core tools, then a group at a guide read and at a call, on both alike', () => {
    const requests: [string, Line][] = [['tools/list', {}], ['resources/read', { uri: 'deep://guides/hosts' }], ['tools/list', {}], ['tools/call', { name: 'deep_drive', arguments: {} }], ['tools/list', {}]];
    const [node, rust] = (['node', 'rust'] as const).map((side) => deepLines(side, lean, requests));
    const beside = (lines: Line[]) => lines.filter((line) => line.id !== 4);
    const order = (lines: Line[]) => beside(lines).map((line) => line.method ?? line.id);
    expect(order(node!), JSON.stringify(node).slice(0, 2000)).toEqual([0, 1, 2, 'notifications/tools/list_changed', 3, 'notifications/tools/list_changed', 5]);
    expect(order(rust!), JSON.stringify(rust).slice(0, 2000)).toEqual(order(node!));
    expect(JSON.stringify(beside(rust!))).toBe(JSON.stringify(beside(node!)));
    const list = (at: number) => namesOf(rust!.find((line) => line.id === at));
    expect(list(1)).toEqual(everyName().filter((name) => !grouped.includes(name)));
    expect(list(3)).toEqual(everyName().filter((name) => !grouped.includes(name) || leanData().groups.hosts!.includes(name)));
    expect(list(5)).toEqual(everyName().filter((name) => !leanData().groups.canvas!.includes(name)));
  }, 120_000);

  it('a client the lean data does not name gets every tool and no notice, on both alike', () => {
    const requests: [string, Line][] = [['tools/list', {}], ['resources/read', { uri: 'deep://guides/hosts' }], ['tools/list', {}]];
    const [node, rust] = (['node', 'rust'] as const).map((side) => deepLines(side, { name: lean.name, version: `${lean.version}.not` }, requests));
    expect(JSON.stringify(rust)).toBe(JSON.stringify(node));
    expect(rust!.map((line) => line.method ?? line.id)).toEqual([0, 1, 2, 3]);
    expect(namesOf(rust![1])).toEqual(everyName());
  }, 120_000);

  it('OpenCode, whose model can read no guide itself, gets every tool on both', () => {
    for (const side of ['node', 'rust'] as const) expect(namesOf(deepLines(side, { name: 'opencode', version: '1.14.0' }, [['tools/list', {}]])[1]), side).toEqual(everyName());
  }, 120_000);
});
