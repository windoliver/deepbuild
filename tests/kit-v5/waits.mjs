import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

if (process.argv[2] === 'aside') {
  const aside = `/sys/fs/cgroup${readFileSync('/proc/self/cgroup', 'utf8').trim().slice(3)}/aside`;
  mkdirSync(aside);
  writeFileSync(`${aside}/cgroup.procs`, String(process.pid));
}
setInterval(() => {}, 1000);
