import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, Conn, startHub, tokenOf, type Hub } from './helpers.ts';

let hub: Hub;
beforeAll(async () => { hub = await startHub(); }, 180_000); // deadline: a hub start on a loaded machine
afterAll(cleanup, 60_000); // deadline: stopping the hub by its PID

describe('#3914.eed208c9 an app hello with the control token is refused with credential', () => {
  it('#3914.eed208c9 hello "app" with ~/.deepbuild/control.token is refused with credential, while hello "cli" with it is served', async () => {
    const token = tokenOf(hub);
    expect(token.length, 'the hub wrote a control token to control.token in its root').toBeGreaterThan(0);

    const cli = await Conn.open(hub.socket);
    try {
      const hello = await cli.hello('cli', token);
      expect(hello?.role, `control: hello "cli" with control.token is accepted: ${JSON.stringify(hello)}`).toBe('cli');
      const health = await cli.call('hub.health', {}, 30_000); // deadline: health answers at once on a live hub
      expect(health !== undefined && 'result' in health, `control: hub.health is served on the cli connection: ${JSON.stringify(health)}`).toBe(true);
    } finally {
      cli.close();
    }

    const app = await Conn.open(hub.socket);
    try {
      const hello = await app.hello('app', token);
      expect(hello, 'the hub answered the app hello').toBeDefined();
      expect(hello?.role, `hello "app" with control.token was accepted as ${JSON.stringify(hello?.role)}: ${JSON.stringify(hello)}`).toBeUndefined();
      expect(hello?.error?.code, `hello "app" with control.token must be refused with credential: ${JSON.stringify(hello)}`).toBe('credential');
      const after = await app.call('hub.health', {}, 5_000); // deadline: a refused connection answers at once or is closed
      expect(after !== undefined && 'result' in after, `a method was served on the refused app connection: ${JSON.stringify(after)}`).toBe(false);
    } finally {
      app.close();
    }
  }, 120_000); // deadline: two connections and their replies
});
