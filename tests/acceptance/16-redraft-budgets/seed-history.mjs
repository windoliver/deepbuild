import { pathToFileURL } from 'node:url';

const [recordModule, ledger] = process.argv.slice(2);
const { openRecord } = await import(pathToFileURL(recordModule).href);
const DAY = 86_400_000;
const end = Date.now() - 60_000;
let now = end - 30 * DAY;
const record = await openRecord({ path: ledger, now: () => now });
const connection = (session) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
let n = 0;
for (let day = 0; day < 30; day++) {
  for (let s = 0; s < 20; s++) {
    const session = `6f1c2b9e-1111-4222-8333-${String(day * 20 + s).padStart(12, '0')}`;
    const appends = [];
    for (let call = 0; call < 150; call++) {
      now = end - (30 - day) * DAY + s * 600_000 + call * 1000;
      appends.push(record.append(connection(session), {
        v: 1, id: `01K${String(++n).padStart(23, '0')}`, kind: 'tool.before', ts: now, seq: `${BigInt(now) * 1_000_000n}`,
        data: { kind: 'shell', paths: [], command: `npm test -- src/${call}.test.ts` },
      }));
    }
    await Promise.all(appends);
  }
}
await record.close();
console.log(JSON.stringify({ events: n }));
