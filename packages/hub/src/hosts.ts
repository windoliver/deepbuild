// Hosts and remote runs (#1942; design: Blocks for work on your other machines). A host is a name a Host line in your
// ~/.ssh/config gives literally; nothing else is ever contacted. Every call is `ssh -F` that file on a connection of its
// own (ControlMaster off), so a stalled connection holds up only its own call, and your SSH agent keeps the keys. A
// host's facts are readings with the time they were read. A run starts as the user service `deep-<token>` through
// `systemd-run --user`, so it outlives the session that started it; its output goes to files under
// ~/.deepbuild/runs/<token>/ there, and `mkdir` of that folder locks the start, so it runs at most once per token.
// After a dropped link, a start whose outcome is unknown is read back by its token, never sent again; only reads retry
// on their own. Each run's follower is one connection streaming its output from a byte offset with a heartbeat: one
// that goes quiet is stopped by its PID and opened again at the offset, alone.
//
// Host changes and root plans (#1945). Before a host's first run, lingering is turned on for your user there, so its
// services outlive your last session: as you, a host change recorded with its undo, or a root plan where the host's
// policy needs root for it. A root plan is one authority ask, defaulting to no: the agent's script, where it wrote it
// on the host, locked by its SHA-256, with each step's undo, and what a package's install scripts do listed as not
// undoable. Only you run it, with `deep host run <ask>` in your own terminal: your sudo password goes from your terminal
// to sudo on the host and nowhere else; the script is copied into a folder only root can write, its hash checked
// there, and that copy run. The hub reads its output, exit and what it wrote from that folder as the run's evidence.
//
// Remove it (#1946). A run as you declares the changes it makes, each with its undo, and the hub records them with a
// fingerprint of each file once the run ends. `deep host remove <host>` undoes every change not yet undone, newest
// first, with the grant that made it: yours over SSH at once, root's as one root plan you run with `deep host run`. An
// undo runs only while each file it wrote still has its fingerprint: one changed since is copied to a backup and the
// undo stops there, recorded as host.undone with what it undid and what's left. A root plan may ask for a sudo rule that
// allows its one copy by its sha256 digest, so sudo refuses it once a byte changes; the rule is a host change as root.
import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import type { PlanInput } from '@deepbuild/asks';
import { call, notAnswered, type Reply } from './client.js';
import { deepHook, hubControl } from './paths.js';
import { activePlant, contractOf, refusal, Refused, ulid, type Plant } from './wire.js';
import { shellQuote as q } from './shell.js';
import { HostSessions } from './host-sessions.js';
import { HostServices } from './host-services.js';
import { BEFORE_ANY_CHANGE, HostRelay, type Asked, type RelayPlan } from './host-relay.js';

type Obj = Record<string, unknown>;
/** How long a follower may go without a byte, output or heartbeat, before its connection counts as stalled; a new one may take longer for its first. */
const STALL_MS = 5000;
const FIRST_BYTE_MS = 30_000;
const DAY = 86_400_000;
const sha = (s: string | Uint8Array): string => createHash('sha256').update(s).digest('hex');
const RUNS = 'd="$HOME/.deepbuild/runs/$1"';

const SYS = String.raw`if [ "$(uname -s)" = Darwin ]; then
began() { ps -o lstart= -p "$1" 2>/dev/null | sed 's/ *$//' | tr -s ' ' _; }
argsof() { ps -o command= -p "$1" 2>/dev/null; }
boot() { sysctl -n kern.bootsessionuuid; }
owner() { stat -f %u -- "$1" 2>/dev/null; }
command -v flock >/dev/null || flock() { perl -MFcntl=:flock -e 'open(my $f, "<&=", $ARGV[1]) or open($f, ">&=", $ARGV[1]) or exit 2; for (1 .. $ARGV[0] * 10) { exit 0 if flock($f, LOCK_EX | LOCK_NB); select(undef, undef, undef, 0.1) } exit 1' "$2" "$3"; }
else
began() { sed 's/.*) //' "/proc/$1/stat" 2>/dev/null | cut -d' ' -f20; }
argsof() { tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null; }
boot() { cat /proc/sys/kernel/random/boot_id; }
owner() { stat -c %u -- "$1" 2>/dev/null; }
fi`;
const LISTENERS = String.raw`if [ "$(uname -s)" = Darwin ]; then netstat -an -p tcp | awk '$6 == "LISTEN" { a = $4; i = length(a); while (i > 0 && substr(a, i, 1) != ".") i--; h = substr(a, 1, i - 1); if (h == "*") h = $1 == "tcp4" ? "0.0.0.0" : $1 == "tcp6" ? "[::]" : "*"; else if (index(h, ":")) h = "[" h "]"; printf "listening\t%s:%s\n", h, substr(a, i + 1) }'
elif command -v ss >/dev/null; then ss -Hltn | awk '{ printf "listening\t%s\n", $4 }'
else awk 'NR > 1 && $4 == "0A" { split($2, a, ":"); print a[2] }' /proc/net/tcp /proc/net/tcp6 | while read -r p; do printf 'listening\t:%d\n' "0x$p"; done; fi`;
/** The host's facts, one `<name>\t<value>` line each; /proc stands in where `ss` is missing. */
const FACTS = String.raw`printf 'kernel\t%s\narch\t%s\n' "$(uname -r)" "$(uname -m)"
printf 'cores\t%s\n' "$(getconf _NPROCESSORS_ONLN)"
if [ "$(uname -s)" = Darwin ]; then
printf 'os\t%s %s\n' "$(sw_vers -productName)" "$(sw_vers -productVersion)"
m=$(sysctl -n hw.memsize); printf 'memory_kb\t%s\n' $((m / 1024))
system_profiler SPDisplaysDataType 2>/dev/null | awk -F': ' -v mb=$((m / 1048576)) '/Chipset Model:/ { n = $2 } /Metal Support:/ { v = $2 } END { if (n) { printf "gpu\t%s, %s, %s\n", n, mb, v; printf "metal\t%s\n", v } }'
else
[ -r /etc/os-release ] && (. /etc/os-release; printf 'os\t%s\n' "$PRETTY_NAME")
awk '/^MemTotal:/ { printf "memory_kb\t%s\n", $2 }' /proc/meminfo
command -v nvidia-smi >/dev/null && nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader,nounits | sed 's/^/gpu\t/'
[ -r /proc/driver/nvidia/version ] && printf 'nvidia\t%s\n' "$(head -n 1 /proc/driver/nvidia/version)"
fi
df -Pk "$HOME" | awk 'NR == 2 { printf "disk\t%s\t%s\n", $6, $4 }'
${LISTENERS}`;
/** The unit: its command is a file of its folder, so systemd expands nothing in what the run says; its exit goes to `exit`. */
const UNIT = String.raw`systemd-run --user --quiet --collect -p WorkingDirectory=~ -p StandardOutput="append:$d/out" -p StandardError="append:$d/err" -p ExecStopPost="$d/post"`;
const UNITS = String.raw`if [ "$(uname -s)" = Darwin ]; then
unit() {
  cat > "$2/wrap" <<'DEEP_WRAP'
d=$(dirname "$0")
/bin/sh "$d/cmd" >> "$d/out" 2>> "$d/err" & c=$!
trap 'kill -TERM "$c" 2>/dev/null' TERM INT HUP
while :; do wait "$c"; rc=$?; kill -0 "$c" 2>/dev/null || break; done
if [ "$rc" -gt 128 ]; then e="killed $(kill -l $((rc - 128)))"; else e="exited $rc"; fi
printf '%s\n' "$e" > "$d/exit.part" && mv "$d/exit.part" "$d/exit"
exec /bin/launchctl bootout "user/$(id -u)/$1"
DEEP_WRAP
  printf '%s\n' '<?xml version="1.0" encoding="UTF-8"?>' '<plist version="1.0"><dict>' "<key>Label</key><string>$1</string>" \
    "<key>ProgramArguments</key><array><string>/bin/sh</string><string>$2/wrap</string><string>$1</string></array>" \
    "<key>WorkingDirectory</key><string>$HOME</string>" '<key>RunAtLoad</key><true/>' '<key>LimitLoadToSessionType</key><string>Background</string>' '</dict></plist>' > "$2/unit.plist"
  launchctl bootstrap "user/$(id -u)" "$2/unit.plist"
}
loaded() { launchctl print "user/$(id -u)/$1" >/dev/null 2>&1 && echo loaded || echo not-found; }
stop() { launchctl bootout "user/$(id -u)/$1"; }
else
unit() {
  printf '%s\n' '#!/bin/sh' 'printf "%s %s\n" "$EXIT_CODE" "$EXIT_STATUS" > "$(dirname "$0")/exit.part" && mv "$(dirname "$0")/exit.part" "$(dirname "$0")/exit"' > "$2/post"
  chmod 700 "$2/post"
  d=$2; ${UNIT} --unit="$1" /bin/sh "$2/cmd"
}
loaded() { systemctl --user show -p LoadState --value "$1" 2>/dev/null; }
stop() { systemctl --user stop "$1"; }
fi`;
/** Starts the run once, `cmd` its command file: the folder's mkdir is the lock, and its state is kept before the reply, which a drop may lose. */
const start = (cmd: string, end: string): string => String.raw`trap '' HUP PIPE
${SYS}
${UNITS}
r="$HOME/.deepbuild/runs"; d="$r/$1"
umask 077; mkdir -p "$r" || exit 3
exec 9<"$r"; flock -w 60 9 || exit 3
mkdir "$d" 2>/dev/null || { echo exists; exit 0; }
: > "$d/out"; : > "$d/err"
cat > "$d/cmd" <<'${end}'
: > "$(dirname "$0")/began"
${cmd}
${end}
if unit "$2" "$d"; then echo started > "$d/state"; echo started
else echo failed > "$d/state"; echo failed; fi`;
/** The planted wrong program's resend: no lock and a unit of another name, so the run really starts again. */
const RESEND = String.raw`${UNITS}
d="$HOME/.deepbuild/runs/$1"
unit "$2-again" "$d" && echo started`;
/** What became of a start: absent (never reached the host), its state once written, or not_started (ADR 0066). */
const READ_BACK = String.raw`${RUNS}
${SYS}
${UNITS}
exec 9<"$HOME/.deepbuild/runs" 2>/dev/null && flock -w 60 9 || { [ -d "$d" ] && echo unknown || echo absent; exit 0; }
[ -d "$d" ] || { echo absent; exit 0; }
[ -s "$d/state" ] && { cat "$d/state"; exit 0; }
u=$(loaded "$2") || { echo unknown; exit 0; }
if [ -e "$d/began" ] || [ -e "$d/exit" ] || [ "$u" = loaded ]; then echo started > "$d/state"; echo started
else rm -rf "$d" && echo not_started || echo unknown; fi`;
/**
 * The run's stdout from a byte offset, as it comes; a heartbeat on stderr while it's quiet, and its exit at the end. It
 * stops the follower it replaces there first, so a stalled link isn't fed more output than it held when it stalled.
 */
const FOLLOW = String.raw`${RUNS}; off=$2; n=0
[ -d "$d" ] || { echo 'no such run' >&2; exit 5; }
${SYS}
exec 9>>"$d/follower.lock"; flock -w 30 9 || { echo 'another follower holds follower.lock' >&2; exit 6; }
p=$(cat "$d/follower" 2>/dev/null) && t=$(cat "$d/follower.began" 2>/dev/null) && [ -n "$t" ] && [ "$(began "$p")" = "$t" ] && argsof "$p" | grep -qF -- "$1" && kill "$p" 2>/dev/null
began $$ > "$d/follower.began"; echo $$ > "$d/follower"
exec 9>&-
while :; do
  s=$(wc -c < "$d/out")
  if [ "$s" -gt "$off" ]; then tail -c +$((off + 1)) "$d/out" | head -c $((s - off)); off=$s; n=0; continue; fi
  if [ -s "$d/exit" ]; then [ "$(wc -c < "$d/out")" -gt "$off" ] && continue; printf '\nexit %s\n' "$(cat "$d/exit")" >&2; exit 0; fi
  n=$((n + 1)); [ $n -ge 5 ] && { printf . >&2; n=0; }
  sleep 0.05
done`;

/** Lingering for your user there: `on` already, `enabled` as you with the linger file's SHA-256, or `needs-root` and why. */
const LINGER = String.raw`u=$(id -un); f="/var/lib/systemd/linger/$u"
[ -e "$f" ] || [ "$(uname -s)" = Darwin ] && { printf 'on\t%s\n' "$u"; exit 0; }
if e=$(loginctl enable-linger "$u" 2>&1 </dev/null) && [ -e "$f" ]; then printf 'enabled\t%s\t%s\n' "$u" "$(sha256sum < "$f" | cut -d' ' -f1)"
else printf 'needs-root\t%s\t%s\n' "$u" "$(printf %s "$e" | tr '\t\n' '  ')"; fi`;
/** A script where the agent wrote it, read as you: its bytes, base64. */
const READ_SCRIPT = String.raw`[ -f "$1" ] || { echo "$1 isn't a file there" >&2; exit 4; }
[ "$(wc -c < "$1")" -le 1048576 ] || { echo "$1 is over 1 MiB" >&2; exit 4; }
base64 < "$1"`;
/** A package file's name and install scripts (a .deb's maintainer scripts, an .rpm's scriptlets), or `unknown`. */
const PACKAGE = String.raw`f=$1
[ -r "$f" ] || { echo unknown; exit 0; }
case "$f" in
*.deb) printf 'name\t%s\n' "$(dpkg-deb -f "$f" Package 2>/dev/null)"; dpkg-deb --ctrl-tarfile "$f" 2>/dev/null | tar -t 2>/dev/null | sed -n 's#^\./\(preinst\|postinst\|prerm\|postrm\|config\)$#script\t\1#p' ;;
*.rpm) printf 'name\t%s\n' "$(rpm -qp --qf '%{NAME}' "$f" 2>/dev/null)"; rpm -qp --scripts "$f" 2>/dev/null | sed -n 's/^\([a-z]*\) scriptlet.*/script\t\1/p' ;;
*) echo unknown ;;
esac`;
/** Where a root plan's copy runs from on the host: folders root alone can write. */
const PLANS = '/var/lib/deepbuild/plans';
const HANDED = '/var/lib/deepbuild/ran';
/** Each file named in its arguments with its SHA-256, or `-` when it isn't a file: `<sha256>\t<path>` lines. */
const PRINTS = String.raw`for p; do if [ -f "$p" ]; then printf '%s\t%s\n' "$(sha256sum < "$p" | cut -d' ' -f1)" "$p"; else printf -- '-\t%s\n' "$p"; fi; done`;
/**
 * The root side of `deep host run`, run by `sudo sh -c` with the script's bytes on its stdin: copied into a folder only
 * root can write, its hash checked there against the one your yes locked, and only then that copy run, from /. Its
 * stdout and stderr, exit and the SHA-256 of each file the plan names are kept beside it, for the hub to read. A plan
 * that asks for a sudo rule gets one once its script exits 0, allowing that copy to the user who ran sudo by its sha256
 * digest (`how` digest), checked by visudo before it's moved in; `rule` is `-` for none.
 */
const ROOT_RUN = String.raw`umask 077; want=$1; d=${PLANS}/$2; y=${HANDED}/$2; rule=$3; how=$4; shift 4
${SYS}
install -d -m 0711 -o 0 -g 0 /var/lib/deepbuild ${PLANS} ${HANDED} && mkdir -m 0700 "$d" || exit 96
g=$(id -g -- "$SUDO_USER" 2>/dev/null) || g=0
if [ "$(uname -s)" = Darwin ]; then
  n=$(dscl . -list /Groups PrimaryGroupID | awk -v g="$g" '$2 == g { print $1; exit }')
  others=$( { dscl . -list /Users PrimaryGroupID | awk -v g="$g" -v u="$SUDO_USER" '$2 == g && $1 != u { print $1 }'; [ -n "$n" ] && dscl . -read "/Groups/$n" GroupMembership 2>/dev/null | cut -d: -f2 | tr ' ' '\n' | grep -vx -- "$SUDO_USER"; } | grep . )
else
  others=$( { awk -F: -v g="$g" -v u="$SUDO_USER" '$4 == g && $1 != u { print $1 }' /etc/passwd; getent group "$g" | cut -d: -f4 | tr , '\n' | grep -vx -- "$SUDO_USER"; } | grep . )
fi
acl=
if [ "$g" = 0 ] || [ -n "$others" ]; then
  g=0; hm=0700; fm=0600
  if [ "$(uname -s)" = Darwin ] && [ -n "$SUDO_USER" ]; then acl=1; echo "deep: $SUDO_USER's group is shared, so this run's copy in $y is readable by root and $SUDO_USER alone" >&2
  else echo "deep: $SUDO_USER's group is shared, so this run stays in $d, readable by root alone" >&2; fi
else hm=0750; fm=0640; fi
mkdir -m 0700 "$y" && chgrp "$g" "$y" && chmod "$hm" "$y" || exit 96
[ -z "$acl" ] || chmod +a "user:$SUDO_USER allow list,search,readattr" "$y" || exit 96
hand() { install -m "$fm" -o 0 -g "$g" "$d/$1" "$y/$1.part" && { [ -z "$acl" ] || chmod +a "user:$SUDO_USER allow read,readattr" "$y/$1.part"; } && mv "$y/$1.part" "$y/$1"; }
cat > "$d/script" && chmod 0700 "$d/script" || exit 96
found=$(sha256sum < "$d/script" | cut -d' ' -f1)
if [ "$found" != "$want" ]; then rm -rf "$d" "$y"; printf 'deep: refused before anything ran as root: the plan you approved locked sha256 %s, and its copy has sha256 %s\n' "$want" "$found" >&2; exit 97; fi
echo "$found" > "$d/sha"; hand sha
printf '%s %s %s\n' $$ "$(began $$)" "$(boot)" > "$d/pid"; hand pid
: > "$d/out"; hand out
(cd / && sh "$d/script" 2> "$d/err"; echo $? > "$d/exit") | tee "$d/out" "$y/out"
cat "$d/err" >&2
if [ "$rule" != - ] && [ "$(cat "$d/exit")" = 0 ]; then
  if [ "$how" = digest ]; then cmd="sha256:$want $d/script"; else cmd="$d/script"; fi
  printf '%s ALL=(root) NOPASSWD: %s\n' "$SUDO_USER" "$cmd" > "$d/rule" && chmod 0440 "$d/rule" && visudo -cf "$d/rule" >/dev/null && mv "$d/rule" "$rule" \
    || { rm -f "$d/rule"; echo "deep: the sudo rule $rule wasn't written: visudo refused it, or SUDO_USER is unset" >&2; }
fi
${PRINTS} > "$d/prints"
hand out; hand err; hand prints; hand exit
exit "$(cat "$d/exit")"`;
/**
 * Remove it's undos, as you or as root: `deep_check` stops before an undo when a file it wrote no longer has its
 * fingerprint, keeping a copy of it under `$b`; `deep_undo` runs one undo and stops at the first that fails. Each prints
 * `deep-undo` lines the hub records: `undone <i>`, or `stopped <i> <target> <backup> <why>`.
 */
const UNDO = String.raw`deep_check() {
  [ -f "$2" ] || return 0
  [ "$(sha256sum < "$2" | cut -d' ' -f1)" = "$3" ] && return 0
  k="$b/$(printf %s "$2" | tr / _)"
  mkdir -p "$b" && chmod 700 "$b" && cp -p -- "$2" "$k" || k=-
  printf 'deep-undo\tstopped\t%s\t%s\t%s\t%s\n' "$1" "$2" "$k" "it changed since it was written: its SHA-256 isn't the one recorded, so it was kept and its undo didn't run"
  exit 0
}
deep_undo() {
  if e=$(sh -c "$2" 2>&1 </dev/null); then printf 'deep-undo\tundone\t%s\n' "$1"
  else printf 'deep-undo\tstopped\t%s\t-\t-\tits undo failed: %s\n' "$1" "$(printf %s "$e" | tr '\t\n' '  ' | tail -c 300)"; exit 0; fi
}`;
/** What a root plan's run left in its folder, read as you: whose the folder is, the copy's hash, its exit, output and prints. */
const RAN = String.raw`d=${PLANS}/$1; y=${HANDED}/$1
${SYS}
[ -d "$y" ] || { echo absent; exit 0; }
if [ -s "$y/exit" ]; then s=ended
elif read -r p t b < "$y/pid" 2>/dev/null && [ "$b" = "$(boot)" ] && [ "$(began "$p")" = "$t" ]; then s=running
else s=crashed; fi
printf 'owner\t%s\nsha\t%s\nexit\t%s\nstate\t%s\n' "$(owner "$d")" "$(cat "$y/sha" 2>/dev/null)" "$(cat "$y/exit" 2>/dev/null)" "$s"
[ -f "$y/out" ] && printf 'out\t%s\nerr\t%s\n' "$(base64 -w0 < "$y/out")" "$(cat "$y/err" 2>/dev/null | base64 -w0)"
sed 's/^/print\t/' "$y/prints" 2>/dev/null; true`;

/** A fact as read over SSH: its value and when it was read, on this machine's clock. */
interface Reading { value: unknown; as_of: number }
/** A change a run as you declares it makes on its host (#1946): what it does, what it touches, and its undo as you. */
export interface Declared { does: string; changes: string[]; undo: string | null }
interface RemoteSpec { host: string; run: string; token: string; argv: string[]; cwd?: string; env: Record<string, string>; adopt?: boolean; changes?: Declared[]; output: { stdout(chunk: Buffer): void; stderr(chunk: Buffer): void } }
interface RemoteEnd { code: number | null; signal?: string; failed?: string }
interface Ran { code: number | null; stdout: string; stderr: string }
/** Your SSH config, the one file that names hosts. */
const sshConfig = (): string => join(homedir(), '.ssh', 'config');
/** ssh's options for every call to a host: your config file, a connection of its own, and a dead link noticed within 15 s. */
export const sshOptions = (): string[] => ['-F', sshConfig(), '-o', 'BatchMode=yes', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=3', '-o', 'ConnectTimeout=30'];
/** One ssh call on a connection of its own: the script on its stdin, run by `/bin/sh -s` with `args`. */
export function sshScript(host: string, args: string[], script: string): ChildProcess {
  const child = spawn('ssh', [...sshOptions(), '--', host, ['/bin/sh', '-s', '--', ...args].map(q).join(' ')], { stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdin!.on('error', () => undefined);
  // Braced, so the shell has read all of it before any of it runs.
  child.stdin!.end(`{\n${script}\n}\n`);
  return child;
}
/** An ssh call's end: its exit code, and what it wrote. */
export function sshEnded(child: ChildProcess): Promise<Ran> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', (error) => resolve({ code: null, stdout, stderr: error.message }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}
/** A step of a root plan as the agent gives it: a package step names the package file on the host. */
export interface RootStep { does: string; changes: string[]; undo: string | null; package?: string | null }
type Fingerprint = { target: string; sha256: string | null }[];
/** A recorded host change not undone yet: its event, what it did, its undo and grant, and what it wrote. */
interface Pending { id: string; change: string; changes: string[]; undo: string; grant: 'you' | 'root'; fingerprint: Fingerprint }
/**
 * A root plan the hub keeps by its ask: where its script is on the host, the hash your yes locks, and your answer; the
 * sudo rule it writes, if it asked for one; and, for Remove it's plan, the changes it undoes in its script's order.
 */
interface RootPlan { host: string; script: string; sha256: string; steps: RootStep[]; approved: boolean; linger?: string; rule?: string; remove?: Pending[]; relay?: RelayPlan }
/** Where a host's undos are recorded: what each undid and what's left, and the step it stopped at with why. */
interface Undid { undone: Pending[]; left: Pending[]; stopped: { change: string; target: string | null; backup: string | null; why: string } | null }
interface Grants { change_as_you: string[]; asked: Record<string, { ask: string; decision: 'allow' | 'deny' | null }> }
interface HostsOptions {
  root: string; now: () => number; plant: Plant | undefined;
  /** Raises an authority ask from `source` (a host's changes as you, or a root plan): its handle. */
  raise(source: 'host.change' | 'host.root_plan' | 'host.open', ask: Obj, plan: PlanInput): Promise<string>;
  /** Appends a core event. */
  append(kind: string, data: Obj, extra: { subject?: string; v?: number }): Promise<void>;
  /** Puts bytes in the evidence store as they are: their SHA-256. */
  put(bytes: Uint8Array, kind: string, source: string): Promise<string>;
  /** Reads the record. */
  raw(query: string, params: readonly string[]): Promise<unknown[]>;
  /** What a host's sessions need of the core (#999; host-sessions.ts): a spool folder replayed as that host's hooks, and a session marked unknown. */
  replay(host: string, dir: string): Promise<void>;
  unknown(session: string, agent: string): Promise<void>;
  on(session: string, host: string): void;
}

export class Hosts {
  private readonly kept = new Map<string, Record<string, Reading>>();
  /** Each host's live followers, by their ssh process. */
  private readonly followers = new Map<string, Set<ChildProcess>>();
  private closed = false;
  private readonly asking = new Map<string, { answer: Promise<boolean>; done(yes: boolean): void }>();
  /** Each host's lingering, turned on once before its first run: undefined once on, else why it's off (#1945). */
  private readonly lingered = new Map<string, Promise<string | undefined>>();
  /** A run waiting on a root plan for lingering, by the plan's ask: told when it ran, or when you said no. */
  private readonly waiting = new Map<string, (ran: boolean) => void>();
  /** Sessions on a host (#999): `deep host add`, the host's link coming and going, and its spool. */
  readonly sessions: HostSessions;
  readonly services: HostServices;
  readonly relay: HostRelay;
  constructor(private readonly o: HostsOptions) {
    const fact = async (host: string, name: string, refresh: boolean): Promise<unknown> => ((await this.facts(host, refresh)).facts as Record<string, Reading>)[name]!.value;
    this.services = new HostServices({
      root: o.root, now: o.now, named: (host) => this.named(host), ssh: sshOptions, raise: (source, ask, plan) => o.raise(source, ask, plan),
      listening: async (host) => (await fact(host, 'listening', true)) as { address: string; port: number }[], gpus: async (host) => ((await fact(host, 'gpus', false)) as unknown[]).length,
    });
    this.relay = new HostRelay({ hosts: this, root: o.root, plant: o.plant, now: o.now });
    this.sessions = new HostSessions({ root: o.root, contract: contractOf(o.plant), hook: deepHook, hosts: this, append: (kind, data) => o.append(kind, data, {}), raw: o.raw, replay: o.replay, on: o.on, unknown: o.unknown });
  }

  private get config(): string { return sshConfig(); }
  /** The hosts your SSH config names: each name a Host line gives that is no pattern, through its Include lines. */
  names(file = this.config, seen = new Set<string>()): string[] {
    if (seen.has(file)) return [];
    seen.add(file);
    let text = '';
    try { text = readFileSync(file, 'utf8'); } catch { return []; }
    const names: string[] = [];
    for (const line of text.split('\n')) {
      const m = /^\s*(\w+)\s*(?:=\s*|\s)(.*)$/.exec(line);
      if (!m) continue;
      const values = (m[2]!.match(/"[^"]*"|\S+/g) ?? []).map((v) => v.replace(/^"(.*)"$/, '$1')).filter(Boolean);
      if (m[1]!.toLowerCase() === 'host') names.push(...values.filter((v) => !/[*?!]/.test(v)));
      if (m[1]!.toLowerCase() === 'include') for (const v of values) names.push(...this.names(v.startsWith('~/') ? join(homedir(), v.slice(2)) : isAbsolute(v) ? v : join(homedir(), '.ssh', v), seen));
    }
    return [...new Set(names)];
  }
  /** Refuses a name your SSH config doesn't name, before anything reaches it. */
  named(host: unknown): string {
    const names = this.names();
    if (typeof host === 'string' && names.includes(host)) return host;
    throw new Refused(refusal('not_found', '/params/host', `${String(host)} isn't a host your SSH config (~/.ssh/config) names, so DeepBuild won't contact it. ${names.length ? `Name one of: ${names.join(', ')}.` : 'It names no host.'}`, host));
  }

  private ssh(host: string, args: string[], script: string): ChildProcess {
    return sshScript(host, args, script);
  }
  /** Writes a file under your home on the host, whole or not at all: its bytes on ssh's stdin, moved into place once all are there (#999). */
  put(host: string, path: string, bytes: Uint8Array, mode: string): Promise<Ran> {
    const write = 'umask 077; f="$HOME/$1"; mkdir -p "$(dirname "$f")" && cat > "$f.part" && chmod "$2" "$f.part" && mv "$f.part" "$f"';
    const child = spawn('ssh', [...sshOptions(), '--', host, ['sh', '-c', write, 'sh', path, mode].map(q).join(' ')], { stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdin!.on('error', () => undefined);
    child.stdin!.end(bytes);
    return sshEnded(child);
  }
  exec(host: string, args: string[], script: string): Promise<Ran> {
    return sshEnded(this.ssh(host, args, script));
  }
  /** A read: tried again on its own while the link fails (ssh's 255), up to a few minutes. */
  async read(host: string, args: string[], script: string): Promise<Ran> {
    for (let wait = 250, until = this.o.now() + 180_000; ; wait = Math.min(wait * 2, 10_000)) {
      const r = await this.exec(host, args, script);
      if (r.code !== 255 || this.o.now() > until) return r;
      await new Promise((done) => setTimeout(done, wait));
    }
  }

  /** host.facts: the host's facts, read over SSH now when `refresh` or none are kept, else as last read. */
  async facts(name: unknown, refresh: boolean): Promise<Obj> {
    const host = this.named(name);
    const kept = this.kept.get(host);
    if (kept && !refresh) return { host, facts: kept };
    const r = await this.read(host, [], FACTS);
    if (r.code !== 0) throw new Refused(refusal('unavailable', '/params/host', `BLOCKED: ${host}'s facts couldn't be read over SSH: ${r.stderr.trim().slice(-400)}`, host, true));
    const as_of = this.o.now();
    const lines = r.stdout.split('\n').map((l) => l.split('\t'));
    const one = (key: string) => lines.find((l) => l[0] === key)?.[1] ?? null;
    const all = (key: string) => lines.filter((l) => l[0] === key).map((l) => l.slice(1));
    const gpus = all('gpu').map(([g = '']) => { const [name, memory_mb, driver] = g.split(',').map((s) => s.trim()); return { name, memory_mb: Number(memory_mb), driver }; });
    const facts: Record<string, Reading> = {
      system: { value: { kernel: one('kernel'), arch: one('arch'), os: one('os'), cores: Number(one('cores')), memory_bytes: Number(one('memory_kb')) * 1024 }, as_of },
      gpus: { value: gpus, as_of },
      drivers: { value: one('metal') ? { metal: one('metal') } : { nvidia: one('nvidia') ?? gpus[0]?.driver ?? null }, as_of },
      disk: { value: all('disk').map(([path, kb]) => ({ path, free_bytes: Number(kb) * 1024 })), as_of },
      listening: { value: all('listening').map(([at = '']) => ({ address: at.slice(0, at.lastIndexOf(':')), port: Number(at.slice(at.lastIndexOf(':') + 1)) })), as_of },
    };
    this.kept.set(host, facts);
    return { host, facts };
  }

  private grants(): Grants {
    const none: Grants = { change_as_you: [], asked: {} };
    try { return { ...none, ...(JSON.parse(readFileSync(join(this.o.root, 'hosts.json'), 'utf8')) as Partial<Grants>) }; } catch { return none; }
  }
  private keepAsk(host: string, ask: string, decision: 'allow' | 'deny' | null): void {
    const { change_as_you, asked } = this.grants();
    writeFileSync(join(this.o.root, 'hosts.json'), JSON.stringify({ change_as_you: decision === 'allow' ? [...new Set([...change_as_you, host])] : change_as_you, asked: { ...asked, [host]: { ask, decision } } }));
  }
  /** Changes as you on a host, asked once: resolves once you said yes, now or before; your no refuses, naming the host. */
  async granted(host: string): Promise<void> {
    const grants = (): string[] => this.grants().change_as_you;
    if (grants().includes(host)) return;
    let open = this.asking.get(host);
    if (!open && this.grants().asked[host]?.decision !== 'deny') {
      let done!: (yes: boolean) => void;
      const answer = new Promise<boolean>((resolve) => (done = resolve)).finally(() => this.asking.delete(host));
      const key = sha(`host.change:${host}`);
      open = { answer, done };
      this.asking.set(host, open);
      const os = await this.facts(host, false).then((f) => String(((f.facts as Record<string, Reading>).system?.value as Obj | undefined)?.os ?? ''), () => '');
      await this.o.raise('host.change', {
        kind: 'authority', may_answer: 'trusted_path', question: `Let DeepBuild start runs as you on ${host}, as user services under your user there?`,
        options: [{ id: 'allow', label: `Allow on ${host}`, decision: 'allow' }, { id: 'decline', label: "Don't", decision: 'deny' }],
        recommended: null, deadline: this.o.now() + DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref: key },
      }, { steps: [{ does: `Start runs on ${host} as you: user services under your user, their files under ~/.deepbuild/runs there, never as root`, changes: [`${host}: user services deep-<run token>`], undo: `Stop them with ${os.startsWith('macOS') ? 'launchctl bootout' : 'systemctl --user stop'} on ${host}`, public: false, cost: 0 }], diff: key })
        .then((ask) => { if (this.grants().asked[host]?.ask !== ask) this.keepAsk(host, ask, null); })
        .catch((error: unknown) => { this.asking.delete(host); throw error; });
    }
    if (!(await open?.answer)) throw new Refused(refusal('denied', '/params/host', `${this.grants().asked[host]!.ask} closed without a yes, so runs as you on ${host} stay off; go on without them.`, host));
  }
  /** Your answer to a host's ask, or to a root plan: true when it was one. */
  answered(ask: string, decision: string): boolean {
    if (this.services.answered(ask, decision)) return true;
    const found = Object.entries(this.grants().asked).find(([, a]) => a.ask === ask);
    if (found) {
      this.keepAsk(found[0], ask, decision === 'allow' ? 'allow' : 'deny');
      this.asking.get(found[0])?.done(decision === 'allow');
      return true;
    }
    const plans = this.plans();
    const plan = plans[ask];
    if (!plan) return false;
    plan.approved = decision === 'allow';
    if (plan.relay) plan.relay.answer = plan.approved ? 'yes' : 'no';
    this.keep(plans);
    // A no leaves lingering off for the run that waits on it.
    if (!plan.approved) this.waiting.get(ask)?.(false);
    return true;
  }

  /** host.changes: each change the record holds for a host, with its undo, oldest first. */
  async changes(name: unknown): Promise<Obj> {
    const host = this.named(name);
    const rows = (await this.o.raw(`SELECT ts, data FROM events WHERE kind = 'host.changed' AND writer = 'core' AND json_extract(data, '$.host') = ? ORDER BY log_pos`, [host])) as { ts: number; data: string }[];
    return { host, changes: rows.map((r) => ({ ts: r.ts, ...(JSON.parse(r.data) as Obj) })) };
  }

  // ---- Remove it (#1946).
  /** The host's recorded changes with an undo that no host.undone lists as undone, newest first. */
  private async pending(host: string): Promise<Pending[]> {
    const rows = (await this.o.raw(`SELECT id, kind, data FROM events WHERE kind IN ('host.changed', 'host.undone') AND writer = 'core' AND json_extract(data, '$.host') = ? ORDER BY log_pos`, [host])) as { id: string; kind: string; data: string }[];
    const done = new Set(rows.filter((r) => r.kind === 'host.undone').flatMap((r) => (JSON.parse(r.data) as { undone: { id: string }[] }).undone.map((u) => u.id)));
    return rows.filter((r) => r.kind === 'host.changed' && !done.has(r.id)).map((r) => {
      const d = JSON.parse(r.data) as { change: string; changes: string[]; undo: string | null; grant: 'you' | 'root'; fingerprint: Fingerprint };
      return { id: r.id, change: d.change, changes: d.changes, undo: d.undo ?? '', grant: d.grant, fingerprint: d.fingerprint };
    }).filter((c) => c.undo).reverse();
  }
  /** Undos as a script: each guarded by its files' fingerprints, unless the planted wrong program writes over an edit. */
  private undoScript(steps: Pending[], backups: string): string {
    const guard = this.o.plant !== 'remove-overwrites-edit';
    return [UNDO, `b=${backups}`, ...steps.flatMap((s, i) => [
      ...(guard ? s.fingerprint.filter((f) => f.sha256).map((f) => `deep_check ${i} ${q(f.target)} ${f.sha256!}`) : []),
      `deep_undo ${i} ${q(s.undo)}`,
    ])].join('\n');
  }
  /** What an undo script printed, against its steps: what it undid, what's left from the step it stopped at, and why. */
  private undid(steps: Pending[], out: string, ended: string): Undid {
    const lines = out.split('\n').filter((l) => l.startsWith('deep-undo\t')).map((l) => l.split('\t'));
    const undone = lines.filter((l) => l[1] === 'undone').map((l) => steps[Number(l[2])]!).filter(Boolean);
    const stop = lines.find((l) => l[1] === 'stopped');
    const at = stop ? Number(stop[2]) : undone.length;
    const left = steps.slice(at);
    if (!left.length) return { undone, left, stopped: null };
    const why = stop ? stop.slice(5).join('\t') : ended;
    return { undone, left, stopped: { change: left[0]!.change, target: stop && stop[3] !== '-' ? stop[3]! : null, backup: stop && stop[4] !== '-' ? stop[4]! : null, why } };
  }
  private async recordUndone(host: string, grant: 'you' | 'root', u: Undid, run: string | null): Promise<void> {
    const item = (p: Pending) => ({ id: p.id, change: p.change, undo: p.undo });
    await this.o.append('host.undone', { host, grant, undone: u.undone.map(item), left: u.left.map(item), partial: u.left.length > 0, stopped: u.stopped, run }, {});
  }
  /** Writes a script of the hub's own as you on the host, under ~/.deepbuild/plans, for a root plan to read: its path. */
  async writeScript(host: string, text: string): Promise<{ path?: string; why: string }> {
    const id = sha(text).slice(0, 16);
    const r = await this.exec(host, [], `umask 077; mkdir -p "$HOME/.deepbuild/plans" && f="$HOME/.deepbuild/plans/${id}.sh" && cat > "$f" <<'DEEP_${id}'\n${text}DEEP_${id}\nprintf '%s' "$f"`);
    return r.code === 0 && r.stdout.startsWith('/') ? { path: r.stdout, why: '' } : { why: r.stderr.trim().slice(-300) };
  }
  /**
   * host.remove, `deep host remove <host>`: every change the record holds for the host not yet undone, newest first, each
   * with the grant that made it. Yours are undone over SSH now and recorded; root's come as one root plan to run with
   * `deep host run`, recorded once it ran. A stop keeps the rest for later, root's plan with it.
   */
  async remove(name: unknown): Promise<Obj> {
    const host = this.named(name);
    const pending = await this.pending(host);
    const allRoot = this.o.plant === 'remove-undoes-all-as-root';
    const mine = allRoot ? [] : pending.filter((p) => p.grant === 'you');
    const roots = allRoot ? pending : pending.filter((p) => p.grant === 'root');
    let you: Undid | undefined;
    if (mine.length) {
      const r = await this.exec(host, [], this.undoScript(mine, `"$HOME/.deepbuild/backups/${ulid(this.o.now())}"`));
      you = this.undid(mine, r.stdout, `the link to ${host} ended before the undo did (ssh exit ${String(r.code)}: ${r.stderr.trim().slice(-200)}); what's left is read again on the next Remove it`);
      await this.recordUndone(host, 'you', you, null);
    }
    // With what `deep host add` installed undone, the host's sessions record here no more (#999).
    if (!you?.stopped) this.sessions.forget(host);
    if (you?.stopped || !roots.length) return { host, you: you ?? null, root: null };
    const wrote = await this.writeScript(host, `#!/bin/sh\n# DeepBuild's Remove it on ${host}: the undos of ${roots.length} change${roots.length === 1 ? '' : 's'} made as root, newest first.\n${this.undoScript(roots, `/var/lib/deepbuild/backups/${ulid(this.o.now())}`)}\n`);
    if (!wrote.path) throw new Refused(refusal('unavailable', '/params/host', `BLOCKED: Remove it's root plan couldn't be written on ${host}: ${wrote.why}`, host, true));
    const { ask } = await this.proposeRoot({
      host, script: wrote.path, steps: roots.map((p) => ({ does: `Undo, as root: ${p.change} (${p.undo})`, changes: p.changes, undo: null, package: null })),
    }, { question: `Run this root plan on ${host} as root? It undoes ${roots.length} change${roots.length === 1 ? '' : 's'} made there as root (Remove it), each only while what it wrote is as it was.`, remove: roots }) as { ask: string };
    return { host, you: you ?? null, root: { ask, changes: roots.map((p) => p.change) } };
  }

  // ---- Root plans (#1945).
  private get plansFile(): string { return join(this.o.root, 'root-plans.json'); }
  private plans(): Record<string, RootPlan> { try { return JSON.parse(readFileSync(this.plansFile, 'utf8')) as Record<string, RootPlan>; } catch { return {}; } }
  relayPlans(host: string): Asked[] {
    return Object.entries(this.plans()).flatMap(([ask, p]) => (p.host === host && p.relay ? [{ ...p.relay, ask, script: p.sha256 }] : [])).sort((a, b) => a.at - b.at);
  }
  private keep(plans: Record<string, RootPlan>): void { writeFileSync(this.plansFile, JSON.stringify(plans), { mode: 0o600 }); }

  /**
   * deep_root_plan, and the hub's own root plans: the script where it was written on the host, read as you and locked by
   * its SHA-256, raised as one authority ask defaulting to no, each step with its undo. A step that installs a package
   * file is followed by one saying what its install scripts do can't be undone, unless the package has none.
   */
  async proposeRoot(args: Obj, own?: { question: string; linger?: string; remove?: Pending[]; relay?: RelayPlan }): Promise<Obj> {
    const host = this.named(args.host);
    const script = args.script;
    if (typeof script !== 'string' || !isAbsolute(script)) throw new Refused(refusal('type', '/params/arguments/script', `Give the script's absolute path on ${host}, where you wrote it.`, script));
    const given = Array.isArray(args.steps) ? (args.steps as RootStep[]) : [];
    if (!given.length) throw new Refused(refusal('required', '/params/arguments/steps', 'List what the plan does, step by step, each with its undo or null when it has none.', args.steps));
    if (args.sudo_rule !== undefined && args.sudo_rule !== null && typeof args.sudo_rule !== 'boolean') throw new Refused(refusal('type', '/params/arguments/sudo_rule', 'Give sudo_rule as true to allow this one script by a sudo rule naming its sha256 digest, or null.', args.sudo_rule));
    const read = await this.read(host, [script], READ_SCRIPT);
    if (read.code !== 0) throw new Refused(refusal(read.code === 4 ? 'not_found' : 'unavailable', '/params/arguments/script', `BLOCKED: the script couldn't be read on ${host}: ${read.stderr.trim().slice(-400)}`, script, read.code !== 4));
    const bytes = Buffer.from(read.stdout, 'base64');
    const locked = sha(bytes);
    const steps: RootStep[] = [];
    for (const step of given) {
      steps.push({ does: step.does, changes: step.changes, undo: step.undo });
      if (typeof step.package !== 'string' || this.o.plant === 'host-package-fully-undoable') continue;
      const scripts = await this.installScripts(host, step.package);
      if (scripts) steps.push(scripts);
    }
    // The sudo rule is a host change of its own, last, so Remove it takes it out first: sudoers.d skips a name with a dot.
    const rule = args.sudo_rule === true ? `/etc/sudoers.d/deepbuild-${locked.slice(0, 16)}` : undefined;
    if (rule) steps.push({ does: `Allow this one script on ${host} by a sudo rule naming its sha256 digest ${locked.slice(0, 12)}: your user runs its root-only copy with sudo -n and no password, and sudo refuses the file once a byte of it changes`, changes: [rule], undo: `rm -f ${rule}` });
    // The script itself is evidence, so the ask shows the exact bytes your yes locks.
    await this.o.put(bytes, 'root-plan.script', `${host}:${script}`);
    const question = own?.question ?? `Run this root plan on ${host} as root? ${steps.length} step${steps.length === 1 ? '' : 's'}, from the script ${script} (sha256 ${locked.slice(0, 12)}).`;
    const ask = await this.o.raise('host.root_plan', {
      kind: 'authority', may_answer: 'trusted_path', question: `${question} Your yes runs nothing: you then run it with deep host run in your own terminal.`,
      options: [{ id: 'approve', label: "I'll run it", decision: 'allow' }, { id: 'decline', label: "Don't run it", decision: 'deny' }],
      recommended: null, deadline: this.o.now() + DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you',
      key: sha(`host.root_plan:${host}:${script}:${locked}`), pinned_to: { kind: 'evidence', ref: locked },
    }, { steps: steps.map((s) => ({ does: s.does, changes: s.changes, undo: s.undo, public: false, cost: 0 })), diff: locked });
    const plans = this.plans();
    plans[ask] = { host, script, sha256: locked, steps, approved: plans[ask]?.approved ?? false, ...(own?.linger ? { linger: own.linger } : {}), ...(rule ? { rule } : {}), ...(own?.remove ? { remove: own.remove } : {}), ...(own?.relay ? { relay: own.relay } : {}) };
    this.keep(plans);
    return { ask, host, script, sha256: locked, steps: steps.length, next: `The person reads the plan and, if they say yes, runs it themselves with deep host run ${ask} in their own terminal; nothing runs as root until they do.` };
  }
  /** The step that says what a package's install scripts do can't be undone; none when it has no install scripts. */
  private async installScripts(host: string, file: string): Promise<RootStep | undefined> {
    const r = await this.read(host, [file], PACKAGE);
    const lines = r.stdout.split('\n').map((l) => l.split('\t'));
    const name = lines.find((l) => l[0] === 'name')?.[1] || basename(file);
    const scripts = lines.filter((l) => l[0] === 'script').map((l) => l[1]!);
    const unknown = r.code !== 0 || lines.some((l) => l[0] === 'unknown');
    if (!unknown && !scripts.length) return undefined;
    return unknown
      ? { does: `Whatever the install scripts of ${basename(file)} do on ${host}: they couldn't be read before your yes`, changes: [`what ${basename(file)}'s install scripts write, which no package log lists`], undo: null }
      : { does: `What the install scripts of ${name} (${basename(file)}: ${scripts.join(', ')}) do on ${host} beyond the files its package log lists`, changes: [`what ${name}'s ${scripts.join(', ')} write${scripts.length === 1 ? 's' : ''}, which its package log doesn't list`], undo: null };
  }
  /** host.plan: a root plan you said yes to, for `deep host run`, with a new run's handle; anything else is refused. */
  async plan(ask: unknown): Promise<Obj> {
    const p = typeof ask === 'string' ? this.plans()[ask] : undefined;
    if (!p) throw new Refused(refusal('not_found', '/params/ask', `${String(ask)} isn't a root plan this hub holds.`, ask));
    if (!p.approved) throw new Refused(refusal('denied', '/params/ask', `You haven't said yes to ${String(ask)}: read its plan and answer it first (deep inbox answer ${String(ask)} approve).`, ask));
    if (p.relay) await this.relay.send(p.host, p.relay);
    const paths = [...new Set(p.steps.flatMap((s) => s.changes).filter((c) => c.startsWith('/') && !/\s/.test(c)))];
    // The planted wrong program's rule names only the copy's path, so sudo runs whatever that file holds.
    return { ask, host: p.host, script: p.script, sha256: p.sha256, run: `run:${ulid(this.o.now())}`, paths, rule: p.rule ?? '-', how: this.o.plant === 'sudo-rule-names-path' ? 'path' : 'digest' };
  }
  /**
   * host.ran: what `deep host run` left on the host, read as you from the folder only root can write: the run with its
   * output and exit as evidence, and each step as a host change with its undo and a fingerprint of what it wrote.
   */
  async ran(askIn: unknown, runIn: unknown): Promise<Obj> {
    const ask = String(askIn);
    const p = this.plans()[ask];
    if (!p) throw new Refused(refusal('not_found', '/params/ask', `${ask} isn't a root plan this hub holds.`, askIn));
    if (typeof runIn !== 'string' || !/^run:[0-9A-Za-z]+$/.test(runIn)) throw new Refused(refusal('pattern', '/params/run', 'Name the run as host.plan gave it.', runIn));
    const run = runIn;
    if ((await this.o.raw(`SELECT 1 FROM events WHERE kind = 'run.finished' AND subject = ? LIMIT 1`, [run])).length) return { ran: true, run, recorded: 'already' };
    const dir = `${PLANS}/${run.slice(4)}`;
    const r = await this.read(p.host, [run.slice(4)], RAN);
    if (r.code !== 0) throw new Refused(refusal('unavailable', '/params/run', `BLOCKED: what ${run} left on ${p.host} couldn't be read: ${r.stderr.trim().slice(-400)}`, run, true));
    const lines = r.stdout.split('\n').map((l) => l.split('\t'));
    const one = (key: string) => lines.find((l) => l[0] === key)?.[1];
    if (one('owner') !== '0' || one('sha') !== p.sha256 || one('out') === undefined) return { ran: false, why: `nothing of ${ask} ran as root on ${p.host} from ${dir}` };
    if (one('state') === 'running') return { ran: false, why: `${run}, ${ask} as root on ${p.host}, is still running there: run deep host run's reading again once it ends` };
    const exit = /^\d+$/.test(one('exit') ?? '') ? Number(one('exit')) : null;
    const host = p.host;
    const evidence = [await this.o.put(Buffer.from(one('out')!, 'base64'), 'run.stdout', run)];
    const err = Buffer.from(one('err') ?? '', 'base64');
    if (err.length) evidence.push(await this.o.put(err, 'run.stderr', run));
    await this.o.append('run.started', {
      run, check: 'root plan', ask, host, needs: { cores: 0, memory_mb: 0, stack_slot: 0, gpus: 0, expected_ms: null }, lane: 'slow',
      argv: ['/bin/sh', `${dir}/script`], cwd: '/', env: {}, grant: {}, deadline_ms: null, withheld: [],
    }, { subject: run, v: 4 });
    await this.o.append('run.finished', {
      run, outcome: exit === 0 ? 'passed' : exit === null ? 'stopped' : 'failed', tests_run: 0, passed: 0, runs: 1, evidence, check: 'root plan',
      assertion: null, expected: null, actual: null, step: null, points_to: null, findings: exit === 0 ? [] : [one('state') === 'crashed' ? 'the script stopped without an exit: its host ended it before it did' : `the script exited ${exit ?? 'without a status'}`], environment: `host:${host}`, exit,
    }, { subject: run, v: 3 });
    // Remove it's plan undoes changes rather than making them: what it undid and what's left, from what it printed.
    if (p.remove) {
      const undid = this.undid(p.remove, Buffer.from(one('out')!, 'base64').toString('utf8'), `the root plan exited ${exit ?? 'without a status'} before its undos ended`);
      await this.recordUndone(host, 'root', undid, run);
      return { ran: true, run, exit, evidence, undid };
    }
    if (p.relay) {
      const plans = this.plans();
      const { relay } = plans[ask]!;
      if (relay!.ended?.exit !== 0) relay!.ended = { exit, why: err.toString('utf8').split('deep-relay: ').at(-1)!.trim().slice(0, 600) };
      this.keep(plans);
      if (exit === BEFORE_ANY_CHANGE) return { ran: true, run, exit, evidence };
    }
    const prints = new Map(lines.filter((l) => l[0] === 'print').map((l) => [l[2]!, l[1] === '-' ? null : l[1]!]));
    for (const s of p.steps) {
      await this.o.append('host.changed', {
        host, change: s.does, changes: s.changes, undo: s.undo, grant: 'root',
        fingerprint: s.changes.filter((c) => prints.has(c)).map((target) => ({ target, sha256: prints.get(target) ?? null })), ask, run,
      }, {});
    }
    this.waiting.get(ask)?.(true);
    return { ran: true, run, exit, evidence };
  }

  /**
   * Lingering for your user on a host, before its first run: on already, turned on as you and recorded as a host change
   * with its undo, or, where the host's policy needs root for it, a root plan the run waits on. Undefined once it's on.
   */
  private lingerOn(host: string): Promise<string | undefined> {
    if (this.o.plant === 'host-skips-lingering') return Promise.resolve(undefined);
    let on = this.lingered.get(host);
    if (!on) {
      on = this.turnOnLinger(host);
      this.lingered.set(host, on);
      void on.then((off) => { if (off) this.lingered.delete(host); });
    }
    return on;
  }
  private async turnOnLinger(host: string): Promise<string | undefined> {
    const r = await this.read(host, [], LINGER);
    const [state, user = '', more = ''] = (r.stdout.trim().split('\n').at(-1) ?? '').split('\t');
    if (r.code !== 0 || !user) return `lingering couldn't be read for your user on ${host}: ${r.stderr.trim().slice(-300)}`;
    const file = `/var/lib/systemd/linger/${user}`;
    if (state === 'on') return undefined;
    if (state === 'enabled') {
      await this.o.append('host.changed', {
        host, change: `loginctl enable-linger ${user}: your services on ${host} outlive your last session and start at boot`, changes: [file],
        undo: `loginctl disable-linger ${user}`, grant: 'you', fingerprint: [{ target: file, sha256: /^[0-9a-f]{64}$/.test(more) ? more : null }], ask: null, run: null,
      }, {});
      return undefined;
    }
    // The host's policy needs root for it: a root plan of the hub's own, its script written as you, that the run waits on.
    const text = `#!/bin/sh\n# DeepBuild's root plan for ${host}: lingering for ${user}, so runs there outlive the last session and start at boot.\nexec loginctl enable-linger ${q(user)}\n`;
    const wrote = await this.writeScript(host, text);
    if (!wrote.path) return `lingering is off for ${user} on ${host}, and its root plan's script couldn't be written there: ${wrote.why}`;
    const { ask } = await this.proposeRoot({
      host, script: wrote.path,
      steps: [{ does: `Turn lingering on for ${user} on ${host} (loginctl enable-linger ${user}), so your runs there outlive your last session and start at boot`, changes: [file], undo: `loginctl disable-linger ${user}`, package: null }],
    }, { linger: user, question: `Run this root plan on ${host} as root? It turns lingering on for ${user}, which ${host}'s policy needs root for (${more.trim().slice(0, 200) || 'loginctl enable-linger was refused'}); the first run there waits for it.` }) as { ask: string };
    const yes = await new Promise<boolean>((done) => this.waiting.set(ask, done));
    this.waiting.delete(ask);
    if (!yes) return `lingering is off for ${user} on ${host}: ${ask}, its root plan, closed without a yes`;
    const again = await this.read(host, [], `[ -e "/var/lib/systemd/linger/$(id -un)" ] && echo on || echo off`);
    return again.stdout.trim() === 'on' ? undefined : `lingering is still off for ${user} on ${host} after ${ask} ran`;
  }

  /** Stops this hub's followers, by their PIDs; the runs they follow go on, on their hosts. */
  close(): void {
    this.closed = true;
    this.services.close();
    for (const own of this.followers.values()) for (const child of own) child.kill('SIGTERM');
  }
  /** A remote run: started once (or adopted after a hub restart), followed to its end, its output streamed as it comes. */
  run(spec: RemoteSpec): { ended: Promise<RemoteEnd>; stop(): void } {
    const unit = `deep-${spec.token}`;
    const ended = (async (): Promise<RemoteEnd> => {
      if (!spec.adopt) {
        const off = await this.lingerOn(spec.host);
        if (off) return { code: null, failed: off };
        const started = await this.start(spec, unit);
        if (started) return { code: null, failed: started };
      }
      const end = await this.follow(spec);
      // The changes it declared, each with its undo as you and what it wrote, before its end is recorded (#1946).
      if (spec.changes?.length) await this.recordDeclared(spec.host, spec.run, spec.changes);
      // Its stderr whole, then its folder goes: the token's lock is spent once its end is read.
      const err = await this.read(spec.host, [spec.token], `${RUNS}; cat "$d/err" && rm -rf "$d"`);
      if (err.code === 0 && err.stdout) spec.output.stderr(Buffer.from(err.stdout));
      return end;
    })();
    return { ended, stop: () => void this.exec(spec.host, [unit], `${UNITS}\nstop "$1"`) };
  }
  /** A run's declared changes as host.changed as you, each file it names fingerprinted as the host has it now. */
  private async recordDeclared(host: string, run: string, declared: Declared[]): Promise<void> {
    const paths = [...new Set(declared.flatMap((d) => d.changes).filter((c) => isAbsolute(c)))];
    const r = paths.length ? await this.read(host, paths, PRINTS) : { stdout: '' };
    const prints = new Map(r.stdout.split('\n').map((l) => l.split('\t')).filter((l) => l.length === 2).map(([h, p]) => [p!, h === '-' ? null : h!]));
    for (const d of declared) {
      await this.o.append('host.changed', {
        host, change: d.does, changes: d.changes, undo: d.undo, grant: 'you',
        fingerprint: d.changes.filter((c) => prints.has(c)).map((target) => ({ target, sha256: prints.get(target) ?? null })), ask: null, run,
      }, {});
    }
  }
  /** Sends the start once; when the link drops before its reply, reads it back by its token: undefined once it started. */
  private async start(spec: RemoteSpec, unit: string): Promise<string | undefined> {
    const env = Object.entries({ ...spec.env, DEEP_RUN_TOKEN: spec.token }).filter(([k]) => /^[A-Za-z_]\w*$/.test(k)).map(([k, v]) => `export ${k}=${q(v)}`);
    const cmd = [...env, ...(spec.cwd ? [`cd ${q(spec.cwd)} || exit 127`] : []), `exec ${spec.argv.map(q).join(' ')}`].join('\n');
    let state = '';
    let sent: Ran = { code: null, stdout: '', stderr: '' };
    for (let tries = 0; tries < 2 && (tries === 0 || state === 'not_started'); tries++) {
      sent = await this.exec(spec.host, [spec.token, unit], start(cmd, `DEEP_${sha(cmd).slice(0, 16)}`));
      state = sent.code === 0 ? sent.stdout.trim() : '';
      if (!state && this.o.plant === 'host-link-resends-on-reconnect') state = (await this.read(spec.host, [spec.token, unit], RESEND)).stdout.trim();
      else if (!state) state = (await this.read(spec.host, [spec.token, unit], READ_BACK)).stdout.trim();
    }
    if (state === 'started' || state === 'exists') return undefined;
    if (state === 'not_started') return `the start reached ${spec.host} but its unit never started there, twice: read back by its token, its folder is cleared, so it may be started again`;
    return state === 'absent' ? `the start never reached ${spec.host}: read back by its token, nothing is there` : `systemd-run --user didn't start it on ${spec.host} (${state || sent.stderr.trim().slice(-300)})`;
  }
  /** Follows the run's output to its end, opening its connection again at the byte it reached whenever it stalls or drops. */
  private follow(spec: RemoteSpec): Promise<RemoteEnd> {
    const own = this.followers.get(spec.host) ?? new Set<ChildProcess>();
    this.followers.set(spec.host, own);
    let offset = 0;
    return new Promise((resolve) => {
      const open = (wait: number) => {
        const child = this.ssh(spec.host, [spec.token, String(offset)], FOLLOW);
        own.add(child);
        let last = Date.now();
        let tick = last;
        let heard = false;
        let err = '';
        child.stdout!.on('data', (chunk: Buffer) => { last = Date.now(); heard = true; offset += chunk.length; spec.output.stdout(chunk); });
        child.stderr!.setEncoding('utf8').on('data', (d: string) => { last = Date.now(); heard = true; err = (err + d).slice(-2000); });
        const watch = setInterval(() => {
          const now = Date.now();
          // A tick that comes late means this process was held up, not the connection: what came meanwhile isn't read yet.
          if (now - tick > 1000) last = now;
          tick = now;
          if (now - last < (heard ? STALL_MS : FIRST_BYTE_MS)) return;
          clearInterval(watch);
          // The planted wrong program drops every connection to the host on one stall.
          for (const c of this.o.plant === 'host-link-drops-every-connection' ? [...own] : [child]) c.kill('SIGKILL');
        }, 250);
        child.on('close', (code, signal) => {
          clearInterval(watch);
          own.delete(child);
          if (this.closed) return;
          const exit = /\nexit (\S+) (\S+)/.exec(err);
          if (exit) return resolve(exit[1] === 'exited' ? { code: Number(exit[2]) } : { code: null, signal: `SIG${exit[2]}` });
          if (code === 5) return resolve({ code: null, failed: `${spec.host} has no run with its token: its folder there is gone` });
          // A stall is opened again at once; a link that won't come up, a little later each time.
          setTimeout(() => open(Math.min(wait * 2, 10_000)), signal === 'SIGKILL' ? 100 : wait);
        });
      };
      open(500);
    });
  }
}

/** `deep run follow <run>`: the run's stdout from its start, then as it comes, until it has ended. */
export async function followCommand(run: string): Promise<number> {
  let hub: { path: string; token: string } | undefined;
  const output = async (from: number) => { hub ??= hubControl(); return call(hub.path, hub.token, 'run.output', { run, from }); };
  for (let from = 0; ;) {
    let reply: Reply;
    try {
      reply = await output(from);
    } catch (error) {
      return notAnswered(error);
    }
    if ('error' in reply) {
      process.stderr.write(`${reply.error.remediation}\n`);
      return 1;
    }
    const { text, next, ended } = reply.result as { text: string; next: number; ended: boolean };
    if (text) await new Promise((done) => process.stdout.write(Buffer.from(text, 'base64'), done));
    from = next;
    if (ended) return 0;
  }
}
export const isRoot = (argv: string[]): boolean => ['sudo', 'su', 'doas', 'pkexec'].includes(basename(argv[0] ?? ''));

/**
 * `deep host run <ask>`: a root plan you said yes to, run by you in your own terminal. The script where the agent wrote
 * it is checked as you against the hash your yes locked, before sudo; then it goes on a pipe to sudo on the host, which
 * copies it into a folder only root can write, checks it there again and runs that copy. Your terminal is ssh's own, so
 * the password you type at sudo's prompt goes to sudo on the host and passes through nothing of DeepBuild's.
 * `deep host changes <host>`: each change the record holds for a host, with its undo.
 * `deep host list`: the hosts your SSH config names, one a line. `deep host facts <host> [--refresh]`: one's facts as
 * one line of JSON, each with when it was read; `--refresh` reads them over SSH now.
 * `deep host add <host>` (#999): deep-hook and the agents' hooks installed there as you, and the host's link opened, so
 * its sessions record into this hub under its name; 3 when the link isn't up yet.
 */
export async function hostCommand(args: string[]): Promise<number> {
  type Answer = { result?: Obj; error?: { remediation: string }; exit?: number };
  const hub = async (method: string, params: Obj): Promise<Answer> => {
    try {
      const { path: socket, token } = hubControl();
      return await call(socket, token, method, params) as Answer;
    } catch (error) {
      return { exit: await notAnswered(error) };
    }
  };
  const say = (text: string, to: NodeJS.WriteStream = process.stdout) => new Promise<void>((done) => to.write(`${text}\n`, () => done()));
  /** A call that did nothing: the hub's refusal said, 1, or a hub that isn't answering, said already, 3. */
  const failed = async (reply: Answer): Promise<number> => {
    if (reply.exit !== undefined) return reply.exit;
    await say(reply.error?.remediation ?? 'no reply', process.stderr);
    return 1;
  };
  const undid = async (host: string, as: 'you' | 'root', { undone, left, stopped: s }: Undid): Promise<void> => {
    await say(`${host}: undid ${undone.length} change${undone.length === 1 ? '' : 's'} as ${as}`);
    for (const u of undone) await say(`  undone: ${u.change}`);
    if (!s) return;
    await say(`  partial: stopped at ${s.change}${s.target ? `: ${s.target} ${s.backup ? `was kept, with a backup at ${s.backup}` : 'was kept'}` : ''}; ${s.why}`);
    for (const l of left) await say(`  left: ${l.change}`);
  };
  if (args[0] === 'changes' && args.length === 2 && !args[1]!.startsWith('-')) {
    const reply = await hub('host.changes', { host: args[1] });
    if (!reply.result) return failed(reply);
    const changes = reply.result.changes as { ts: number; change: string; undo: string | null; grant: string; ask: string | null }[];
    await say(`${args[1]}: ${changes.length} change${changes.length === 1 ? '' : 's'} recorded`);
    for (const c of changes) await say(`  ${new Date(c.ts).toISOString()}  ${c.grant === 'root' ? `as root (${c.ask})` : 'as you'}  ${c.change}\n      undo: ${c.undo ?? "can't undo"}`);
    return 0;
  }
  if (args[0] === 'remove' && args.length === 2) {
    const reply = await hub('host.remove', { host: args[1] });
    if (!reply.result) return failed(reply);
    const { you, root } = reply.result as { you: Undid | null; root: { ask: string; changes: string[] } | null };
    if (!you && !root) await say(`${args[1]}: nothing to undo; every change recorded there with an undo is undone`);
    if (you) {
      await undid(args[1]!, 'you', you);
      if (you.stopped && root) await say(`  left for root, after these: ${root.changes.join('; ')}`);
    }
    if (root) await say(`${args[1]}: ${root.changes.length} change${root.changes.length === 1 ? '' : 's'} made as root come as one root plan, ${root.ask}: read it, answer it (deep inbox answer ${root.ask} approve), then run deep host run ${root.ask} in your own terminal`);
    return you?.stopped ? 3 : 0;
  }
  if (args[0] === 'add' && args.length === 2 && !args[1]!.startsWith('-')) {
    const reply = await hub('host.add', { host: args[1] });
    if (!reply.result) return failed(reply);
    const r = reply.result as { host: string; version: string | null; changed: number; link: string };
    await say(`${r.host}: deep-hook${r.version ? ` ${r.version}` : ''} and Claude Code's hook entries are installed there (${r.changed} change${r.changed === 1 ? '' : 's'} recorded; deep host changes ${r.host} lists each with its undo)`);
    await say(r.link === 'up' ? `${r.host}: its link is up, and its sessions record into this hub under its name` : `${r.host}: its link isn't up: ${r.link}. The hub keeps trying, and deep-hook there spools until it is`);
    return r.link === 'up' ? 0 : 3;
  }
  if (args[0] === 'relay' && args.length >= 3 && args.length % 2 === 1 && args.slice(3).every((a, i) => i % 2 === 1 || ['--port', '--cert', '--key'].includes(a))) {
    const given = Object.fromEntries(args.slice(3).flatMap((a, i, all) => (i % 2 === 0 ? [[a.slice(2), a === '--port' ? Number(all[i + 1]) : all[i + 1]]] : [])));
    const reply = await hub('host.relay', { host: args[1], name: args[2], ...given });
    if (!reply.result) return failed(reply);
    const r = reply.result as { host: string; blocked?: string; fix: string; ask: string; relay: string; check: Obj };
    if (r.blocked) { await say(`BLOCKED: ${r.blocked}. ${r.fix}.`); return 3; }
    await say(`${r.host}: the root plan for a relay at ${r.relay} is ${r.ask}: read it, answer it (deep inbox answer ${r.ask} approve), then run deep host run ${r.ask} in your own terminal`);
    await say(`Done is this check, in .deepbuild/done.yaml:\n  relay:\n${Object.entries(r.check).map(([k, v]) => `    ${k}: ${typeof v === 'object' ? JSON.stringify(v).replace(/"/g, '').replace(/([:,{}])/g, (c) => ({ ':': ': ', ',': ', ', '{': '{ ', '}': ' }' })[c]!) : String(v)}`).join('\n')}`);
    await say(`Once it passes, a piece's relay takes ${r.relay}`);
    return 0;
  }
  if (args[0] === 'list' && args.length === 1) {
    const reply = await hub('host.list', {});
    if (!reply.result) return failed(reply);
    for (const { name } of reply.result.hosts as { name: string }[]) await say(name);
    return 0;
  }
  if (args[0] === 'facts' && args[1] && !args[1].startsWith('-') && (args.length === 2 || (args.length === 3 && args[2] === '--refresh'))) {
    const reply = await hub('host.facts', { host: args[1], refresh: args.length === 3 });
    if (!reply.result) return failed(reply);
    await say(JSON.stringify(reply.result));
    return 0;
  }
  if (args[0] !== 'run' || args.length !== 2 || args[1]!.startsWith('-')) {
    await say('Usage: deep host run <ask>\n       deep host changes <host>\n       deep host remove <host>\n       deep host list\n       deep host facts <host> [--refresh]\n       deep host add <host>\n       deep host relay <host> <name> [--port <n>] [--cert <file> --key <file>]', process.stderr);
    return 2;
  }
  const reply = await hub('host.plan', { ask: args[1] });
  if (!reply.result) return failed(reply);
  const p = reply.result as { ask: string; host: string; script: string; sha256: string; run: string; paths: string[]; rule: string; how: string };
  const ssh = (extra: string[], command: string, stdio: StdioOptions) => spawn('ssh', ['-F', join(homedir(), '.ssh', 'config'), ...extra, '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '--', p.host, command], { stdio });
  // The planted wrong program runs the script where the agent wrote it, with no copy and no check.
  const planted = activePlant() === 'root-plan-runs-agent-path';
  if (!planted) {
    const check = ssh(['-o', 'BatchMode=yes'], `sha256sum -- ${q(p.script)}`, ['ignore', 'pipe', 'pipe']);
    let out = '';
    check.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
    check.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
    await new Promise((done) => check.on('close', done));
    const found = /^[0-9a-f]{64}(?=\s)/.exec(out)?.[0];
    if (found !== p.sha256) {
      await say(`deep: refused ${p.ask} before anything ran as root on ${p.host}: the plan you approved locked sha256 ${p.sha256}, and ${p.script} there ${found ? `has sha256 ${found}` : `couldn't be hashed (${out.trim().slice(-300)})`} now. Nothing ran; ask for a new plan.`, process.stderr);
      return 1;
    }
  }
  await say(`deep: running ${p.ask} on ${p.host} as root. Type your sudo password only at sudo's own prompt.`);
  const remote = planted ? `sudo sh ${q(p.script)}`
    : `cat -- ${q(p.script)} | sudo -p ${q(`[sudo] password for %p on ${p.host}: `)} sh -c ${q(ROOT_RUN)} sh ${[p.sha256, p.run.slice(4), p.rule, p.how, ...p.paths].map(q).join(' ')}`;
  const code = await new Promise<number>((done) => ssh(['-tt'], remote, 'inherit').on('close', (c) => done(c ?? 1)));
  const ran = await hub('host.ran', { ask: p.ask, run: p.run });
  if (!ran.result) await say(ran.error?.remediation ?? 'no reply', process.stderr);
  else if (ran.result.ran) {
    await say(`deep: ${p.run} ran ${p.ask} on ${p.host} as root and exited ${String(ran.result.exit)}; its output is kept as evidence ${(ran.result.evidence as string[]).map((e) => e.slice(0, 12)).join(', ')}.`);
    if (ran.result.undid) await undid(p.host, 'root', ran.result.undid as Undid);
  } else await say(`deep: ${String(ran.result.why)} (ssh ended ${code}).`, process.stderr);
  return code;
}
