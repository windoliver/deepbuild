// Guards on real pi: deep-hook, the one matcher, reads each call before it runs. A matched entry's call never runs and
// its name is on the record; with the hub away a fail-closed entry still holds; nothing else is touched.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
// `deep setup` runs for real on a temp home, as tests/acceptance/19 does.
import { createServer } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { CLI, Client, NODE, Pi, REPO, childEnv, cleanup, run as sh, startHub, tempDir, waitFor, word, type Hub, type Line, type Step } from '../../../tests/acceptance/40/helpers.js';

const bash = (command: string): Step => ({ tools: [{ name: 'bash', arguments: { command } }] });

afterEach(cleanup);

/** A hub, `deep setup` for its home, and pi with the package. */
async function world(script: Step[] | ((home: string, cwd: string) => Step[])): Promise<{ hub: Hub; client: Client; pi: Pi; cwd: string; home: string }> {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const cwd = join(tmp, 'w');
  mkdirSync(home);
  mkdirSync(cwd);
  const steps = typeof script === 'function' ? script(home, cwd) : script;
  const hub = await startHub(home);
  const setup = await sh(NODE, [CLI, 'setup'], { env: childEnv(home), timeoutMs: 60_000 });
  if (setup.code !== 0) throw Error(`deep setup failed: ${setup.stderr}`);
  const client = await Client.open(hub);
  const pi = await Pi.start(home, cwd, { steps: [...steps, { text: 'Done.' }] });
  return { hub, client, pi, cwd, home };
}

async function run(pi: Pi): Promise<Line> {
  await pi.call({ type: 'prompt', message: 'Go.' });
  return pi.until('tool_execution_end', 1, 30_000);
}

const said = (end: Line): string => JSON.stringify(end.result);

async function before(client: Client, session: string): Promise<Line> {
  return waitFor(async () => (await client.events()).find((e) => e.kind === 'tool.before' && e.session === session), 15_000, 'tool.before');
}

describe('guards on a pi call', () => {
  it('a shell call a guard entry matches never runs, and the record names the entry', async () => {
    const w = await world([bash(`pkill -f deepbuild-no-such-${word()}; touch ran.txt`)]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(said(end)).toContain('DeepBuild blocked this');
    expect(existsSync(join(w.cwd, 'ran.txt')), 'the blocked command ran').toBe(false);
    expect((await before(w.client, w.pi.session)).data.matched).toContain('no-kill-by-name');
  }, 90_000);

  it('a write tool\'s relative path is read as the file it names', async () => {
    const w = await world([{ tools: [{ name: 'write', arguments: { path: '.deepbuild/spec.md', content: 'x' } }] }]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, '.deepbuild/spec.md')), 'the blocked write ran').toBe(false);
    expect((await before(w.client, w.pi.session)).data.matched).toContain('no-deepbuild-spec-write');
  }, 90_000);

  it('a path pi opens without its leading @ is read as pi opens it', async () => {
    const w = await world([{ tools: [{ name: 'write', arguments: { path: '@.deepbuild/spec.md', content: 'x' } }] }]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, '.deepbuild/spec.md')), 'the blocked write ran').toBe(false);
    expect((await before(w.client, w.pi.session)).data.matched).toContain('no-deepbuild-spec-write');
  }, 90_000);

  it('an edit of a guarded file is held too', async () => {
    const w = await world([{ tools: [{ name: 'edit', arguments: { path: '.deepbuild/spec.md', edits: [{ oldText: 'a', newText: 'b' }] } }] }]);
    mkdirSync(join(w.cwd, '.deepbuild'));
    writeFileSync(join(w.cwd, '.deepbuild/spec.md'), 'a\n');
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(readFileSync(join(w.cwd, '.deepbuild/spec.md'), 'utf8')).toBe('a\n');
  }, 90_000);

  it('a read of the control token is held', async () => {
    const w = await world([{ tools: [{ name: 'read', arguments: { path: '~/.deepbuild/control.token' } }] }]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect((await before(w.client, w.pi.session)).data.matched).toContain('no-control-token-read');
  }, 90_000);

  it('a home path with a doubled slash stays in home', async () => {
    const w = await world([{ tools: [{ name: 'read', arguments: { path: '~//.deepbuild/control.token' } }] }]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect((await before(w.client, w.pi.session)).data.matched).toContain('no-control-token-read');
  }, 90_000);

  it('with the hub up and deep-hook gone, a call is held rather than read as matching nothing', async () => {
    const w = await world([bash('touch ran.txt')]);
    const file = join(w.home, '.deepbuild/config.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as Line, hook: { binary: join(w.home, 'no-such-deep-hook') } }));
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(said(end)).toContain('deep setup');
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(false);
  }, 90_000);

  it('with rules installed and no deep-hook recorded, a call is held', async () => {
    const w = await world([bash('touch ran.txt')]);
    const file = join(w.home, '.deepbuild/config.json');
    const { hook: _, ...rest } = JSON.parse(readFileSync(file, 'utf8')) as Line;
    writeFileSync(file, JSON.stringify(rest));
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(false);
  }, 90_000);

  async function lost(script: Step[]): Promise<{ pi: Pi; cwd: string; home: string }> {
    const w = await world(script);
    w.hub.child.kill();
    await new Promise((done) => w.hub.child.once('exit', done));
    const file = join(w.home, '.deepbuild/config.json');
    const { hook: _, ...rest } = JSON.parse(readFileSync(file, 'utf8')) as Line;
    writeFileSync(file, JSON.stringify(rest));
    rmSync(join(w.home, '.deepbuild/rules.json'));
    return w;
  }

  it('#3477.38d1fd38 with no deep-hook recorded, rules.json removed after setup holds a call with the hub away', async () => {
    const w = await lost([bash('touch ran.txt')]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(false);
  }, 90_000);

  it('#3477.2f3bbca8 with no deep-hook recorded and no rules.json, a home whose setup never finished lets a call run with the hub away', async () => {
    const w = await lost([bash('touch ran.txt')]);
    rmSync(join(w.home, '.deepbuild/setup-finished.json'));
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(false);
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(true);
  }, 90_000);

  it('a line deep-hook can\'t read is unread, never a call that matched nothing', () => {
    const out = execFileSync(join(REPO, 'target/debug/deep-hook'), ['match'], { input: '{"tool_name":"bash","tool_input":{"command":"pkill -f x; echo \\ud800"}}\n' });
    expect(JSON.parse(out.toString('utf8'))).toMatchObject({ unread: true });
  });

  it('a file:// URL is read as the file pi opens: the control token, and an encoded write', async () => {
    const read = await world((home) => [{ tools: [{ name: 'read', arguments: { path: `file://${home}/.deepbuild/control.token` } }] }]);
    const held = await run(read.pi);
    expect(held.isError, said(held)).toBe(true);
    expect((await before(read.client, read.pi.session)).data.matched).toContain('no-control-token-read');
    const write = await world((_, cwd) => [{ tools: [{ name: 'write', arguments: { path: `file://localhost${cwd}/%2Edeepbuild/spec.md?x#y`, content: 'x' } }] }]);
    const end = await run(write.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(write.cwd, '.deepbuild/spec.md')), 'the blocked write ran').toBe(false);
    expect((await before(write.client, write.pi.session)).data.matched).toContain('no-deepbuild-spec-write');
  }, 120_000);

  it('pi\'s own settings are guarded, so no agent can take the package out', async () => {
    const w = await world([{ tools: [{ name: 'write', arguments: { path: '.pi/settings.json', content: '{}' } }] }]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, '.pi/settings.json'))).toBe(false);
    expect((await before(w.client, w.pi.session)).data.matched).toContain('no-pi-config-write');
  }, 90_000);

  it('an unread call\'s end is recorded, failed, so the hub doesn\'t keep it as running', async () => {
    const w = await world([bash('touch ran.txt')]);
    const file = join(w.home, '.deepbuild/config.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as Line, hook: { binary: join(w.home, 'no-such-deep-hook') } }));
    await run(w.pi);
    const closed = await waitFor(async () => (await w.client.events()).find((e) => e.kind === 'tool.after' && e.session === w.pi.session), 15_000, 'tool.after');
    expect(closed.data.outcome).toBe('failed');
  }, 90_000);

  it('a deep-hook that died between calls costs no block: the call is read on a fresh one', async () => {
    const w = await world([bash(`pkill -f deepbuild-no-such-${word()}; touch ran.txt`)]);
    const file = join(w.home, '.deepbuild/config.json');
    const config = JSON.parse(readFileSync(file, 'utf8')) as Line;
    const once = join(w.home, 'died');
    const script = join(w.home, 'first-dies');
    writeFileSync(script, `#!/bin/sh\n[ -e ${once} ] || { : > ${once}; exit 1; }\nexec ${String(config.hook.binary)} "$@"\n`, { mode: 0o755 });
    writeFileSync(file, JSON.stringify({ ...config, hook: { binary: script } }));
    const end = await run(w.pi);
    expect(said(end)).toContain('DeepBuild blocked this');
    expect((await before(w.client, w.pi.session)).data.matched).toContain('no-kill-by-name');
  }, 90_000);

  it('a deep-hook that prints what isn\'t JSON holds the call and leaves pi running', async () => {
    const w = await world([bash('touch ran.txt')]);
    const file = join(w.home, '.deepbuild/config.json');
    const script = join(w.home, 'garbled');
    writeFileSync(script, '#!/bin/sh\nwhile read -r _; do echo nonsense; done\n', { mode: 0o755 });
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as Line, hook: { binary: script } }));
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(false);
    expect((await w.pi.call({ type: 'get_state' })).success).toBe(true);
  }, 90_000);

  it('a rebuilt deep-hook replaces the running one', async () => {
    const w = await world([bash('touch first.txt'), { ...bash('touch second.txt'), holdMs: 1500 }]);
    const file = join(w.home, '.deepbuild/config.json');
    const config = JSON.parse(readFileSync(file, 'utf8')) as Line;
    const script = join(w.home, 'rebuilt');
    writeFileSync(script, `#!/bin/sh\nexec ${String(config.hook.binary)} "$@"\n`, { mode: 0o755 });
    writeFileSync(file, JSON.stringify({ ...config, hook: { binary: script } }));
    await w.pi.call({ type: 'prompt', message: 'Go.' });
    await w.pi.until('tool_execution_end', 1, 30_000);
    // The new build reads the second call and refuses it, which the old one wouldn't.
    writeFileSync(script, '#!/bin/sh\nwhile read -r _; do echo nonsense; done\n', { mode: 0o755 });
    utimesSync(script, new Date(), new Date(Date.now() + 5000));
    const end = await w.pi.until('tool_execution_end', 2, 30_000);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, 'second.txt'))).toBe(false);
  }, 90_000);

  it('a call no entry matches runs, and names none', async () => {
    const w = await world([bash('touch ran.txt')]);
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(false);
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(true);
    expect((await before(w.client, w.pi.session)).data.matched).toBeUndefined();
  }, 90_000);

  it('an entry added to rules.json mid-session holds the next call', async () => {
    // The model takes a second over its second call, so the entry is there before it.
    const w = await world([bash('touch first.txt'), { ...bash('sometool --go; touch second.txt'), holdMs: 1500 }]);
    await w.pi.call({ type: 'prompt', message: 'Go.' });
    await w.pi.until('tool_execution_start', 1, 30_000);
    const file = join(w.home, '.deepbuild/rules.json');
    const rules = JSON.parse(readFileSync(file, 'utf8')) as Line;
    rules.entries['no-sometool'] = { ...rules.entries['no-kill-by-name'], match: 'run:sometool', reason: 'sometool is out.' };
    writeFileSync(file, JSON.stringify(rules));
    const end = await w.pi.until('tool_execution_end', 2, 30_000);
    expect(end.isError, said(end)).toBe(true);
    expect(existsSync(join(w.cwd, 'second.txt'))).toBe(false);
  }, 90_000);

  it('with the hub away a fail-closed entry still holds, in its own words', async () => {
    const w = await world([bash(`pkill -f deepbuild-no-such-${word()}; touch ran.txt`)]);
    w.hub.child.kill();
    await new Promise((done) => w.hub.child.once('exit', done));
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(true);
    expect(said(end)).toContain('no-kill-by-name');
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(false);
  }, 90_000);

  async function heldForRules(spoil: (file: string) => void, why: string, removed = false): Promise<void> {
    const w = await world([bash(`pkill -f '[d]eepbuild-no-such-${word()}'; touch ran.txt`)]);
    w.hub.child.kill();
    await new Promise((done) => w.hub.child.once('exit', done));
    spoil(join(w.home, '.deepbuild/rules.json'));
    const config = join(w.home, '.deepbuild/config.json');
    const set = readFileSync(config);
    const hub = await startHub(w.home);
    writeFileSync(config, set);
    const file = join(w.home, '.deepbuild/rules.json');
    if (removed) {
      await waitFor(() => existsSync(file), 10_000, 'the product-store entry');
      rmSync(file);
    }
    const client = await Client.open(hub);
    const end = await run(w.pi);
    if (removed && existsSync(file)) throw Error('INCONCLUSIVE: the hub read its product-store rules.json before it was removed and put it back; rerun');
    expect(end.isError, said(end)).toBe(true);
    expect(said(end)).toContain(`rules.json ${why}`);
    expect(existsSync(join(w.cwd, 'ran.txt')), 'the held command ran').toBe(false);
    await before(client, w.pi.session);
    const closed = await waitFor(async () => (await client.events()).find((e) => e.kind === 'tool.after' && e.session === w.pi.session), 15_000, 'tool.after');
    expect(closed.data.outcome).toBe('failed');
  }

  it('with the hub up, a rules.json cut short holds the call, naming the file and why', async () => {
    await heldForRules((file) => writeFileSync(file, readFileSync(file).subarray(0, 40)), 'isn\'t JSON');
  }, 90_000);

  it('with the hub up, a rules.json removed after setup that the hub never read holds the call', async () => {
    await heldForRules((file) => rmSync(file), 'was removed after setup', true);
  }, 90_000);

  it('a removed rules.json the hub takes past the acknowledgement window to put back leaves the call the hub\'s to decide', async () => {
    const w = await world([bash('touch ran.txt')]);
    const file = join(w.home, '.deepbuild/rules.json');
    const shipped = readFileSync(file);
    w.hub.child.kill();
    await new Promise((done) => w.hub.child.once('exit', done));
    const socket = join(w.home, '.deepbuild/hub.sock');
    rmSync(socket, { force: true });
    let putBack = 0;
    const timers = new Set<NodeJS.Timeout>();
    const hub = createServer((sock) => {
      sock.on('error', () => undefined);
      const hello = (): void => void sock.write('{"v":1,"hello":"hub","features":[]}\n');
      if (existsSync(file)) hello();
      else timers.add(setTimeout(() => { // deadline: the hub puts the removed file back this long after deep-hook asks, past pi's 50 ms to acknowledge
        if (sock.destroyed) return;
        writeFileSync(file, shipped); putBack++; hello();
      }, 150));
      let buffer = '';
      sock.setEncoding('utf8').on('data', (chunk: string) => {
        buffer += chunk;
        if (!buffer.includes('\n')) return;
        const { id, event } = JSON.parse(buffer.slice(0, buffer.indexOf('\n'))) as Line;
        buffer = '';
        timers.add(setTimeout(() => { // deadline: the hub acknowledges this long after it reads a call, as a hub busy recording one does
          if (sock.destroyed) return;
          sock.write(`${JSON.stringify({ ack: id, hold_until_ms: Date.now() + 1000 })}\n`);
          sock.end(`${JSON.stringify(event === 'tool_call' ? { exit: 2, stdout: '', stderr: 'the hub says no\n' } : { exit: 0, stdout: '', stderr: '' })}\n`);
        }, 10));
      });
    });
    await new Promise<void>((done) => hub.listen(socket, done));
    onTestFinished(() => { timers.forEach(clearTimeout); void hub.close(); });
    rmSync(file);
    const end = await run(w.pi);
    if (putBack === 0) throw Error('INCONCLUSIVE: deep-hook never waited for the hub to put rules.json back; rerun');
    expect(end.isError, said(end)).toBe(true);
    expect(said(end)).toContain('the hub says no');
    expect(existsSync(join(w.cwd, 'ran.txt')), 'the call the hub refused ran').toBe(false);
  }, 90_000);

  it('in a home with no setup, a hub that refuses a call is still obeyed', async () => {
    const tmp = tempDir();
    const home = join(tmp, 'h');
    const cwd = join(tmp, 'w');
    mkdirSync(join(home, '.deepbuild'), { recursive: true });
    mkdirSync(cwd);
    const hub = createServer((sock) => {
      sock.on('error', () => undefined);
      sock.write('{}\n');
      let buffer = '';
      sock.setEncoding('utf8').on('data', (chunk: string) => {
        buffer += chunk;
        if (!buffer.includes('\n')) return;
        const { id, event } = JSON.parse(buffer.slice(0, buffer.indexOf('\n'))) as Line;
        buffer = '';
        sock.write(`${JSON.stringify({ ack: id, hold_until_ms: Date.now() + 1000 })}\n`);
        sock.end(`${JSON.stringify(event === 'tool_call' ? { exit: 2, stdout: '', stderr: 'an extension says no\n' } : { exit: 0, stdout: '', stderr: '' })}\n`);
      });
    });
    await new Promise<void>((done) => hub.listen(join(home, '.deepbuild/hub.sock'), done));
    onTestFinished(() => void hub.close());
    const pi = await Pi.start(home, cwd, { steps: [bash('touch ran.txt'), { text: 'Done.' }] });
    const end = await run(pi);
    expect(end.isError, said(end)).toBe(true);
    expect(said(end)).toContain('an extension says no');
    expect(existsSync(join(cwd, 'ran.txt'))).toBe(false);
  }, 90_000);

  it('with the hub away a call no entry matches runs', async () => {
    const w = await world([bash('touch ran.txt')]);
    w.hub.child.kill();
    await new Promise((done) => w.hub.child.once('exit', done));
    const end = await run(w.pi);
    expect(end.isError, said(end)).toBe(false);
    expect(existsSync(join(w.cwd, 'ran.txt'))).toBe(true);
  }, 90_000);
});
