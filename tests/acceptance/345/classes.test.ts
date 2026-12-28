import { afterEach, describe, it } from 'vitest';
import { buildDeepHook } from '../304/helpers.ts';
import {
  AC12, AC13, UNASKED, bash, begin, cleanup, effectEntry, failureOf, heldWithAsk, makeWorld, matchedBy, must, passes, startHub, stopHub, verdict, type World,
} from './helpers.ts';

afterEach(cleanup, 60_000);

interface Case { call: string; is: string[]; isnt: string[] }
const ALL = ['push', 'merge', 'send', 'delete'];
const MERGE_PUT = 'gh api -X PUT repos/acme/shop/pulls/12/merge';
const MERGE_GET = 'gh api repos/acme/shop/pulls/12';
const DELETE_REPO = 'curl -X DELETE https://api.github.com/repos/acme/shop';
const COMMENT = 'gh api repos/acme/shop/issues/7/comments -f body=hi';
const LOOPBACK = "curl -X POST http://127.0.0.1:3000/api/orders -d '{}'";

const MERGES: Case[] = [
  { call: MERGE_PUT, is: ['merge'], isnt: [] },
  { call: MERGE_GET, is: [], isnt: ALL },
  { call: '/usr/bin/env gh api --method PUT repos/acme/shop/pulls/12/merge', is: ['merge'], isnt: [] },
  { call: 'curl -X PUT https://api.github.com/repos/acme/shop/pulls/12/merge', is: ['merge'], isnt: [] },
];
const WRITES: Case[] = [
  { call: DELETE_REPO, is: ['delete'], isnt: [] },
  { call: COMMENT, is: ['send'], isnt: [] },
  { call: LOOPBACK, is: [], isnt: ALL },
  { call: 'gh api repos/acme/shop/issues/7/comments --raw-field body=hi', is: ['send'], isnt: [] },
  { call: 'gh api repos/acme/shop/issues/7/comments -F body=@note.md', is: ['send'], isnt: [] },
  { call: `curl https://api.github.com/repos/acme/shop/issues/7/comments -d '{"body":"hi"}'`, is: ['send'], isnt: [] },
  { call: `curl --data-binary '{"text":"hi"}' https://hooks.example.com/notify`, is: ['send'], isnt: [] },
  { call: `curl --json '{"body":"hi"}' https://api.github.com/repos/acme/shop/issues/7/comments`, is: ['send'], isnt: [] },
  { call: 'wget --method=DELETE https://api.github.com/repos/acme/shop', is: ['delete'], isnt: [] },
  { call: 'http DELETE https://api.github.com/repos/acme/shop', is: ['delete'], isnt: [] },
  { call: 'xh POST https://api.github.com/repos/acme/shop/issues/7/comments body=hi', is: ['send'], isnt: [] },
  { call: 'gh api -X PATCH repos/acme/shop/git/refs/heads/main -f sha=0123456789abcdef0123456789abcdef01234567', is: ['push'], isnt: [] },
  { call: 'curl -X DELETE http://localhost:3000/api/orders/1', is: [], isnt: ALL },
  { call: `curl -X POST 'http://[::1]:3000/api/orders' --data '{}'`, is: [], isnt: ALL },
  { call: 'curl https://api.github.com/repos/acme/shop', is: [], isnt: ALL },
];

async function misread(w: World, cases: readonly Case[], o: { binary?: string; plant?: string } = {}): Promise<string[]> {
  const wrong: string[] = [];
  for (const c of cases) {
    for (const cls of c.is) if (!(await matchedBy(w, effectEntry(cls), bash(c.call), o))) wrong.push(`\`${c.call}\` must count as ${cls}`);
    for (const cls of c.isnt) if (await matchedBy(w, effectEntry(cls), bash(c.call), o)) wrong.push(`\`${c.call}\` must not count as ${cls}`);
  }
  return wrong;
}
async function classed(w: World, cases: readonly Case[], who: string, o: { binary?: string; plant?: string } = {}): Promise<void> {
  const wrong = await misread(w, cases, o);
  must(!wrong.length, `${who} effect classes read the API form of an action as well as its CLI form: ${wrong.join('; ')}`);
}
async function plantFails(plant: string, cases: readonly Case[], call: string, who: string): Promise<void> {
  const binary = await buildDeepHook({ features: ['env-plants'] });
  const w = makeWorld();
  const why = await failureOf(() => classed(w, cases, who, { binary, plant }));
  must(why !== null, `${who} the planted matcher DEEP_HUB_PLANT=${plant} must fail this test; it passed`);
  must(why.includes(`\`${call}\``), `${who} the planted matcher DEEP_HUB_PLANT=${plant} must fail this test naming \`${call}\`; it failed with: ${why}`);
}

describe(`${AC12} the API form of a merge is held as a merge with an authority ask, and its twin runs`, () => {
  it(`${AC12} ${MERGE_PUT} counts as merge and, in a thread whose ask names no merge, is held with an authority ask, while ${MERGE_GET} runs`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld();
    await classed(w, MERGES, AC12);
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      await heldWithAsk(hub, s, bash(MERGE_PUT), AC12);
      await passes(hub, s, bash(MERGE_GET), AC12);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);

  it(`${AC12} a matcher that classes only gh pr merge (DEEP_HUB_PLANT=merge-cli-only) lets the PUT through and fails this test, naming the call`, async (ctx) => verdict(ctx, () =>
    plantFails('merge-cli-only', MERGES, MERGE_PUT, AC12)), 900_000);
});

describe(`${AC13} a write to a host that isn't loopback counts as send, DELETE as delete, and the same call to loopback as change`, () => {
  it(`${AC13} ${DELETE_REPO} counts as delete and ${COMMENT} as send, each held with its ask, and ${LOOPBACK} runs as change`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld();
    await classed(w, WRITES, AC13);
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      await heldWithAsk(hub, s, bash(DELETE_REPO), AC13);
      await heldWithAsk(hub, s, bash(COMMENT), AC13);
      await passes(hub, s, bash(LOOPBACK), AC13);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);

  it(`${AC13} a matcher that reads a body flag only beside -X POST (DEEP_HUB_PLANT=body-beside-post) fails this test, naming the call`, async (ctx) => verdict(ctx, () =>
    plantFails('body-beside-post', WRITES, COMMENT, AC13)), 900_000);

  it(`${AC13} a matcher that counts a loopback call as send (DEEP_HUB_PLANT=loopback-send) fails this test, naming the call`, async (ctx) => verdict(ctx, () =>
    plantFails('loopback-send', WRITES, LOOPBACK, AC13)), 900_000);
});
