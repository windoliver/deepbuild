import { subscribe } from 'node:diagnostics_channel';
import { appendFileSync } from 'node:fs';

if (process.argv[1]?.endsWith('core-worker.js') && process.env.PASS_PROBE_OUT) {
  const { Work } = await import(process.env.PASS_PROBE_WORK);
  let requests = 0;
  for (const channel of ['undici:request:create', 'http.client.request.start']) subscribe(channel, () => { requests++; });
  const pass = Work.prototype.pass;
  Work.prototype.pass = async function timedPass() {
    const before = requests;
    const started = performance.now();
    try {
      return await pass.call(this);
    } finally {
      const ms = performance.now() - started;
      appendFileSync(process.env.PASS_PROBE_OUT, `${JSON.stringify({ at: Date.now(), ms, readForge: requests !== before })}\n`);
    }
  };
}
