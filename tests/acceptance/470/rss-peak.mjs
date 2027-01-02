import { execFileSync } from 'node:child_process';

const root = Number(process.argv[2]);
const end = Date.now() + Number(process.argv[3]);
// deadline: the pause that paces the sampling poll its end time bounds
const sleep = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

function treeRss() {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const kids = new Map();
  for (const [pid, ppid] of rows) kids.set(ppid, [...(kids.get(ppid) ?? []), pid]);
  const rss = new Map(rows.map(([pid, , kb]) => [pid, kb * 1024]));
  let sum = 0;
  const walk = (p) => { for (const c of kids.get(p) ?? []) { sum += rss.get(c) ?? 0; walk(c); } };
  walk(root);
  return sum;
}

let peak = 0;
while (Date.now() < end) {
  const now = treeRss();
  if (now > peak) { peak = now; process.stdout.write(`${peak}\n`); }
  // deadline: paces the sampling poll its end time bounds
  sleep(100);
}
