import { appendFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { threadId } from 'node:worker_threads';

const log = process.env.ACCEPTANCE_5493_LOADS;
if (log) {
  registerHooks({
    load(url, context, nextLoad) {
      appendFileSync(log, `${JSON.stringify({ pid: process.pid, thread: threadId, url })}\n`);
      return nextLoad(url, context);
    },
  });
}
