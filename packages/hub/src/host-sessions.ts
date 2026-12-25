// Sessions on a host (#999; design: Blocks for work on your other machines, Sessions on a host). `deep host add` on a
// host your SSH config names installs deep-hook and Claude Code's hook entries there as you, each a host change with
// its undo. The hooks reach ~/.deepbuild/hub.sock on the host, a socket the hub's SSH link forwards to a listener of
// its own here (host-link.ts), so nothing listens on the host's network and every hook over it carries the host's
// name. While the link is down deep-hook there spools and fails open as it does here. When it returns the hub takes
// that spool before any hook from the host: moved aside there, copied here and synced, removed there, then replayed in
// the order it was written.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, normalize } from 'node:path';
import { namedByConfig, OWN_BY_NAME, runnerConfig } from '@deepbuild/gate';
import { scriptsOf, type Changes } from './claim-changes.js';
import { claudeCommand, longestDeadline, ourGroups, withHooks } from './claude-settings.js';
import { madeBy } from './session-facts.js';
import { shellQuote as q } from './shell.js';
import { syncPath, writeAtomic } from './vfs.js';
import { refusal, Refused, ulid } from './wire.js';
import { parseYaml } from './yaml.js';

type Obj = Record<string, unknown>;
const sha = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/**
 * A host whose sessions record here: its home, its deep-hook, the version and contract that deep-hook reported when
 * the link last came up, and the hub's own then, which `deep doctor` reads beside them.
 */
interface AddedHost { home: string; hook: string; version: string | null; contract: string | null; hubVersion: string; hubContract: string }
/** This hub's version, as its package says it. */
const HUB_VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
/** The hosts added, by name; the event loop reads the same file to open each one's link. */
export function addedHosts(root: string): Record<string, AddedHost> {
  try { return (JSON.parse(readFileSync(join(root, 'host-sessions.json'), 'utf8')) as { hosts?: Record<string, AddedHost> }).hosts ?? {}; } catch { return {}; }
}
/** Where a host's hooks reach the hub: the socket its link forwards. */
export const hostSocket = (home: string): string => `${home}/.deepbuild/hub.sock`;
/** A host's name as a file name here: an SSH config may name a host with any characters, a path's among them. */
export const hostKey = (host: string): string => sha(host).slice(0, 16);

/** Node's name for a host's architecture, by what `uname -sm` prints there. */
const ARCH: Record<string, string> = { 'Linux aarch64': 'arm64', 'Linux arm64': 'arm64', 'Linux x86_64': 'x64' };
/** What `deep host add` reads first: the home, the machine, the hash of each program it installs, and the text of each file it merges into. */
const LOOK = String.raw`printf 'home\t%s\nmachine\t%s %s\n' "$HOME" "$(uname -s)" "$(uname -m)"
for p in .deepbuild/bin/deep-hook .deepbuild/rules.json; do [ -f "$HOME/$p" ] && printf 'has\t%s\t%s\n' "$p" "$(sha256sum < "$HOME/$p" | cut -d' ' -f1)"; done
for p in .claude/settings.json .deepbuild/config.json; do [ -f "$HOME/$p" ] && printf 'text\t%s\t%s\t%s\n' "$p" "$(stat -c %a "$HOME/$p")" "$(base64 -w0 < "$HOME/$p")"; done
true`;
/** Keeps a file as it was before a merge, by its hash, for the change's undo. */
const KEEP = String.raw`umask 077; d="$HOME/.deepbuild/originals"; mkdir -p "$d" && cp -p "$HOME/$1" "$d/$2"`;
/** What the installed deep-hook says of itself; one older than `--contract` says nothing for it. */
const REPORT = String.raw`h="$HOME/.deepbuild/bin/deep-hook"
printf 'version\t%s\ncontract\t%s\n' "$("$h" --version 2>/dev/null </dev/null)" "$("$h" --contract 2>/dev/null </dev/null)"`;
/**
 * The host's spool, taken: the live file moved aside under the name the hub gives, so a hook that spools meanwhile
 * begins a new one (deep-hook writes its line again when its file moved), then each file moved aside, in name order.
 */
const TAKE = String.raw`d="$HOME/.deepbuild/spool"; [ -d "$d" ] || exit 0
if [ -f "$d/spool.jsonl" ]; then mv "$d/spool.jsonl" "$d/taken-$1.jsonl" && sleep 0.1; fi
for f in "$d"/taken-*.jsonl; do [ -f "$f" ] && printf 'file\t%s\t%s\n' "$(basename "$f")" "$(base64 -w0 < "$f")"; done; true`;
const DROP = String.raw`d="$HOME/.deepbuild/spool"; for f; do rm -f "$d/$f"; done`;
const STARTED = String.raw`LC_ALL=C TZ=UTC ps -o lstart= -p "$1"`;
const ARGS = String.raw`ps -o args= -p "$1"`;
const TOP = String.raw`PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin; export PATH; unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_CONFIG GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT GIT_CEILING_DIRECTORIES GIT_DISCOVERY_ACROSS_FILESYSTEM
cd -- "$1" && git -c core.hooksPath=/dev/null rev-parse --show-toplevel`;
/** A folder's HEAD on the host, and the branch it is on when it is on one. */
const HEAD = String.raw`git -C "$1" rev-parse -q --verify HEAD 2>/dev/null; git -C "$1" symbolic-ref -q --short HEAD 2>/dev/null; true`;
const MADE_IN = String.raw`git -C "$1" rev-list --reverse --max-count=100 "$2..$3" 2>/dev/null; git -C "$1" log -g --no-show-signature --max-count=1000 --format='%H %gs' HEAD 2>/dev/null; true`;
/** The repo's spec as a commit holds it there: its blob's id and its bytes, or `none`. Nothing of the repo's that runs a program is run. */
const SPEC_AT = String.raw`o=$(GIT_NO_REPLACE_OBJECTS=1 git -C "$1" -c core.hooksPath=/dev/null rev-parse -q --verify "$2:.deepbuild/done.yaml" 2>/dev/null) || { echo none; exit 0; }
printf 'oid\t%s\ntext\t%s\n' "$o" "$(GIT_NO_REPLACE_OBJECTS=1 git -C "$1" -c core.hooksPath=/dev/null cat-file blob "$o" | base64 -w0)"`;
/**
 * Files a folder on the host holds, each by its place in the list asked for: one that is a file under the folder by
 * its real path, never a link out of it, with its first `$2` bytes. A file past that is cut there.
 */
const FILES = String.raw`r=$(realpath -e -- "$1" 2>/dev/null) || { echo read; exit 0; }; max=$2; shift 2; i=0
for p; do f=$(realpath -e -- "$r/$p" 2>/dev/null) && case "$f" in "$r"/*) [ -f "$f" ] && printf 'file\t%s\t%s\n' "$i" "$(head -c "$max" < "$f" | base64 -w0)" ;; esac; i=$((i + 1)); done; echo read`;
const CHANGES = String.raw`set -e
say() { printf 'unread\t%s\n' "$(printf "$@" | base64 -w0)"; }
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin; TMPDIR=/tmp; export PATH TMPDIR; unset XDG_CONFIG_HOME
[ -z "$LD_PRELOAD$LD_LIBRARY_PATH$LD_AUDIT" ] || { say 'the read runs with libraries set to load first'; echo read; exit 0; }
cd -- "$1"
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_COMMON_DIR GIT_NAMESPACE GIT_CONFIG GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT GIT_CONFIG_GLOBAL GIT_CONFIG_SYSTEM GIT_CONFIG_NOSYSTEM GIT_ATTR_SOURCE GIT_GRAFT_FILE GIT_SHALLOW_FILE GIT_REPLACE_REF_BASE GIT_CEILING_DIRECTORIES GIT_DISCOVERY_ACROSS_FILESYSTEM
export GIT_NO_REPLACE_OBJECTS=1
B=$2; S=$3; RE=$4; T=$(printf '\t')
g() { LC_ALL=C timeout -k 1 "$S" git -c core.quotePath=false -c core.commitGraph=false -c core.ignorecase=false "$@" 2>/dev/null; }
run() { f=$1; shift; g "$@" > "$f" || { say 'git %s exited %s' "$*" "$?"; return 1; }; }
out() { v=$(base64 -w0 < "$2"); printf '%s\t%s\n' "$1" "$v"; }
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
here=$(pwd -P); top=$(g rev-parse --show-toplevel) || top=; gd=$(g rev-parse --absolute-git-dir) || gd=
case "$here/" in "$top"/*) ;; *) say 'git there takes %s for the work tree, not the folder' "$top"; echo read; exit 0 ;; esac
p=$here; while [ "$p" != "$top" ] && [ "$p" != / ]; do [ -e "$p/.git" ] && { say 'git there takes %s for the work tree, though %s holds a .git of its own' "$top" "$p"; echo read; exit 0; }; p=$(dirname -- "$p"); done
[ -n "$top" ] && [ -e "$top/.git" ] || { say 'git there finds no work tree holding a .git for the folder (it takes "%s")' "$top"; echo read; exit 0; }
[ -n "$5" ] && [ "$top" = "$5" ] || { say 'git there takes %s for the repo top, not "%s", the one the session started in' "$top" "$5"; echo read; exit 0; }
export GIT_DIR="$gd" GIT_WORK_TREE="$top"; cd -- "$top" || exit 0
ok=n; { echo "$B"; g rev-parse "$B^{tree}"; g ls-tree -r -t -d "$B" | awk '$2 == "tree" { print $3 }'; } | sort -u > "$d/objs" && [ "$(wc -l < "$d/objs")" -ge 2 ] && mkdir -p "$d/o/pack" && g pack-objects --stdout -q < "$d/objs" > "$d/o/pack/p.pack" && g index-pack -o "$d/o/pack/p.idx" "$d/o/pack/p.pack" > /dev/null && g show-index < "$d/o/pack/p.idx" | cut -d' ' -f2 | sort > "$d/named" && cmp -s "$d/objs" "$d/named" && ok=y
if [ $ok = n ]; then say 'the commit %s or a tree it holds there is not the object its id names' "$B"
elif (export GIT_OBJECT_DIRECTORY="$d/o"; run "$d/tree" ls-tree -r "$B") && run "$d/listed" ls-files --cached --others --exclude-standard && run "$d/ign" ls-files --others --ignored --exclude-standard --directory && run "$d/diffed" diff --name-only --no-renames "$B"; then
  RE=$RE awk 'BEGIN { re = ENVIRON["RE"] } $0 ~ re' "$d/ign" > "$d/igown"; : > "$d/igall"
  while IFS= read -r p; do case "$p" in */) run "$d/one" ls-files --others --ignored --exclude-standard -- "$p"; cat "$d/one" >> "$d/igall" ;; *) printf '%s\n' "$p" >> "$d/igall" ;; esac; done < "$d/igown"
  grep -v '\(^\|/\)__pycache__/[^/]*\.pyc$' "$d/igall" >> "$d/listed" || :
  if grep -q "$T\"" "$d/tree" || grep -q '^"' "$d/listed"; then say "git names a path it can't list plainly"
  else
    cut -f2 "$d/tree" > "$d/paths"
    RE=$RE awk -F "$T" 'BEGIN { re = ENVIRON["RE"] } $2 ~ re' "$d/tree" > "$d/own"
    cut -f2 "$d/own" | LC_ALL=C xargs -r -d '\n' stat --printf '%F\t%a\t%n\n' -- > "$d/stat" 2> /dev/null || :
    : > "$d/hash"; : > "$d/oids"; : > "$d/links"; : > "$d/changed"
    H=$d/hash O=$d/oids L=$d/links C=$d/changed awk -F "$T" '
      BEGIN { h = ENVIRON["H"]; o = ENVIRON["O"]; l = ENVIRON["L"]; c = ENVIRON["C"] }
      FILENAME == ARGV[1] { k[$3] = $1; x[$3] = substr($2, length($2) - 2, 1) % 2; next }
      { split($1, m, " "); p = $2
        if ((m[1] == "100644" || m[1] == "100755") && k[p] ~ /^regular (empty )?file$/ && x[p] == (m[1] == "100755")) { print p > h; print m[3] > o }
        else if (m[1] == "120000" && k[p] == "symbolic link") print m[3] "\t" p > l
        else print p > c }' "$d/stat" "$d/own"
    while IFS="$T" read -r o p; do [ "$({ readlink -- "$p"; printf .; } | head -c -2 | g hash-object --stdin)" = "$o" ] || printf '%s\n' "$p" >> "$d/changed"; done < "$d/links"
    if run "$d/hashes" hash-object --no-filters --stdin-paths < "$d/hash"; then
      paste "$d/oids" "$d/hashes" "$d/hash" | awk -F "$T" '$1 != $2 { print $3 }' >> "$d/changed"
      cat "$d/diffed" >> "$d/changed"
      awk 'FILENAME == ARGV[1] { t[$0]; next } !($0 in t)' "$d/paths" "$d/listed" > "$d/added"
      while IFS= read -r p; do case "$p" in */) ;; *) [ -d "$p" ] || continue ;; esac; say 'git lists %s as a folder it did not look in' "$p"; break; done < "$d/added"
      cat "$d/paths" "$d/listed" > "$d/all"
      printf '%s' "$top" > "$d/top"; out top "$d/top"; out diff "$d/changed"; out others "$d/added"; out tracked "$d/all"
      RE=$RE awk 'BEGIN { re = ENVIRON["RE"] } $0 ~ re' "$d/added" > "$d/addown"
      run "$d/addhash" hash-object --no-filters --stdin-paths < "$d/addown"
      paste "$d/addhash" "$d/addown" > "$d/left"; out left "$d/left"
      cut -f2 "$d/own" | LC_ALL=C xargs -r -d '\n' stat --printf '%z %i\t%n\n' -- > "$d/stamp" 2> /dev/null || :; out stamp "$d/stamp"
      o=$(awk -F "$T" '$2 == "package.json" { split($1, m, " "); print m[3] }' "$d/tree")
      if [ -n "$o" ]; then g cat-file blob "$o" > "$d/was" && [ "$(g hash-object --no-filters --stdin < "$d/was")" = "$o" ] && out was "$d/was" || say 'the commit %s holds no package.json there that is the object its id names' "$B"; fi
      [ -f package.json ] && head -c 1048576 package.json > "$d/now" && out now "$d/now"
    else say 'the files there could not all be hashed within %s s' "$S"; fi
  fi
fi
echo read`;
/** A prompt's own entry in a session's transcript there, among its last 4 MiB, as turn-loops' turnFrom finds one here. */
const PROMPT = String.raw`[ -f "$1" ] && tail -c 4194304 -- "$1" | grep -F -- "$2" | grep -F -m 1 '"promptId"'; true`;
/** Claude Code's own record there of the folders you trusted. */
const CLAUDE_JSON = String.raw`[ -f "$HOME/.claude.json" ] && base64 -w0 < "$HOME/.claude.json"; true`;

interface Ran { code: number | null; stdout: string; stderr: string }
interface HostSessionsOptions {
  root: string;
  /** The contract this hub speaks, major.minor. */
  contract: string;
  /** Where the deep-hook a Linux host of that architecture runs is, on this machine; throws when none is built. */
  hook(arch: string): string;
  /** The host link (hosts.ts): a name your SSH config gives, your yes to changes as you, and its calls over SSH. */
  hosts: {
    named(host: unknown): string;
    granted(host: string): Promise<void>;
    read(host: string, args: string[], script: string): Promise<Ran>;
    exec(host: string, args: string[], script: string): Promise<Ran>;
    put(host: string, path: string, bytes: Uint8Array, mode: string): Promise<Ran>;
  };
  /** Appends a core event. */
  append(kind: string, data: Obj): Promise<void>;
  /** Reads the record. */
  raw(query: string, params: readonly string[]): Promise<unknown[]>;
  /** Replays every spool file in a folder here as hooks from `host`, each once and in order, removing each once its events are synced. */
  replay(host: string, dir: string): Promise<void>;
  /** A session the record holds on `host`: the core's events about it carry that host. */
  on(session: string, host: string): void;
  /** Marks a session unknown: its hooks can't reach the hub, so nothing says what it does now. */
  unknown(session: string, agent: string): Promise<void>;
}

export class HostSessions {
  private readonly starts = new Map<string, Promise<string | undefined>>();
  /** Each host's passes over its spool, one after another. */
  private readonly taking = new Map<string, Promise<void>>();
  constructor(private readonly o: HostSessionsOptions) {}

  private keep(host: string, added: AddedHost): void {
    writeAtomic(join(this.o.root, 'host-sessions.json'), Buffer.from(JSON.stringify({ hosts: { ...addedHosts(this.o.root), [host]: added } })));
  }
  /** The home of a host that was added, where its agents keep their sessions. */
  home(host: string): string | undefined { return addedHosts(this.o.root)[host]?.home; }

  /**
   * host.add, `deep host add <host>`: deep-hook for the host's machine, the hub's guard entries, the setting that gives
   * a forwarded socket the network route's time, and Claude Code's hook entries beside yours, each written as you only
   * where it differs and recorded as a host change with its undo. It answers where the link forwards.
   */
  async add(name: unknown): Promise<Obj> {
    const host = this.o.hosts.named(name);
    await this.o.hosts.granted(host);
    const blocked = (why: string, retry: boolean) => new Refused(refusal('unavailable', '/params/host', `BLOCKED: ${why}`, host, retry));
    const looked = await this.o.hosts.read(host, [], LOOK);
    const lines = looked.stdout.split('\n').map((l) => l.split('\t'));
    const home = lines.find((l) => l[0] === 'home')?.[1];
    if (looked.code !== 0 || !home?.startsWith('/')) throw blocked(`${host} couldn't be read over SSH: ${looked.stderr.trim().slice(-400)}`, true);
    const machine = lines.find((l) => l[0] === 'machine')?.[1] ?? '';
    const arch = ARCH[machine];
    if (!arch) throw blocked(`${host} is ${machine || 'a machine uname names nothing for'}, and deep-hook is built for Linux on arm64 and x86_64 hosts`, false);
    let binary: Buffer;
    try { binary = readFileSync(this.o.hook(arch)); } catch (error) { throw blocked(error instanceof Error ? error.message : String(error), false); }
    const has = new Map(lines.filter((l) => l[0] === 'has').map((l) => [l[1]!, l[2]!]));
    const texts = new Map(lines.filter((l) => l[0] === 'text').map((l) => [l[1]!, { mode: l[2]!, text: Buffer.from(l[3] ?? '', 'base64').toString('utf8') }]));
    const json = (path: string): Obj => {
      const found = texts.get(path);
      if (!found) return {};
      try {
        const value: unknown = JSON.parse(found.text);
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Obj;
      } catch { /* refused below */ }
      throw blocked(`~/${path} on ${host} isn't a JSON object, so it was left as it is and nothing was installed; fix it, then run deep host add ${host} again`, false);
    };
    const hook = `${home}/.deepbuild/bin/deep-hook`;
    const config = json('.deepbuild/config.json');
    const record = join(this.o.root, 'hosts', hostKey(host));
    mkdirSync(record, { recursive: true, mode: 0o700 });
    const groups = ourGroups(hook, claudeCommand(hook, 'waiter'), Math.max(600, Math.ceil((longestDeadline(this.o.root) ?? 0) / 1000)));
    const settings = withHooks(record, json('.claude/settings.json'), groups);
    let rules: Buffer | undefined;
    try { rules = readFileSync(join(this.o.root, 'rules.json')); } catch { /* none before setup: deep-hook there reads none */ }
    const pretty = (value: Obj) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
    const files: { path: string; bytes: Buffer; mode: string; does: string }[] = [
      { path: '.deepbuild/bin/deep-hook', bytes: binary, mode: '755', does: `Install deep-hook on ${host}, the program its agents' hooks run` },
      ...(rules ? [{ path: '.deepbuild/rules.json', bytes: rules, mode: '600', does: `Copy DeepBuild's guard entries to ${host}, which deep-hook there applies while the link is down` }] : []),
      { path: '.deepbuild/config.json', bytes: pretty({ ...config, hub: { ...(typeof config.hub === 'object' && config.hub !== null ? config.hub : {}), forwarded: true } }), mode: texts.get('.deepbuild/config.json')?.mode ?? '600', does: `Tell deep-hook on ${host} its hub is reached over a forwarded socket, so its hooks wait the network route's time` },
      { path: '.claude/settings.json', bytes: pretty(settings), mode: texts.get('.claude/settings.json')?.mode ?? '600', does: `Add DeepBuild's hook entries to Claude Code's settings on ${host}, beside yours` },
    ];
    let changed = 0;
    for (const file of files) {
      const was = texts.get(file.path);
      // What the host holds there now, by its hash: a file of its own is kept before it is written over.
      const before = was ? sha(was.text) : has.get(file.path);
      if (before === sha(file.bytes)) continue;
      const target = `${home}/${file.path}`;
      let undo = `rm -f ${q(target)}`;
      if (before) {
        const kept = await this.o.hosts.exec(host, [file.path, before], KEEP);
        if (kept.code !== 0) throw blocked(`~/${file.path} on ${host} couldn't be kept as it was before its change: ${kept.stderr.trim().slice(-300)}`, true);
        undo = `mv -f ${q(`${home}/.deepbuild/originals/${before}`)} ${q(target)}`;
      }
      const put = await this.o.hosts.put(host, file.path, file.bytes, file.mode);
      if (put.code !== 0) throw blocked(`~/${file.path} couldn't be written on ${host}: ${put.stderr.trim().slice(-300)}`, true);
      await this.o.append('host.changed', { host, change: file.does, changes: [target], undo, grant: 'you', fingerprint: [{ target, sha256: sha(file.bytes) }], ask: null, run: null });
      changed++;
    }
    const added: AddedHost = { home, hook, ...(await this.report(host)) };
    this.keep(host, added);
    return { host, home, socket: hostSocket(home), hook, version: added.version, contract: added.contract, changed };
  }
  /** What the host's deep-hook says of itself now, beside what this hub is. */
  private async report(host: string): Promise<Pick<AddedHost, 'version' | 'contract' | 'hubVersion' | 'hubContract'>> {
    const said = (await this.o.hosts.exec(host, [], REPORT)).stdout.split('\n').map((l) => l.split('\t'));
    const one = (key: string) => said.find((l) => l[0] === key)?.[1] || null;
    return { version: one('version'), contract: one('contract'), hubVersion: HUB_VERSION, hubContract: this.o.contract };
  }

  /**
   * A host's link came up or went down, recorded as host.link, or its deep-hook spooled while it was up. Down: each of
   * its sessions at work or waiting reads unknown, never finished or gone, until its next hook says otherwise. Up: what
   * the host's deep-hook and this hub each speak, read again, since either may have been updated while the other ran;
   * then the host's spool, pass after pass until one finds none (three at most, since a busy session spools while one runs). The event loop reads
   * no hook from the host until this settles. A spool while it is up is taken the same way, one host's passes in turn.
   */
  async link(host: string, state: 'up' | 'down' | 'spool', why: string): Promise<void> {
    if (state !== 'spool') {
      const added = addedHosts(this.o.root)[host];
      const said = state === 'up' && added ? await this.report(host) : undefined;
      await this.o.append('host.link', { host, up: state === 'up', why: state === 'up' ? null : why, hook_version: said?.version ?? null, hook_contract: said?.contract ?? null, hub_version: said?.hubVersion ?? null, hub_contract: said?.hubContract ?? null });
      const sessions = (await this.o.raw('SELECT id, agent, status FROM sessions WHERE host = ?', [host])) as { id: string; agent: string | null; status: string }[];
      for (const s of sessions) this.o.on(s.id, host);
      if (state === 'down') {
        for (const s of sessions) if (['running', 'working', 'waiting'].includes(s.status)) await this.o.unknown(s.id, s.agent ?? 'claude-code');
        return;
      }
      if (added && said) this.keep(host, { ...added, ...said });
    }
    const passes = (this.taking.get(host) ?? Promise.resolve()).then(async () => { for (let pass = 0; pass < 3 && await this.take(host); pass++); });
    this.taking.set(host, passes.catch(() => undefined));
    return passes;
  }
  /** One pass over the host's spool: how many files it brought here and replayed. */
  private async take(host: string): Promise<number> {
    const taken = await this.o.hosts.exec(host, [ulid(Date.now())], TAKE);
    const files = taken.code === 0 ? taken.stdout.split('\n').map((l) => l.split('\t')).filter((l) => l[0] === 'file' && /^taken-[0-9A-Z]{26}\.jsonl$/.test(l[1] ?? '')) : [];
    if (!files.length) return 0;
    const dir = join(this.o.root, 'spool', 'hosts', hostKey(host));
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const [, name, text] of files) {
      writeAtomic(join(dir, name!), Buffer.from(text ?? '', 'base64'));
      syncPath(join(dir, name!));
    }
    syncPath(dir);
    // Synced here before it goes there: a hub that stops between the two takes the same file again, and records each event once.
    await this.o.hosts.exec(host, files.map((f) => f[1]!), DROP);
    await this.o.replay(host, dir);
    return files.length;
  }

  /** The HEAD of a session's folder on its host, as session-facts' headOf reads one here; undefined where it has none or can't be read. */
  async headOf(host: string, cwd: string): Promise<{ sha: string; branch: string | null } | undefined> {
    const [sha, branch] = (await this.o.hosts.exec(host, [cwd], HEAD)).stdout.split('\n');
    return sha && /^[0-9a-f]{40}$/.test(sha) ? { sha, branch: branch || null } : undefined;
  }
  async madeIn(host: string, cwd: string, from: string, to: string): Promise<string[]> {
    const { stdout } = await this.o.hosts.exec(host, [cwd, from, to], MADE_IN);
    const between = stdout.split('\n').filter((l) => /^[0-9a-f]{40}$/.test(l));
    return madeBy(stdout, between.length ? between : [to]);
  }
  async topOf(host: string, cwd: string): Promise<string | undefined> {
    const r = await this.o.hosts.read(host, [cwd], TOP).catch(() => undefined);
    const top = r?.code === 0 ? r.stdout.trim() : '';
    return top.startsWith('/') ? top : undefined;
  }
  /**
   * The repo's spec as `base` holds it in a session's folder on its host, in approvedSpec's shape: read from the
   * commit, never the folder the agent works in. A base that can't be read there throws: its revision is unknown.
   */
  async spec(host: string, cwd: string, base: string): Promise<{ text: string | undefined; oid: string | undefined; spec: unknown; parsed: boolean }> {
    if (!/^[0-9a-f]{40}$/.test(base) || /^0+$/.test(base)) return { text: undefined, oid: undefined, spec: undefined, parsed: true };
    const r = await this.o.hosts.read(host, [cwd, base], SPEC_AT);
    const lines = r.stdout.split('\n').map((l) => l.split('\t'));
    const oid = lines.find((l) => l[0] === 'oid')?.[1];
    if (r.code !== 0 || (!oid && r.stdout.trim() !== 'none')) throw Error(`.deepbuild/done.yaml couldn't be read on ${host} at the claim's base commit ${base.slice(0, 12)}, so the revision you approved is unknown`);
    if (!oid) return { text: undefined, oid: undefined, spec: undefined, parsed: true };
    const text = Buffer.from(lines.find((l) => l[0] === 'text')?.[1] ?? '', 'base64').toString('utf8');
    try { return { text, oid, spec: parseYaml(text), parsed: true }; } catch { return { text, oid, spec: undefined, parsed: false }; }
  }
  /** The files among `paths` a session's folder on its host holds, each with its bytes up to `max`; a host that can't be read throws, since a file not read is not a file missing. */
  private async files(host: string, cwd: string, paths: string[], max: number): Promise<Map<string, Buffer>> {
    const asked = paths.map((p) => normalize(p)).filter((p) => p && p !== '.' && !isAbsolute(p) && !p.startsWith('..'));
    const r = asked.length ? await this.o.hosts.read(host, [cwd, String(max), ...asked], FILES) : { code: 0, stdout: 'read\n', stderr: '' };
    if (r.code !== 0 || !r.stdout.endsWith('read\n')) throw Error(`the session's folder on ${host} couldn't be read over SSH: ${r.stderr.trim().slice(-300)}`);
    return new Map(r.stdout.split('\n').map((l) => l.split('\t')).filter((l) => l[0] === 'file' && asked[Number(l[1])] !== undefined).map((l) => [asked[Number(l[1])]!, Buffer.from(l[2] ?? '', 'base64')]));
  }
  async changes(host: string, cwd: string, base: string, ms: number, top: string | undefined): Promise<Changes> {
    const unread = (why: string): Changes => ({ changed: [], configs: new Map(), scripts: false, unread: `on ${host}, ${why}` });
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<Changes>((done) => { timer = setTimeout(() => done(unread(`the read of what the claim changed ran past its ${Math.ceil(ms)} ms deadline`)), ms); });
    const own = new RegExp(OWN_BY_NAME);
    const once = async (re: string): Promise<{ changes: Changes; named: string[] }> => {
      const r = await this.o.hosts.read(host, [cwd, base, String(Math.max(1, Math.floor(ms / 1000))), re, top ?? ''], CHANGES);
      if (r.code !== 0 || !r.stdout.endsWith('read\n')) return { named: [], changes: unread(`the read of what the claim changed didn't end (ssh exit ${String(r.code)}: ${r.stderr.trim().slice(-200)})`) };
      const lines = r.stdout.split('\n').map((l) => l.split('\t'));
      const text = (name: string): string[] => lines.filter((l) => l[0] === name).map((l) => Buffer.from(l[1] ?? '', 'base64').toString('utf8'));
      const list = (name: string): string[] => text(name).flatMap((t) => t.split('\n').filter(Boolean));
      const failed = text('unread');
      if (failed.length) return { named: [], changes: unread(failed.join('; ')) };
      const [diff, others, tracked] = [list('diff'), list('others'), list('tracked')];
      const split = (l: string): [string, string] => [l.slice(l.indexOf('\t') + 1), l.slice(0, l.indexOf('\t'))];
      const [untracked, stamps] = [new Map(list('left').map(split)), new Map(list('stamp').map(split))];
      const configs = new Map([...await this.files(host, text('top')[0] || cwd, [...new Set([...tracked, ...others].filter(runnerConfig))], 1 << 20)].map(([path, bytes]) => [path, bytes.toString('utf8')]));
      const named = tracked.filter((path) => !own.test(path) && namedByConfig(configs, path)).sort();
      return { named, changes: { changed: [...new Set([...diff, ...others])].sort(), configs, scripts: diff.includes('package.json') && scriptsOf(text('was')[0]) !== scriptsOf(text('now')[0]), untracked, stamps } };
    };
    const read = (async (): Promise<Changes> => {
      const first = await once(OWN_BY_NAME);
      if (first.changes.unread || !first.named.length) return first.changes;
      const second = await once(`${OWN_BY_NAME}|^(${first.named.map((path) => path.replace(/[.[\]()*+?{}|^$\\]/g, '\\$&')).join('|')})$`);
      if (second.changes.unread) return second.changes;
      return second.named.every((path) => first.named.includes(path)) ? second.changes : unread('the runner configs there named other files while the read went');
    })().catch((error: unknown) => unread(error instanceof Error ? error.message : String(error)));
    return Promise.race([read, late]).finally(() => clearTimeout(timer));
  }
  /** A file a session's folder on its host holds, whole: a drafted check's bytes, as ask-tasks' bytesOf reads one here. */
  async bytesOf(host: string, cwd: string, path: string): Promise<Uint8Array | undefined> {
    return (await this.files(host, cwd, [path], 16 << 20)).get(normalize(path));
  }
  /**
   * What the validity gate reads of a claim's checkout, brought here from the session's folder on its host: `read` is
   * given a folder of this hub's holding each of `paths` the folder there holds, its first megabyte, gone once it read.
   */
  async viewed<T>(host: string, cwd: string, paths: string[], read: (checkout: string) => T): Promise<T> {
    const held = await this.files(host, cwd, paths, 1 << 20);
    const record = join(this.o.root, 'hosts', hostKey(host));
    mkdirSync(record, { recursive: true, mode: 0o700 });
    const dir = mkdtempSync(join(record, 'view-'));
    try {
      for (const [path, bytes] of held) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), bytes);
      }
      return read(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  /**
   * What a drafted check's run on a host does first, in the session's folder there, where no checkout is laid: proves
   * that the check, and each output it references, is the bytes approved, and runs nothing when one isn't.
   */
  proven(host: string, files: { path: string; sha256: string }[]): string {
    return files.map(({ path, sha256 }) => `[ "$(sha256sum < ${q(path)} | cut -d' ' -f1)" = ${sha256} ] || { echo ${q(`${path} on ${host} isn't the bytes approved for this check (sha256 ${sha256.slice(0, 12)}), so nothing ran`)} >&2; exit 126; }\n`).join('');
  }
  /** A host whose changes were undone (`deep host remove`): its sessions record here no more, and its link isn't opened again. */
  forget(host: string): void {
    const { [host]: gone, ...hosts } = addedHosts(this.o.root);
    if (gone) writeAtomic(join(this.o.root, 'host-sessions.json'), Buffer.from(JSON.stringify({ hosts })));
  }
  /** Whether Claude Code on the host trusts a folder there, by its own record: the trust its spec's commands run on. */
  async trusted(host: string, cwd: string): Promise<boolean> {
    try {
      const user = JSON.parse(Buffer.from((await this.o.hosts.read(host, [], CLAUDE_JSON)).stdout.trim(), 'base64').toString('utf8')) as { projects?: Record<string, { hasTrustDialogAccepted?: unknown } | undefined> };
      return user.projects?.[cwd]?.hasTrustDialogAccepted === true;
    } catch { return false; }
  }
  /** A prompt's entry in a session's transcript on its host, which its origin joins to; undefined when it holds none or can't be read. */
  async promptEntry(host: string, transcript: string, prompt: string): Promise<Obj | undefined> {
    const r = await this.o.hosts.exec(host, [transcript, prompt], PROMPT);
    try {
      const entry: unknown = JSON.parse(r.stdout);
      return typeof entry === 'object' && entry !== null && !Array.isArray(entry) && (entry as Obj).isSidechain !== true ? entry as Obj : undefined;
    } catch { return undefined; }
  }
  /** A process's command line on a host; empty when it can't be read. */
  argsOf(host: string, pid: number): Promise<string> {
    return this.o.hosts.exec(host, [String(pid)], ARGS).then((r) => (r.code === 0 ? r.stdout.trim() : ''));
  }
  /** A process's start time on a host, read over SSH and kept by its ID; undefined when it can't be read. */
  startOf(host: string, pid: number, fresh = false): Promise<string | undefined> {
    const key = `${host}:${pid}`;
    const known = this.starts.get(key);
    if (known && !fresh) return known;
    const read = this.o.hosts.exec(host, [String(pid)], STARTED).then((r) => (r.code === 0 && r.stdout.trim() ? r.stdout.trim() : undefined));
    this.starts.set(key, read);
    // A read that failed proves nothing about the process: the next hook reads again.
    void read.then((start) => { if (start === undefined && this.starts.get(key) === read) this.starts.delete(key); });
    return read;
  }
}
