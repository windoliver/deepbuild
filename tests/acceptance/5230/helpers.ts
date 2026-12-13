import net from 'node:net';
import { appTokenOf } from '../16/helpers.ts';
import type { Line, World } from '../65/helpers.ts';
import { hubOf } from '../65/redraft-1579/helpers.ts';
import { newOnce, paramsHash, sigOver, type Signature } from '../65/redraft-1579/fixtures/phone.ts';

export class Wire {
  readonly lines: Line[] = [];
  private buffer = '';
  private readonly listeners = new Set<(line: Line) => void>();
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        let line: Line | undefined;
        try { line = JSON.parse(this.buffer.slice(0, i)) as Line; } catch { line = undefined; }
        this.buffer = this.buffer.slice(i + 1);
        if (!line) continue;
        this.lines.push(line);
        for (const listen of [...this.listeners]) listen(line);
      }
    });
    sock.on('error', () => undefined);
  }

  static async app(w: World): Promise<Wire> {
    const wire = new Wire(net.connect(w.hub.socket));
    await wire.until((l) => l.hello !== undefined, 30_000, 'the hub\'s hello');
    wire.send({ v: 1, hello: 'app', token: appTokenOf(w.hub.root) });
    const greeted = await wire.until((l) => l.role !== undefined || l.error !== undefined, 30_000, 'the hub\'s answer to the app\'s hello');
    if (greeted.role !== 'app') throw Error(`BLOCKED: the hub refused the app's hello: ${JSON.stringify(greeted)}`);
    return wire;
  }

  send(line: Line): void { this.sock.write(`${JSON.stringify(line)}\n`); }

  on(listen: (line: Line) => void): void { this.listeners.add(listen); }

  until(match: (line: Line) => boolean, ms: number, what: string): Promise<Line> {
    const got = this.lines.find(match);
    if (got) return Promise.resolve(got);
    return new Promise((resolve, reject) => {
      const listen = (line: Line): void => {
        if (!match(line)) return;
        clearTimeout(timer);
        this.listeners.delete(listen);
        resolve(line);
      };
      const timer = setTimeout(() => { this.listeners.delete(listen); reject(Error(`timed out after ${ms} ms waiting for ${what}`)); }, ms); // deadline: turns a hub that never sends the line into a failure naming it
      this.listeners.add(listen);
    });
  }

  close(): void { this.sock.destroy(); }
}

export async function signedAppAnswer(w: World, id: number, ask: string, option: string): Promise<Line> {
  if (!w.app.id) throw Error('BLOCKED: the world paired no app device (world({app: true}))');
  const params = { ask, option };
  const signed = { device: w.app.id, method: 'ask.answer', hub: await hubOf(w), at: Date.now(), once: newOnce(), params: paramsHash(params) };
  const signature: Signature = { signed, sig: sigOver(signed, w.app.key) };
  return { v: 1, id, method: 'ask.answer', params: { ...params, signature } };
}
