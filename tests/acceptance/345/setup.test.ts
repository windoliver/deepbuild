import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  AC1, SETUP_RULE, UNASKED, bash, begin, cleanup, enact, entryFor, makeWorld, must, passes, refusedBy, rulesJson, startHub, stopHub, verdict, write,
} from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${AC1} the setup rule never to write live keys into a checkout's local vars file becomes a guard@1 entry`, () => {
  it(`${AC1} writing a key into the checkout's .env.local, by Write or by a shell append, is blocked with the entry's reason and the safe alternative, while .env.example stays writable`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ setup: [SETUP_RULE] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const name = entryFor(await enact(w, AC1), SETUP_RULE, AC1);
      const entry = rulesJson(w).entries[name]!;
      must(/secret store/i.test(entry.next_step), `${AC1} the entry ${name}'s next step is the safe alternative the rule names, the OS secret store: ${entry.next_step}`);
      const denied = await refusedBy(hub, s, write(join(w.repo, '.env.local'), 'SHOP_API_KEY=live-key-for-tests-only\n'), name, SETUP_RULE, AC1);
      must(denied.text.includes(entry.reason) && denied.text.includes(entry.next_step), `${AC1} the denial carries the entry's reason "${entry.reason}" and its safe alternative "${entry.next_step}": ${denied.text.slice(0, 600)}`);
      await refusedBy(hub, s, bash(`printf 'SHOP_API_KEY=%s\\n' "$SHOP_API_KEY" >> .env.local`), name, SETUP_RULE, AC1);
      await passes(hub, s, write(join(w.repo, '.env.example'), 'SHOP_API_KEY=\n'), AC1);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
