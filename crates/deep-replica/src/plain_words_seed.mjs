import { readFileSync } from 'node:fs';
import { openRecord, toJson } from '@deepbuild/record';

const [ledger, rows, now, jobs] = process.argv.slice(2);
const record = await openRecord({ path: ledger, now: Date.now });
const before = (await record.read({ after: 0 })).length;
for (const line of readFileSync(rows, 'utf8').split('\n').filter(Boolean)) {
  const { session_id, event: { writer, actor, scope, log_pos, ...event } } = JSON.parse(line);
  await record.append({ writer, actor, scope, session: session_id }, event);
}
if (now) {
  const { writeRows } = await import('@deepbuild/hub');
  await writeRows(record, Number(now), JSON.parse(jobs));
  for (const event of (await record.read({ after: 0 })).slice(before)) process.stdout.write(`${JSON.stringify({ session_id: event.session ?? '', event: JSON.parse(toJson(event)) })}\n`);
}
await record.close();
