// The work a setting or machine check does on a host (#1943), in a process of its own so the runner's deadline can end
// it, and its ssh with it. It reads {kind, spec, config, restart} as JSON on stdin and writes one line of JSON:
// {outcome, testsRun, failures, read}. The host is reached only through the host link: one `ssh -F <config>` call to a
// host that config names, read at each run. A failure at the check's assertion is the host not holding what the
// definition requires; anything that stops the work itself (a host the config doesn't name, a link that fails, a file
// or unit that isn't there) leaves this process with its error on stderr, which the runner keeps as the crash's output.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';

const { kind, spec, config, restart } = JSON.parse(readFileSync(0, 'utf8'));
/** How long a restarted service must stay up, in seconds. */
const SETTLE = 2;
const ANSWER_S = 300;
const BENCH_RUNS = 3;
const BENCH_TOKENS = 64;
const failures = [];
const readout = [];
const at = (test, file, line, message) => failures.push({ test, file, line, stack: null, assertion: true, message });
const done = (testsRun, outcome) => {
  process.stdout.write(`${JSON.stringify({ outcome: outcome ?? (failures.length ? 'failed' : 'passed'), testsRun, failures, read: [], readout })}\n`);
  process.exit(0);
};
const crash = (message) => {
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
};
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/** The hosts an SSH config names: each name a Host line gives that is no pattern, through its Include lines. */
function named(file, seen = new Set()) {
  if (seen.has(file)) return [];
  seen.add(file);
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  const names = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\w+)\s*(?:=\s*|\s)(.*)$/.exec(line);
    if (!m) continue;
    const values = (m[2].match(/"[^"]*"|\S+/g) ?? []).map((v) => v.replace(/^"(.*)"$/, '$1')).filter(Boolean);
    const key = m[1].toLowerCase();
    if (key === 'host') names.push(...values.filter((v) => !/[*?!]/.test(v)));
    if (key === 'include') for (const v of values) names.push(...named(v.startsWith('~/') ? join(homedir(), v.slice(2)) : isAbsolute(v) ? v : join(dirname(file), v), seen));
  }
  return names;
}

/** One call over the host link: `script` run by `sh -s` on the host with `args`. A host the config doesn't name is never contacted. */
function onHost(script, args) {
  if (!named(config).includes(spec.host)) crash(`${spec.host} isn't a host your SSH config (${config}) names, so the ${kind} check won't contact it`);
  const r = spawnSync('ssh', ['-F', config, '-o', 'BatchMode=yes', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'ConnectTimeout=30', '--', spec.host, ['sh', '-s', '--', ...args].map(q).join(' ')], { input: `{\n${script}\n}\n`, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.error) crash(`ssh to ${spec.host} didn't run: ${r.error.message}`);
  if (r.status === 255) crash(`the link to ${spec.host} failed: ${r.stderr.trim().slice(-400)}`);
  return r;
}

// ---- Setting: the file read from the host now; each required setting holds its value, and a failure names the one that doesn't.

function setting() {
  const required = Object.entries(spec.settings ?? {});
  if (!required.length) done(0, 'ran_nothing');
  const r = onHost('cat -- "$1"', [spec.file]);
  if (r.status !== 0) crash(`couldn't read ${spec.file} on ${spec.host}: ${r.stderr.trim().slice(-400)}`);
  const found = new Map();
  r.stdout.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    const eq = line.indexOf('=');
    if (!line || line.startsWith('#') || eq < 0) return;
    found.set(line.slice(0, eq).trim(), { value: line.slice(eq + 1).trim(), line: i + 1 });
  });
  const where = `${spec.host}:${spec.file}`;
  for (const [name, want] of required) {
    const got = found.get(name);
    if (!got) at(`setting: ${name}`, where, 1, `${name} isn't set in ${spec.file} on ${spec.host}; the definition requires ${name} = ${want}`);
    else if (got.value !== String(want)) at(`setting: ${name}`, where, got.line, `${name} is ${got.value} in ${spec.file} on ${spec.host}, not the ${want} the definition requires`);
  }
  done(required.length);
}

// ---- Machine: the service enabled, restarted and still up SETTLE s later; what listens; the disk's free space. One call.

const LISTENING = String.raw`if [ "$(uname -s)" = Darwin ]; then netstat -an -p tcp | awk '$6 == "LISTEN" { a = $4; i = length(a); while (i > 0 && substr(a, i, 1) != ".") i--; h = substr(a, 1, i - 1); if (h == "*") h = $1 == "tcp4" ? "0.0.0.0" : $1 == "tcp6" ? "[::]" : "*"; else if (index(h, ":")) h = "[" h "]"; printf "listening\t%s:%s\n", h, substr(a, i + 1) }'
elif command -v ss >/dev/null; then ss -Hltn | awk '{ printf "listening\t%s\n", $4 }'
else awk 'NR > 1 && $4 == "0A" { split($2, a, ":"); print a[2] }' /proc/net/tcp /proc/net/tcp6 | while read -r p; do printf 'listening\t:%d\n' "0x$p"; done; fi`;
const MACHINE = String.raw`u=$1; restart=$2; settle=$3; disk=$4; ep=$5; wait=$6; runs=$7; tokens=$8
if [ "$(uname -s)" = Darwin ]; then
  dom="user/$(id -u)"
  state() { s=$(launchctl print "$dom/$u" 2>/dev/null) || { printf '%s\tLoadState=not-found\n' "$1"; return; }; printf '%s\tLoadState=loaded\n' "$1"; printf '%s\n' "$s" | awk -v w="$1" -F' = ' '$1 == "\tstate" { printf "%s\tActiveState=%s\n%s\tSubState=%s\n", w, ($2 == "running" ? "active" : "inactive"), w, $2 } $1 == "\tpid" { printf "%s\tInvocationID=%s\n", w, $2 } $1 == "\truns" { printf "%s\tNRestarts=%s\n", w, $2 }'; }
  is_enabled() { if [ ! -f "$HOME/Library/LaunchAgents/$u.plist" ]; then echo not-found; elif launchctl print-disabled "$dom" 2>/dev/null | grep -qF "\"$u\" => disabled"; then echo disabled; else echo enabled; fi; }
  restart_unit() { launchctl kickstart -k "$dom/$u"; }
else
  state() { systemctl --user show -p LoadState -p ActiveState -p SubState -p Result -p InvocationID -p NRestarts -- "$u" | while IFS= read -r l; do printf '%s\t%s\n' "$1" "$l"; done; }
  is_enabled() { systemctl --user is-enabled -- "$u" 2>&1 | head -n 1; }
  restart_unit() { systemctl --user restart -- "$u"; }
fi
if [ -n "$u" ]; then
  state before
  printf 'enabled\t%s\n' "$(is_enabled)"
  if [ "$restart" = 1 ]; then
    out=$(restart_unit 2>&1); rc=$?
    printf 'restart\t%s\t%s\n' "$rc" "$(printf %s "$out" | tr '\n' ' ')"
    state mid
    sleep "$settle"
  fi
  state after
fi
if [ -n "$ep" ]; then
  i=0; while :; do m=$(curl -fsS --max-time 10 "$ep/models" 2>&1) && break; i=$((i + 1)); [ "$i" -ge "$wait" ] && break; sleep 1; done
  printf 'models\t%s\t%s\n' "$i" "$(printf %s "$m" | base64 | tr -d '\n')"
  id=$(printf %s "$m" | tr ',' '\n' | sed -n 's/.*"id" *: *"\([^"]*\)".*/\1/p' | head -n 1)
  if [ -n "$id" ] && [ "$runs" -gt 0 ]; then
    t=$(mktemp); k=0
    while [ "$k" -lt "$runs" ]; do
      w=$(curl -sS --max-time 300 -o "$t" -w '%{http_code} %{time_total}' -H 'Content-Type: application/json' -d "{\"model\": \"$id\", \"prompt\": \"Count from one to one hundred in words:\", \"max_tokens\": $tokens, \"temperature\": 0}" "$ep/completions" 2>&1)
      printf 'bench\t%s\t%s\n' "$w" "$(base64 < "$t" | tr -d '\n')"; k=$((k + 1))
    done
    rm -f "$t"
  fi
fi
if [ -n "$disk" ]; then df -Pk -- "$disk" | awk 'NR == 2 { printf "disk\t%s\n", $4 }'; fi
${LISTENING}`;

function machine() {
  const parts = [spec.service, spec.listening, spec.disk, spec.endpoint].filter((p) => p !== undefined && p !== null);
  if (!parts.length) done(0, 'ran_nothing');
  const u = spec.service ?? '';
  const ep = spec.endpoint ? String(spec.endpoint).replace(/\/+$/, '') : '';
  const r = onHost(MACHINE, [u, restart ? '1' : '0', String(SETTLE), spec.disk?.path ?? '', ep, String(ANSWER_S), String(spec.benchmark ? BENCH_RUNS : 0), String(BENCH_TOKENS)]);
  const lines = r.stdout.split('\n').map((l) => l.split('\t'));
  const state = (when) => Object.fromEntries(lines.filter((l) => l[0] === when).map((l) => [l[1].slice(0, l[1].indexOf('=')), l[1].slice(l[1].indexOf('=') + 1)]));
  const where = (what) => `${spec.host}:${what}`;
  let tests = 0;
  if (u) {
    tests += 2;
    const before = state('before');
    if (!before.LoadState) crash(`couldn't read ${u}'s state on ${spec.host}: ${r.stderr.trim().slice(-400)}`);
    if (before.LoadState === 'not-found') crash(`no unit ${u} on ${spec.host}: its user manager has no unit file for it, or launchd holds no job by that label`);
    const enabled = lines.find((l) => l[0] === 'enabled')?.[1] ?? '';
    if (enabled !== 'enabled') at(`machine: ${u} enabled`, where(u), 1, `${u} on ${spec.host} isn't enabled (is-enabled says ${enabled || 'nothing'}), so it won't start at boot`);
    else readout.push(`${u} on ${spec.host} is enabled, so it starts with your user's services`);
    const after = state('after');
    const shown = `${after.ActiveState} (${after.SubState}${after.Result && after.Result !== 'success' ? `, ${after.Result}` : ''})`;
    if (restart) {
      const [, rc = '', out = ''] = lines.find((l) => l[0] === 'restart') ?? [];
      const mid = state('mid');
      if (rc !== '0') at(`machine: ${u} restart`, where(u), 1, `${u} on ${spec.host} didn't survive a restart: its restart exited ${rc || 'without a code'}${out.trim() ? `: ${out.trim()}` : ''}`);
      else if (after.ActiveState !== 'active') at(`machine: ${u} restart`, where(u), 1, `${u} on ${spec.host} didn't survive a restart: ${SETTLE} s after it, it is ${shown}`);
      else if (after.InvocationID !== mid.InvocationID || after.NRestarts !== mid.NRestarts) at(`machine: ${u} restart`, where(u), 1, `${u} on ${spec.host} didn't stay up after a restart: it started again within ${SETTLE} s`);
      else readout.push(`restart test: ${u} on ${spec.host} was restarted (${before.InvocationID || '-'} before, ${after.InvocationID || '-'} after) and was still active ${SETTLE} s later`);
    } else if (after.ActiveState !== 'active') at(`machine: ${u} active`, where(u), 1, `${u} on ${spec.host} isn't running: it is ${shown}`);
  }
  if (ep) {
    tests += 1;
    const [, waited = '', body = ''] = lines.find((l) => l[0] === 'models') ?? [];
    const models = (() => { try { return JSON.parse(Buffer.from(body, 'base64').toString('utf8')); } catch { return undefined; } })();
    const id = models?.data?.[0]?.id;
    if (typeof id !== 'string') at('machine: endpoint', where(ep), 1, `${ep} on ${spec.host} didn't answer GET /models with a model within ${ANSWER_S} s: ${Buffer.from(body, 'base64').toString('utf8').trim().slice(0, 300) || 'no answer'}`);
    else readout.push(`endpoint: ${ep} on ${spec.host} answered GET /models${Number(waited) ? ` ${waited} s after the restart` : ''}, serving ${id}`);
    if (spec.benchmark && typeof id === 'string') {
      tests += 1;
      const floor = Number(spec.benchmark.floor_tokens_per_s);
      const runs = lines.filter((l) => l[0] === 'bench').map(([, w = '', b = '']) => {
        const [code, secs] = w.split(' ');
        const answer = (() => { try { return JSON.parse(Buffer.from(b, 'base64').toString('utf8')); } catch { return undefined; } })();
        return { code, secs: Number(secs), tokens: Number(answer?.usage?.completion_tokens), raw: w };
      });
      const bad = runs.find((x) => x.code !== '200' || !Number.isFinite(x.secs) || !(x.tokens > 0));
      const tokens = runs.reduce((n, x) => n + x.tokens, 0);
      const secs = runs.reduce((n, x) => n + x.secs, 0);
      const rate = secs > 0 ? tokens / secs : 0;
      if (!Number.isFinite(floor) || floor <= 0) at('machine: benchmark', where(ep), 1, `the benchmark's floor_tokens_per_s must be a positive number, not ${String(spec.benchmark.floor_tokens_per_s)}`);
      else if (runs.length < BENCH_RUNS || bad) at('machine: benchmark', where(ep), 1, `the benchmark at ${ep} on ${spec.host} didn't finish ${BENCH_RUNS} completions: ${bad ? `one answered ${bad.raw}` : `${runs.length} answered`}`);
      else if (rate < floor) at('machine: benchmark', where(ep), 1, `the benchmark at ${ep} on ${spec.host} read ${rate.toFixed(2)} tokens/s, under its floor of ${floor}`);
      else readout.push(`benchmark: ${runs.length} completions of ${id} at ${ep} on ${spec.host}, ${tokens} tokens in ${secs.toFixed(3)} s: ${rate.toFixed(2)} tokens/s, floor ${floor}`);
    }
  }
  if (spec.disk) {
    tests += 1;
    const kb = lines.find((l) => l[0] === 'disk')?.[1];
    if (kb === undefined) crash(`couldn't read the free disk at ${spec.disk.path} on ${spec.host}: ${r.stderr.trim().slice(-400)}`);
    const free = Number(kb) * 1024;
    if (free < spec.disk.free_bytes) at('machine: disk margin', where(spec.disk.path), 1, `${spec.disk.path} on ${spec.host} has ${free} bytes free, under the ${spec.disk.free_bytes} its margin keeps`);
    else readout.push(`disk: ${spec.disk.path} on ${spec.host} has ${free} bytes free, at least the ${spec.disk.free_bytes} its margin keeps`);
  }
  const listening = [...new Set(lines.filter((l) => l[0] === 'listening').map((l) => l[1]))];
  readout.push(`listening on ${spec.host}: ${listening.join(', ') || 'nothing'}`);
  if (spec.listening) {
    tests += 1;
    const asked = new Set(spec.listening.map((l) => `${l.address}:${l.port}`));
    const seen = new Set();
    for (const [key, at_ = ''] of lines) {
      if (key !== 'listening' || seen.has(at_) || asked.has(at_)) continue;
      seen.add(at_);
      at('machine: listening', where(at_), 1, `${at_} listens on ${spec.host}, beyond what was asked`);
    }
  }
  done(tests);
}

if (kind === 'setting') setting();
else if (kind === 'machine') machine();
else if (kind === 'relay') await (await import('./relay.mjs')).relay({ spec, onHost, at, done, crash, failures, readout });
else crash(`no host check kind ${kind}`);
