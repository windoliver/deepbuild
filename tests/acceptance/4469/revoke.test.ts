import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import tls from 'node:tls';
import { afterAll, expect, it } from 'vitest';
import { REPO } from '../16/helpers.ts';
import { cleanup, hubPort, joined, revoke, sleep, world, type Line, type Machine, type World } from '../1338/helpers.ts';

const AC = 'AC3 #4469.c3fca25d';
afterAll(cleanup, 60_000);

class PersonLine {
  readonly lines: Line[] = [];
  closedAt: number | undefined;
  private buffer = '';
  private ids = 0;
  private constructor(readonly sock: tls.TLSSocket) {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        try { this.lines.push(JSON.parse(this.buffer.slice(0, i)) as Line); } catch { this.lines.push({ unparsed: this.buffer.slice(0, i) }); }
        this.buffer = this.buffer.slice(i + 1);
      }
    });
    sock.on('error', () => undefined);
    sock.on('close', () => { this.closedAt ??= Date.now(); });
  }
  static async open(w: World, m: Machine): Promise<PersonLine> {
    const hubs = join(m.home, '.deepbuild', 'hubs');
    const file = readdirSync(hubs).find((f) => f.endsWith('.json'));
    if (!file) throw Error(`BLOCKED: ${m.name}'s machine keeps no joined hub under ~/.deepbuild/hubs after deep join`);
    const credential = JSON.parse(readFileSync(join(hubs, file), 'utf8')) as { hub: string; token: string };
    const keyFile = join(m.home, '.deepbuild', 'keys', `${credential.hub}.key`);
    const port = hubPort(w.hub.pid);
    if (!port) throw Error('BLOCKED: the hub with a member listens on no TCP port');
    const sock = await new Promise<tls.TLSSocket>((resolve, reject) => {
      const s = tls.connect({ host: '127.0.0.1', port, key: readFileSync(keyFile, 'utf8'), cert: readFileSync(`${keyFile}.cert`, 'utf8'), rejectUnauthorized: false, minVersion: 'TLSv1.3', checkServerIdentity: () => undefined }, () => resolve(s));
      s.once('error', reject);
    });
    const line = new PersonLine(sock);
    if (!(await line.waitLine((l) => l.hello !== undefined, 10_000))) throw Error('BLOCKED: the hub sent no hello over its network port');
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: credential.token })}\n`);
    const role = await line.waitLine((l) => l.role !== undefined || l.error !== undefined, 10_000);
    if (!role || role.error) throw Error(`BLOCKED: the hub refused ${m.name}'s credential before any revoke: ${JSON.stringify(role)}`);
    return line;
  }
  async waitLine(match: (l: Line) => boolean, ms: number, from = 0): Promise<Line | undefined> {
    const end = Date.now() + ms;
    for (;;) {
      const found = this.lines.slice(from).find(match);
      if (found || this.closedAt !== undefined || Date.now() > end) return found;
      await sleep(20);
    }
  }
  async statusRead(ms = 5000): Promise<Line | undefined> {
    const id = ++this.ids;
    const from = this.lines.length;
    if (this.closedAt === undefined) this.sock.write(`${JSON.stringify({ v: 1, id, method: 'status.read', params: {} })}\n`);
    return this.waitLine((l) => l.id === id, ms, from);
  }
  async closedWithin(ms: number): Promise<boolean> {
    const end = Date.now() + ms;
    while (this.closedAt === undefined && Date.now() < end) await sleep(20);
    return this.closedAt !== undefined;
  }
}

function revokeOnHubRootWithPeople(root: string, person: string): void {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const { People } = await import(${JSON.stringify(join(REPO, 'packages/hub/dist/people.js'))}); await new People(${JSON.stringify(root)}).revoke(${JSON.stringify(person)});`], { cwd: REPO, encoding: 'utf8', timeout: 60_000 });
  if (r.status !== 0) throw Error(`BLOCKED: new People(<hub root>).revoke(${JSON.stringify(person)}) failed: ${r.stderr.slice(-1500)}`);
}

it(`${AC} after the person.revoke RPC answers, both of bob's open TLS connections are closed within 1 s and a frame sent on them gets no data`, async () => {
  const w = await world();
  const bob = await joined(w, 'bob');
  const lines = [await PersonLine.open(w, bob), await PersonLine.open(w, bob)];
  for (const line of lines) expect((await line.statusRead())?.result, "bob's credential reads the hub's status before the revoke").toBeDefined();
  const answeredAt = await revoke(w, 'bob');
  for (const [i, line] of lines.entries()) {
    expect(await line.closedWithin(Math.max(0, answeredAt + 1000 - Date.now())), `bob's connection ${i + 1} still open 1 s after person.revoke answered`).toBe(true);
    const reply = await line.statusRead(3000);
    expect(reply?.result, `bob's connection ${i + 1} got data after his revoke: ${JSON.stringify(reply)}`).toBeUndefined();
  }
}, 600_000);

it(`${AC} after people.revoke(bob) on the hub's root from outside the hub process, the next frame on bob's open TLS connection gets no data and the connection closes`, async () => {
  const w = await world();
  const bob = await joined(w, 'bob');
  const line = await PersonLine.open(w, bob);
  expect((await line.statusRead())?.result, "bob's credential reads the hub's status before the revoke").toBeDefined();
  revokeOnHubRootWithPeople(w.hub.root, 'bob');
  const reply = await line.statusRead(5000);
  expect(reply?.result, `bob's open connection read the hub's status after people.revoke(bob): ${(JSON.stringify(reply) ?? 'no reply').slice(0, 400)}`).toBeUndefined();
  expect(await line.closedWithin(5000), "bob's connection still open 5 s after a frame sent past people.revoke(bob)").toBe(true);
}, 600_000);
