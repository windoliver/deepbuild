import { readdirSync, readFileSync } from 'node:fs';
const dir = process.env.PROBE_OUT ?? 'probe-out';
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
let odd = 0;
for (const f of files) {
  const { readings } = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  const n = (s) => readings.filter((r) => r.s === s).length;
  if (n('g1') !== 1 || n('c1') !== 1 || n('o1') !== 0) { odd++; console.log(f, JSON.stringify(readings, null, 1)); }
}
console.log(`copies ${files.length}, odd ${odd}`);
