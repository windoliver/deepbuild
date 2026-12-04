import { afterEach, beforeAll, expect, it } from 'vitest';
import { hostScripts, type HostScripts } from './host-scripts.ts';
import { freshId, onVm, quoted, reachVm } from './vm.ts';

const AC = '#4468.127d1994';
let scripts: HostScripts;
const made: string[] = [];

beforeAll(async () => {
  reachVm();
  scripts = await hostScripts();
});

afterEach(() => {
  for (const token of made.splice(0)) onVm([token], 'w="$HOME/ac4468-$1"; for f in "$w"/pid* "$w"/sib*; do [ -s "$f" ] && kill -KILL "$(cat "$f")" 2>/dev/null; done; rm -rf "$w" "$HOME/.deepbuild/runs/$1"; true');
}, 60_000);

function followers(reconnects: string[]): { alive: string[]; siblingAlive: boolean; recorded: string; report: string } {
  const token = `ac4468${freshId()}`;
  made.push(token);
  const launch = (name: string) => `setsid /bin/sh -c 'sleep 600 & echo $! > "$0/sib${name}"; echo $$ > "$0/pid${name}"; exec /bin/sh -s -- "$1" 0' "$w" "$t" < "$w/follow.sh" > "$w/out${name}" 2> "$w/err${name}" &`;
  const r = onVm([token], `t=$1; w="$HOME/ac4468-$t"; d="$HOME/.deepbuild/runs/$t"
umask 077; mkdir -p "$w" "$d" && : > "$d/out" && : > "$d/err"
printf '{\\n%s\\n}\\n' ${quoted(scripts.FOLLOW)} > "$w/follow.sh"
${launch('A')}
i=0; while [ "$(cat "$d/follower" 2>/dev/null)" != "$(cat "$w/pidA" 2>/dev/null)" ] && [ $i -lt 100 ]; do sleep 0.05; i=$((i + 1)); done
${reconnects.map(launch).join('\n')}
sleep 3
live() { s=$(ps -o stat= -p "$1" 2>/dev/null) && case "$s" in Z*) return 1 ;; esac && [ -n "$s" ]; }
for n in A ${reconnects.join(' ')}; do p=$(cat "$w/pid$n" 2>/dev/null); live "$p" && echo "alive $n"; done
live "$(cat "$w/sibA")" && echo "sibling alive"
printf 'recorded %s\\n' "$(cat "$d/follower" 2>/dev/null)"
for n in A ${reconnects.join(' ')}; do printf 'pid %s %s\\n' "$n" "$(cat "$w/pid$n" 2>/dev/null)"; done`);
  const lines = r.stdout.split('\n');
  const alive = lines.filter((l) => l.startsWith('alive ')).map((l) => l.slice(6));
  const recordedPid = lines.find((l) => l.startsWith('recorded '))?.slice(9) ?? '';
  const recorded = lines.find((l) => l.startsWith('pid ') && l.endsWith(` ${recordedPid}`) && recordedPid)?.split(' ')[1] ?? `(${recordedPid || 'none'})`;
  return { alive, siblingAlive: lines.includes('sibling alive'), recorded, report: `${r.stdout}${r.stderr}` };
}

it(`${AC} two concurrent FOLLOW reconnects serialize and leave exactly 1 active follower, the one the run's folder records`, () => {
  const { alive, recorded, report } = followers(['B', 'C']);
  expect(alive, `followers alive 3 s after A was replaced by B and C at once:\n${report}`).toHaveLength(1);
  expect(alive[0], `the live follower is the one $d/follower names:\n${report}`).toBe(recorded);
  expect(scripts.FOLLOW, 'FOLLOW serializes its reconnects through flock').toMatch(/\bflock\b/);
}, 90_000);

it(`${AC} a FOLLOW reconnect signals only the follower it replaces, never its process group: a process sharing that follower's PGID lives on`, () => {
  const { alive, siblingAlive, report } = followers(['B']);
  expect(alive, `followers alive after B replaced A:\n${report}`).toEqual(['B']);
  expect(siblingAlive, `the process in A's process group, not A, survives B's reconnect:\n${report}`).toBe(true);
}, 90_000);
