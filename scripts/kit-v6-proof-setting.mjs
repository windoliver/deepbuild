import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';

const [program, changed, ...options] = process.argv.slice(2);
const { CARGO_INCREMENTAL, CARGO_PROFILE_DEV_DEBUG, ...rest } = process.env;
const run = (command, args, cwd, env) => {
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (status !== 0) throw Error(`${command} ${args.join(' ')}: ${stderr.slice(-2000)}`);
  return { stdout, stderr };
};
const cgroup = readFileSync('/proc/self/cgroup', 'utf8').match(/^0::(.+)$/m)[1];
const cpu = () => Number(readFileSync(join('/sys/fs/cgroup', cgroup, 'cpu.stat'), 'utf8').match(/^usage_usec (\d+)$/m)[1]) / 1e6;
const modes = Object.entries({ today: {}, 'no-debug': { CARGO_PROFILE_DEV_DEBUG: '0' } }).map(([name, own]) => {
  const bay = join(tmpdir(), `${name}-${program}`);
  const env = { ...rest, ...own, SCCACHE_DIR: join(tmpdir(), `cache-${name}-${program}`), SCCACHE_SERVER_UDS: join(tmpdir(), `${name}-${program}.sock`) };
  run('git', ['clone', '-q', '--shared', process.cwd(), bay], process.cwd(), env);
  return { name, bay, env, warm: [] };
});
const build = ({ bay, env }) => {
  const began = Date.now(), used = cpu(), { stderr } = run('cargo', ['build', '--frozen', ...options, '--bin', program], bay, env);
  return { seconds: (Date.now() - began) / 1000, spent: cpu() - used, crates: stderr.match(/^ +Compiling /gm)?.length ?? 0 };
};
const says = ({ seconds, spent, crates }) => `${seconds.toFixed(1)} s, ${spent.toFixed(1)} s of CPU, ${crates} crates`;
for (const mode of modes) console.log(`${program}, settings ${mode.name}, cold: ${says(build(mode))}, load ${loadavg()[0].toFixed(0)}`);
for (let round = 1; round <= 7; round++) {
  for (const mode of round % 2 ? modes : modes.toReversed()) {
    appendFileSync(join(mode.bay, changed), `\n/// A change to build.\npub fn kit_probe_${round}() -> u32 { ${round} }\n`);
    const one = build(mode);
    mode.warm.push(one);
    console.log(`${program}, settings ${mode.name}, warm ${round}: ${says(one)}`);
  }
}
const median = (all) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)];
for (const { name, bay, env, warm } of modes) {
  console.log(`${program}, settings ${name}, median of ${warm.length} warm builds: ${median(warm.map(({ seconds }) => seconds)).toFixed(1)} s, ${median(warm.map(({ spent }) => spent)).toFixed(1)} s of CPU; target ${run('du', ['-sm', 'target'], bay, env).stdout.split('\t')[0]} MB`);
  run('sccache', ['--stop-server'], bay, env);
  for (const own of [bay, env.SCCACHE_DIR]) rmSync(own, { recursive: true });
}
