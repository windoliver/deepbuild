import { spawnSync } from 'node:child_process';
import { readFileSync, renameSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';

const [program, ...options] = process.argv.slice(2);
const env = { ...process.env, SCCACHE_DIR: join(tmpdir(), 'cache'), SCCACHE_SERVER_UDS: join(tmpdir(), `${program}.sock`) };
const run = (command, args, cwd) => {
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (status !== 0) throw Error(`${command} ${args.join(' ')}: ${stderr.slice(-2000)}`);
  return { stdout, stderr };
};
const cgroup = readFileSync('/proc/self/cgroup', 'utf8').match(/^0::(.+)$/m)[1];
const cpu = () => Number(readFileSync(join('/sys/fs/cgroup', cgroup, 'cpu.stat'), 'utf8').match(/^usage_usec (\d+)$/m)[1]) / 1e6;
const sum = ({ counts }) => Object.values(counts).reduce((all, one) => all + one, 0);
function build(what, folder) {
  const began = Date.now(), used = cpu(), { stderr } = run('cargo', ['build', '--frozen', ...options, '--bin', program], folder);
  const seconds = Math.round((Date.now() - began) / 1000), spent = Math.round(cpu() - used);
  const { stats } = JSON.parse(run('sccache', ['--show-stats', '--stats-format', 'json'], folder).stdout);
  run('sccache', ['--zero-stats'], folder);
  console.log(`${program}, ${what}: ${seconds} s, ${spent} s of CPU, ${stderr.match(/^ +Compiling /gm)?.length ?? 0} crates, ${sum(stats.cache_hits)} hits, ${sum(stats.cache_misses)} misses, load ${loadavg()[0].toFixed(0)}`);
}
const [one, other] = ['one', 'other'].map((name) => join(tmpdir(), `${name}-${program}`));
for (const folder of [one, other]) run('git', ['clone', '-q', '--shared', process.cwd(), folder]);
build('first build in one folder', one);
renameSync(join(one, 'target'), join(one, 'target-1'));
build('second build in that folder', one);
build('build in another folder, as every run does today', other);
run('sccache', ['--stop-server'], one);
