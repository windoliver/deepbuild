import { spawnSync } from 'node:child_process';
import { appendFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [mode] = process.argv.slice(2);
const { CARGO_INCREMENTAL, CARGO_PROFILE_DEV_DEBUG, ...rest } = process.env;
const env = { ...rest, SCCACHE_DIR: join(tmpdir(), `cache-${mode}`), SCCACHE_SERVER_UDS: join(tmpdir(), `${mode}.sock`), ...mode === 'keep' ? { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } : {} };
const run = (program, args, cwd) => {
  const { status, stdout, stderr } = spawnSync(program, args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (status !== 0) throw Error(`${program} ${args.join(' ')}: ${stderr.slice(-2000)}`);
  return { stdout, stderr };
};
const bay = join(tmpdir(), `bay-${mode}`), changed = join(bay, 'crates/deep-physics-rapier/src/lib.rs');
run('git', ['clone', '-q', '--shared', process.cwd(), bay]);
const sum = ({ counts }) => Object.values(counts).reduce((all, one) => all + one, 0);
function build(what) {
  const began = Date.now(), { stderr } = run('cargo', ['build', '--frozen', '--bin', 'deep-physics'], bay), seconds = Math.round((Date.now() - began) / 1000);
  const { stats } = JSON.parse(run('sccache', ['--show-stats', '--stats-format', 'json'], bay).stdout);
  run('sccache', ['--zero-stats'], bay);
  const built = stderr.match(/^ +Compiling /gm)?.length ?? 0, incremental = stats.not_cached?.incremental ?? 0;
  console.log(`${mode}: ${what}: ${seconds} s, ${built} crates built, ${sum(stats.cache_hits)} hits, ${sum(stats.cache_misses)} misses, ${incremental} never cached because incremental`);
}
build('cold bay, empty cache');
renameSync(join(bay, 'target'), join(bay, 'target-1'));
build('cold bay again, same source');
appendFileSync(changed, '\npub fn kit_probe() -> u32 { 1 }\n');
build('warm bay, one crate changed');
appendFileSync(changed, '\npub fn kit_probe_too() -> u32 { 2 }\n');
build('warm bay, the same crate changed again');
run('sccache', ['--stop-server'], bay);
