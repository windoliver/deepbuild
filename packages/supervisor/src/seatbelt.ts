// The Seatbelt backend of the sandbox seam (macOS): a deny-default profile per launch, through sandbox-exec. Its
// rules come from the grant alone, so a caller can't weaken one; a planted backend adds one rule to the same
// profile (suite.ts).
import { existsSync } from 'node:fs';
import { globPattern, guardedWrites, real, segmentPrefixes } from './guarded-writes.js';
import type { Grant, Launch, SandboxBackend } from './types.js';

export { real };

const SANDBOX_EXEC = '/usr/bin/sandbox-exec';
/** Programs the system ships, readable and runnable by every sandboxed process. */
const SYSTEM_PROGRAMS = ['/bin', '/sbin', '/usr/bin', '/usr/sbin', '/usr/libexec', '/Library/Apple/usr'];
const QUIET = ['mach-lookup', 'mach-register', 'iokit-open', 'user-preference-read', 'user-preference-write', 'ipc-posix-shm*', 'device-camera', 'device-microphone', 'system-fsctl'];

/** The mach name a run's profile alone allows: how the supervisor finds the run's processes (helper scan). */
export const markerOf = (run: string): string => `dev.deepbuild.${run.replace(':', '.')}`;
/** The tag a run's denials carry in the system log: how the supervisor tells whose a denial is. */
const tagOf = (run: string): string => `dev.deepbuild.${run}`;

export const quote = (s: string): string => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
/** "127.0.0.1:4100" → "localhost:4100": Seatbelt filters connections and binds by port on this machine only. */
function egress(host: string): string {
  const m = /^(127\.0\.0\.1|localhost|\[::1\]):(\d{1,5})$/.exec(host);
  if (!m || Number(m[2]) > 65535) {
    throw Error(`the Seatbelt egress filter can name only a port on this machine, not ${host}; an outside host is called by the hub (Access: hosts)`);
  }
  return `localhost:${m[2]}`;
}

/** The trusted host's loaded Node libraries, not their containing folders or native add-ons. */
let nodeLibraries: string[] | undefined;
function nodeRuntime(read: readonly string[]): string[] {
  const node = real(process.execPath);
  if (!read.some((path) => { const at = real(path); return node === at || node.startsWith(at.endsWith('/') ? at : `${at}/`); })) return [];
  // Node installations may link libuv, OpenSSL and ICU outside their own prefix. Read exact loaded library
  // files only: granting a Homebrew prefix would expose unrelated programs and data. No process is started
  // to discover them, and none of the report's environment, command line or other fields leaves memory.
  nodeLibraries ??= [...new Set((process.report.getReport() as { sharedObjects: string[] }).sharedObjects
    .filter((path) => path.endsWith('.dylib') && existsSync(path)).map(real))];
  return nodeLibraries;
}

/** The profile that confines one process, and its children, to `grant`, with `cwd` readable. */
export function profile(run: string, cwd: string, grant: Grant, extra: readonly string[] = [], kept: readonly string[] = []): string {
  const paths = (list: readonly string[] | undefined) => (list ?? []).map((p) => `(subpath ${quote(real(p))})`).join(' ');
  const read = [cwd, ...(grant.read ?? [])];
  const libraries = nodeRuntime([...read, ...(grant.write ?? [])]);
  const rules = [
    '(version 1)',
    `(deny default (with message ${quote(tagOf(run))}))`,
    // Denied unreported: frameworks probe these by the dozen, and macOS rate-limits sandbox reports, so they
    // would crowd out the file, network and exec denials that the supervisor records.
    `(deny ${QUIET.join(' ')} (with no-report))`,
    '(import "system.sb")',
    '(allow process-fork)',
    '(allow signal process-info* (target same-sandbox))',
    '(allow file-read-metadata)',
    `(allow file-read* process-exec file-map-executable ${SYSTEM_PROGRAMS.map((p) => `(subpath ${quote(p)})`).join(' ')})`,
    `(allow file-read* process-exec file-map-executable ${paths(read)})`,
    '(allow file-read* file-write-data (literal "/dev/tty") (literal "/dev/stdout") (literal "/dev/stderr") (regex #"^/dev/fd/"))',
    `(allow mach-lookup (global-name ${quote(markerOf(run))}))`,
  ];
  if (libraries.length) rules.push(`(allow file-read* file-map-executable ${libraries.map((p) => `(literal ${quote(p)})`).join(' ')})`);
  if (grant.write?.length) rules.push(`(allow file-read* file-write* process-exec file-map-executable ${paths(grant.write)})`);
  if (grant.hosts?.length) rules.push(`(allow network-outbound ${grant.hosts.map((h) => `(remote ip ${quote(egress(h))})`).join(' ')})`);
  if (grant.listen?.length) rules.push(`(allow network-bind network-inbound ${grant.listen.map((h) => `(local ip ${quote(egress(h))})`).join(' ')})`);
  if (grant.sockets?.length) rules.push(`(allow network-outbound ${grant.sockets.map((s) => `(remote unix-socket (path-literal ${quote(real(s))}))`).join(' ')})`);
  if (grant.run_as_you) {
    // Your files and programs, as you; still no device, no socket or host it doesn't name, and no system service
    // beyond the runtime's own, so nothing it asks launchd or LaunchServices to start runs outside its sandbox.
    // A pseudo-terminal's ioctls (#104): a hosted terminal's host process opens one, and its program sets its modes.
    // Its input (#989): the one socket in a terminal's folder, which takes only the hub.
    // A browser's rendezvous (#37): Chromium's parent checks in a mach name of its own, suffixed by its pid, and its
    // children, in the same sandbox, look it up. The profile is written before that pid exists, so the rule names the
    // shape, not one pid: a run as you can also reach another Chromium's rendezvous, as you, and no other mach name.
    // Tying it to the journey driver's run alone needs a grant field of its own (a run.started grant change).
    rules.push('(allow file-read* file-write* process-exec file-map-executable)', '(allow ipc-posix* pseudo-tty sysctl-read)', '(allow file-ioctl (literal "/dev/ptmx") (regex #"^/dev/ttys[0-9]+$"))',
      '(allow network-bind network-inbound (local unix-socket (path-regex #"/terminals/[0-9A-Za-z]+/sock$")))',
      '(allow mach-register mach-lookup (global-name-regex #"^org\\.chromium\\.Chromium\\.MachPortRendezvousServer\\.[0-9]+$"))');
  }
  // Last, so no grant reaches them: the files agents read their hooks and MCP servers from, wherever they are.
  const tagged = `(with message ${quote(tagOf(run))})`;
  const agents = `(deny file-write* (regex #"/\\.claude(/|$)") (regex #"/\\.mcp\\.json$") (regex #"/\\.claude\\.json$") (regex #"/\\.codex(/|$)") ${tagged})`;
  const guarded = guardedWrites(cwd, [...kept, ...(grant.own ?? [])]);
  const regex = (glob: string) => `(regex #"${globPattern(glob)}")`;
  const denied = guarded.map(({ glob, except }) => (except.length ? `(require-all ${regex(glob)} ${except.map((e) => `(require-not ${regex(e)})`).join(' ')})` : regex(glob)));
  const folders = [...new Set(guarded.flatMap(({ glob }) => segmentPrefixes(glob)))].map((a) => `(regex #"${globPattern(a).replaceAll('.*', '[^/]*')}")`).join(' ');
  return [...rules, ...extra, agents, `(deny file-write* ${denied.join(' ')} ${tagged})`, `(deny file-write-unlink ${folders} ${tagged})`, `(deny file-write-create (require-all (vnode-type SYMLINK) (require-any ${folders})) ${tagged})`].join('\n');
}

/** A Seatbelt backend whose profiles carry `extra` rules after the grant's: Seatbelt itself, or a planted twin. */
export function seatbeltWith(name: string, extra: readonly string[] = [], kept: readonly string[] = []): SandboxBackend {
  return {
    name,
    platform: 'darwin',
    async confine(launch: Launch, grant: Grant, run = 'run:0'): Promise<Launch> {
      if (process.platform !== 'darwin') throw Error(`${name} runs only on macOS`);
      const cwd = real(launch.cwd);
      // Packaged Node's OpenSSL may look for a host-wide config outside its install. A hermetic run
      // uses compiled defaults, not an implicit read grant to that config; an explicitly supplied config stays explicit.
      const env = nodeRuntime([cwd, ...(grant.read ?? []), ...(grant.write ?? [])]).length && launch.env.OPENSSL_CONF === undefined
        ? { ...launch.env, OPENSSL_CONF: '/dev/null' } : launch.env;
      return { argv: [SANDBOX_EXEC, '-p', profile(run, cwd, grant, extra, kept), ...launch.argv], cwd, env };
    },
  };
}

export const seatbelt: SandboxBackend = seatbeltWith('seatbelt');
