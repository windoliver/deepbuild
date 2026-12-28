import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

if (process.argv[2] === 'aside') {
  const aside = `/sys/fs/cgroup${readFileSync('/proc/self/cgroup', 'utf8').trim().slice(3)}/kitv5-aside.service`;
  mkdirSync(aside);
  writeFileSync(`${aside}/cgroup.procs`, String(process.pid));
}
if (process.argv[2] === 'acquire') {
  if (!process.env.DEEP_THROTTLE_TABLE) throw Error('a table of the test\'s own is not named');
  const { acquire } = await import(process.argv[3]);
  writeFileSync(process.argv[4], String(acquire('bay-pair', { wait: 1 }).index));
}
setInterval(() => {}, 1000);
