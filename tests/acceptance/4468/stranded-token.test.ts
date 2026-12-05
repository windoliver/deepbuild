import { afterEach, beforeAll, expect, it } from 'vitest';
import { hostScripts, type HostScripts } from './host-scripts.ts';
import { freshId, onVm, reachVm } from './vm.ts';

const AC = '#4468.dac727c4';
let scripts: HostScripts;
const made: { token: string; id: string }[] = [];

beforeAll(async () => {
  reachVm();
  scripts = await hostScripts();
});

afterEach(() => {
  for (const { token, id } of made.splice(0)) onVm([token, id], 'systemctl --user stop "deep-$1" 2>/dev/null; systemctl --user reset-failed "deep-$1" 2>/dev/null; rm -rf "$HOME/.deepbuild/runs/$1" "$HOME/ac4468-$2"; true');
});

function startCommand(id: string): string {
  return `exec /bin/sh -c 'mkdir -p "$HOME/ac4468-${id}" && echo ran > "$HOME/ac4468-${id}/ran"'`;
}

function startAbortedAfterMkdir(token: string, id: string): void {
  const cmd = startCommand(id);
  const lines = scripts.start(cmd, `DEEP_AC4468_${id}`).split('\n');
  const at = lines.findIndex((l) => /\bmkdir\b(?!\s+-p)[^\n]*"\$d"/.test(l));
  if (at < 0) throw Error(`BLOCKED: the start script has no line that makes the run's folder with mkdir "$d":\n${lines.join('\n')}`);
  onVm([token, `deep-${token}`], `${lines.slice(0, at + 1).join('\n')}\nkill -KILL $$`);
  const there = onVm([token], '[ -d "$HOME/.deepbuild/runs/$1" ] && echo folder; systemctl --user is-active "deep-$1" 2>/dev/null; true');
  if (!there.stdout.includes('folder') || /^active/m.test(there.stdout)) throw Error(`BLOCKED: the start aborted right after mkdir "$d" left no folder or a unit: ${there.stdout}${there.stderr}`);
}

function aborted(): { token: string; id: string } {
  const id = freshId();
  const world = { token: `ac4468${id}`, id };
  made.push(world);
  startAbortedAfterMkdir(world.token, id);
  return world;
}

it(`${AC} a remote start aborted right after mkdir "$d", before systemd-run, reads back through READ_BACK unit inspection as not_started, not unknown`, () => {
  const { token } = aborted();
  const read = onVm([token, `deep-${token}`], scripts.READ_BACK);
  expect(read.stdout.trim(), `READ_BACK of the aborted start (exit ${String(read.code)}, stderr ${read.stderr.trim()})`).toBe('not_started');
}, 90_000);

it(`${AC} a remote start aborted right after mkdir "$d" leaves its token unstranded: after READ_BACK, a later start of the same token runs its command`, () => {
  const { token, id } = aborted();
  onVm([token, `deep-${token}`], scripts.READ_BACK);
  const again = onVm([token, `deep-${token}`], scripts.start(startCommand(id), `DEEP_AC4468_${id}`));
  expect(again.stdout.trim(), `the later start of ${token} (exit ${String(again.code)}, stderr ${again.stderr.trim()})`).toBe('started');
  const ran = onVm([id], 'i=0; while [ ! -s "$HOME/ac4468-$1/ran" ] && [ $i -lt 100 ]; do sleep 0.1; i=$((i + 1)); done; cat "$HOME/ac4468-$1/ran" 2>/dev/null || echo never');
  expect(ran.stdout.trim(), 'the later start ran its command').toBe('ran');
}, 90_000);
