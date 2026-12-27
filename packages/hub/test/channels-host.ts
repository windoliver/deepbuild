import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Channels, type ChannelAsk } from '../src/channels.js';
import { Devices } from '../src/trusted.js';

export function phoneAndBob(dir: string, asks: ChannelAsk[]) {
  writeFileSync(join(dir, 'channels.json'), JSON.stringify({
    channels: { phone: { api: 'http://127.0.0.1:9' }, 'bob-chat': { api: 'http://127.0.0.1:9', person: 'bob' } },
    routes: [{ kinds: ['choice'], to: ['phone'] }, { kinds: ['choice'], to: ['bob-chat'] }],
  }));
  const sent = new Map<string, string[]>();
  const passes = new Map<string, number>();
  let look = (): void => undefined;
  const until = (met: () => boolean): Promise<void> => new Promise((resolve) => {
    // deadline: a send or a pass that never comes fails at the caller's expects, naming what was sent, not as the test's timeout
    const bound = setTimeout(resolve, 10_000);
    look = () => { if (met()) { clearTimeout(bound); resolve(); } };
    look();
  });
  const nothing = async (): Promise<void> => undefined;
  const channels = new Channels({
    root: dir, hub: 'test-hub', now: Date.now, devices: new Devices(join(dir, 'devices.json')),
    loaded: () => [{ name: 'phone', kind: 'device', steps: true }, { name: 'bob-chat', kind: 'chat', steps: false }],
    call: async (name, op, item) => {
      if (op === 'receive') {
        passes.set(name, (passes.get(name) ?? 0) + 1);
        look();
        return { answers: [], seen: [], conflict: null };
      }
      sent.set(name, [...(sent.get(name) ?? []), item!.thread_key]);
      look();
      return { outcome: 'delivered', ack: `${name}:${item!.thread_key}` };
    },
    asks: async () => asks,
    append: nothing, answer: nothing, cancel: nothing,
  });
  return { channels, sent, passes, until };
}
