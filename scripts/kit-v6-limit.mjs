import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';

const sccache = (...args) => spawnSync('sccache', args, { encoding: 'utf8' });
const start = spawnSync('sccache', ['--start-server'], { stdio: 'ignore' });
if (start.status !== 0) throw Error(`the server did not start: exit ${start.status}`);
const stats = JSON.parse(sccache('--show-stats', '--stats-format', 'json').stdout);
const size = Number(readFileSync(join(userInfo().homedir, '.config/sccache/config'), 'utf8').match(/^size = (\d+)$/m)[1]);
console.log(`limit ${stats.max_cache_size}, config file ${size}; holds ${stats.cache_size}; ${stats.cache_location}; C shortcut ${stats.use_preprocessor_cache_mode ? 'on' : 'off'}`);
if (stats.max_cache_size !== size) throw Error('the server has another limit than the config file');
