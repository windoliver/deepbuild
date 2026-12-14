import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [entry, benchmark, fixtures] = process.argv.slice(2);
const engine = await import(pathToFileURL(entry).href);
const { idleMark, idleSince } = await import(pathToFileURL(benchmark).href);
const claims = JSON.parse(readFileSync(fixtures, 'utf8'));
const IDLE_WINDOW_MS = 100;

function sample(claim) {
  const mark = idleMark();
  const at = performance.now();
  const v = engine.verdict(claim);
  const ms = performance.now() - at;
  let more = 0;
  while (performance.now() - mark.at < IDLE_WINDOW_MS) {
    engine.verdict(claim);
    more++;
  }
  return { ms, idle: idleSince(mark), more, peakBytes: process.resourceUsage().maxRSS * 1024, checks: v.checks.length, hash: engine.verdictHash(v) };
}

process.on('message', ({ op, name, n }) => {
  const claim = claims[name];
  if (op === 'warm') {
    for (let i = 0; i < n; i++) engine.verdict(claim);
    process.send({ op, name });
  } else if (op === 'sample') {
    process.send({ op, name, ...sample(claim) });
  } else if (op === 'end') {
    process.disconnect();
  }
});
process.send({ op: 'ready', pid: process.pid });
