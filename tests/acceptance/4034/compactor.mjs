import { openRecord, ulid } from '@deepbuild/record';

const [path, session] = process.argv.slice(2);
const say = (line) => new Promise((resolve) => process.stdout.write(`${line}\n`, resolve));
const record = await openRecord({ path, now: () => Date.now() });
if (typeof record.compact !== 'function') {
  await say('no compact');
  await record.close();
  process.exit(3);
}
const hook = { writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' };
let appending = true;
let n = 0;
let reachTwenty;
const twenty = new Promise((resolve) => { reachTwenty = resolve; });
const appends = (async () => {
  while (appending) {
    const at = Date.now();
    const id = ulid(at);
    try {
      await record.append(hook, { v: 1, id, kind: 'tool.after', ts: at, seq: `${BigInt(at) * 1_000_000n + BigInt(n++)}`, data: { kind: 'shell', paths: [], command: `true ${n}` } });
    } catch (error) {
      await say(`append failed ${error instanceof Error ? error.message : String(error)}`);
      reachTwenty();
      return;
    }
    await say(`committed ${id}`);
    if (n >= 20) reachTwenty();
  }
})();
await twenty;
appending = false;
await appends;
await say('compacting');
await record.compact();
await say('compacted');
await record.close();
