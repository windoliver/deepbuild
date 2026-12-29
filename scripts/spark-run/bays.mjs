import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join } from 'node:path';

const ran = (program, args, more) => spawnSync(program, args, { encoding: 'utf8', env: { ...process.env, ...more } });
const startedAt = (pid, start) => {
  const [, state, began] = ran('ps', ['-o', 'stat=,lstart=', '-p', String(pid)], { TZ: 'UTC', LC_ALL: 'C' }).stdout?.match(/^\s*(\S+)\s+(.+?)\s*$/) ?? [];
  return Boolean(state) && !state.startsWith('Z') && began === start;
};
function provesInAnotherRun({ pid, start }, ownUnit) {
  try {
    if (!Number.isSafeInteger(pid) || pid < 2 || !startedAt(pid, start)) return false;
    const [program, script = ''] = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
    if (basename(program) !== 'node' || !/(^|\/)scripts\/proof\.mjs$/.test(script)) return false;
    const unit = basename(readFileSync(`/proc/${pid}/cgroup`, 'utf8').match(/^0::(.+)$/m)?.[1] ?? '');
    const active = () => ran('systemctl', ['--user', 'is-active', '-q', '--', unit], { XDG_RUNTIME_DIR: `/run/user/${userInfo().uid}` }).status === 0;
    return unit !== '' && unit !== ownUnit && active() && startedAt(pid, start);
  } catch {
    return false;
  }
}
function heldBays(table, ownUnit) {
  try {
    const grants = JSON.parse(readFileSync(table, 'utf8')).grants.filter(({ class: kind, index }) => kind === 'bay-pair' && Number.isSafeInteger(index));
    return new Set(grants.filter((grant) => provesInAnotherRun(grant, ownUnit)).map(({ index }) => String(index)));
  } catch {
    return new Set();
  }
}
const listed = (folder) => {
  try {
    return { names: readdirSync(folder), closed: false };
  } catch (error) {
    return { names: [], closed: error.code !== 'ENOENT' };
  }
};
const namesProcess = (entry) => Number.isSafeInteger(entry?.pid) && entry.pid > 1 && typeof entry.start === 'string' && entry.start.trim() !== '';
const stateAt = (file, processesOf) => {
  try {
    return processesOf(JSON.parse(readFileSync(file, 'utf8'))).every(namesProcess) ? 'whole' : 'unreadable';
  } catch (error) {
    return error.code === 'ENOENT' ? 'absent' : 'unreadable';
  }
};

export function unanswered(root, table, ownUnit) {
  const bays = listed(root);
  if (bays.closed) return ['the bays folder, unreadable'];
  const records = bays.names.filter((name) => /^\d+$/.test(name)).flatMap((bay) => {
    const command = { bay, says: `bay ${bay} command.json`, state: stateAt(join(root, bay, 'command.json'), (record) => [record]) };
    const builds = ['base', 'change'].flatMap((role) => {
      const folder = join(root, bay, role, 'target/.deep-proof-builds'), { names, closed } = listed(folder);
      if (closed) return [{ bay, says: `bay ${bay} ${role} build records`, state: 'unreadable' }];
      return names.filter((name) => name.endsWith('.json')).map((name) => ({ bay, says: `bay ${bay} build record`, state: stateAt(join(folder, name), (record) => [record?.owner, record?.supervisor, record?.group]) }));
    });
    return command.state === 'absent' ? builds : [command, ...builds];
  });
  const held = records.length ? heldBays(table, ownUnit) : new Set();
  return records.filter(({ bay, state }) => state === 'unreadable' || !held.has(bay)).map(({ says, state }) => `${says}${state === 'unreadable' ? ', unreadable' : ''}`);
}
