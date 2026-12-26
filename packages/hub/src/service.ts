// `deep hub start`, `status` and `stop`. The installed hub runs as a per-user service that starts at login,
// never as a child of the terminal or hook that first needed it: launchd on macOS, a systemd user service on
// Linux. A dev hub (--root) is started in a session of its own, so it outlives its terminal too.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir, userInfo } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { controlToken, endpoint, hubAddress, installedPrograms, installedRoot, lastingNode, onPath, type Root, rootOf, rootToken, underTemp } from './paths.js';
import { notAnswered, Unanswered } from './client.js';
import { counted, rebuilding, replayingOf, type Replaying } from './replay.js';
import { COLLECTOR, HUB_COLLECTION, SPACE_EFFICIENT_MALLOC } from './settle.js';
import { line } from './wire.js';
import { activePlant } from './plant.js';

const LABEL = 'com.deepbuild.hub';
const UNIT = 'deepbuild-hub.service';
const WAIT_MS = 15_000;
/** How long a stop waits for you to answer the OS prompt it asks inside the hub (#1865). */
const CONFIRM_MS = 600_000;
/** How long `deep hub start` waits, once the hub answers, for its core to start: a busy machine's start takes seconds (#2801). */
const CORE_WAIT_MS = 120_000;
/**
 * How long `deep hub status` and `deep hub stop` wait for each answer of a hub that said hello: it starts children (`ps`,
 * the secret store's) that a busy machine can hold past the 2 s a missing hub gets (#2801).
 */
const STATUS_REPLY_MS = 25_000;
/** How often `deep hub start` reads how far a record's replay is (#3544). */
const REPLAY_POLL_MS = 200;
const STEP_MS = 10;
const ASK_MS = 1000;
/** The file limit the login service raises the hub's to: a connection per hook in flight, the record, evidence and runs. */
const FILES = 8192;
export const PROCESS_TYPE = 'Interactive';
type Obj = Record<string, unknown>;

interface Connection {
  hello: Obj;
  closed: Promise<void>;
  /** The next line, within `ms` (the connection's wait by default). */
  next(ms?: number): Promise<Obj>;
  send(o: object): void;
  close(): void;
}

/** A connection's lines, read one at a time, and the peer's close without a polling delay. */
function connect(path: string, timeoutMs = 2000): Promise<Connection> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(endpoint(path));
    const lines: Obj[] = [];
    const waiting: { wake(o: Obj): void; stop(e: Error): void }[] = [];
    let buffer = '';
    let failed: Error | undefined;
    const timer = setTimeout(() => fail(Error(`no answer within ${timeoutMs} ms`)), timeoutMs);
    const fail = (error: Error) => {
      if (failed) return;
      failed = error;
      clearTimeout(timer);
      sock.destroy();
      // What waits on a line gets the failure now: its own timer would keep a refused command alive for `timeoutMs`.
      for (const w of waiting.splice(0)) w.stop(error);
      reject(error);
    };
    sock.setEncoding('utf8');
    sock.on('error', (error) => fail(error));
    const closed = new Promise<void>((done) => sock.once('close', () => {
      fail(Object.assign(Error('the hub closed the connection'), { code: 'EOF' }));
      done();
    }));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const o = JSON.parse(buffer.slice(0, i)) as Obj;
        buffer = buffer.slice(i + 1);
        const w = waiting.shift();
        if (w) w.wake(o);
        else lines.push(o);
      }
    });
    const next = (ms = timeoutMs) => new Promise<Obj>((done, stop) => {
      const ready = lines.shift();
      if (ready) return done(ready);
      if (failed) return stop(failed);
      const t = setTimeout(() => fail(Error(`no answer within ${ms} ms`)), ms);
      waiting.push({ wake: (o) => { clearTimeout(t); done(o); }, stop: (e) => { clearTimeout(t); stop(e); } });
    });
    // Connected once the hub's hello arrives.
    next().then((hello) => { clearTimeout(timer); resolve({ hello, closed, next, send: (o) => sock.write(line(o)), close: () => sock.destroy() }); }, () => undefined);
  });
}
/** Whether a hub answers at `path` with its hello. */
const answers = (path: string, timeoutMs = 2000) => connect(path, timeoutMs).then((c) => { c.close(); return true; }, () => false);
/** The hub's hello at `path`, which names its start ID and contract; undefined when no hub answers. */
export const helloAt = (path: string): Promise<Obj | undefined> => connect(path).then((c) => { c.close(); return c.hello; }, () => undefined);
/** `again`, when given, asks the service manager once more about every ASK_MS while no hub answers (#2570). */
async function waitForHub(path: string, deadline: number, again?: () => void): Promise<boolean> {
  let asked = Date.now();
  let wake = () => {};
  let watcher: ReturnType<typeof watch> | undefined;
  try {
    watcher = watch(dirname(path), (_event, name) => { if (name === null || name.toString() === basename(path)) wake(); });
    watcher.on('error', () => { watcher?.close(); wake(); });
  } catch { /* A filesystem without notifications still gets the connection retries below. */ }
  try {
    while (Date.now() < deadline) {
      if (await answers(path, Math.min(2000, deadline - Date.now()))) return true;
      if (again && Date.now() - asked >= ASK_MS) {
        asked = Date.now();
        again();
      }
      await new Promise<void>((done) => {
        // A socket file may appear before listen(), with no second filesystem event. Keep that race short too.
        const retry = setTimeout(done, Math.min(STEP_MS, Math.max(0, deadline - Date.now())));
        wake = () => { clearTimeout(retry); done(); };
      });
    }
    return false;
  } finally {
    watcher?.close();
  }
}

/** A closed control connection alone isn't proof: another connection must no longer get a hello. */
async function waitForStop(path: string, connection: Connection): Promise<void> {
  const asked = Date.now();
  let limit = WAIT_MS;
  const left = () => Math.max(0, asked + limit - Date.now());
  const timeout = () => Error(`no answer within ${limit} ms`);
  try {
    for (;;) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          connection.closed,
          new Promise<never>((_, reject) => { timer = setTimeout(() => reject(timeout()), left()); }),
        ]);
      } catch (error) {
        if (limit !== WAIT_MS || await answers(path)) throw error;
        limit = STATUS_REPLY_MS;
        continue;
      } finally {
        clearTimeout(timer);
      }
      const remaining = left();
      if (remaining <= 0) throw timeout();
      try {
        // A still-answering peer is watched to closure. Silence is not proof that it stopped.
        connection = await connect(path, remaining);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ENOENT' || code === 'ECONNREFUSED') return;
        // A connection accepted just before shutdown can close before its hello; verify the listener again.
        if (code !== 'EOF' && code !== 'ECONNRESET') throw error;
      }
    }
  } finally {
    connection.close();
  }
}
/**
 * Waits for a hub that is still exiting (#2570), for as long as a hub gets to answer: one told to stop closes its
 * socket before its process ends, and holds the root's lock until then. A start asked for in between starts nothing:
 * a dev hub refuses on the lock, and a service manager does nothing for a job that still runs, then leaves one that
 * exits 0 stopped. Whether a hub answers meanwhile: one that is starting holds the lock too. It waits until `deadline`;
 * the new hub's wait then gets 15 s of its own from the ask, as before (the owner's reading of #2570's second criterion).
 * 'held' when the budget ran out with the lock still held: a hub started then would come up after the start failed.
 */
async function exiting(root: { lock: string; socket: string }, deadline: number): Promise<'answers' | 'free' | 'held'> {
  // No lock file: no hub ever ran on this root, so none is exiting. SQLite loads only past here.
  if (!existsSync(root.lock)) return 'free';
  const { takeLock } = await import('./lock.js');
  while (Date.now() < deadline) {
    let lock;
    // A lock file that can't be opened is the hub's to report, as before: it says why in its log.
    try { lock = takeLock(root.lock); } catch { return 'free'; }
    if (lock) {
      lock.release();
      return 'free';
    }
    if (await answers(root.socket)) return 'answers';
    await new Promise((done) => setTimeout(done, STEP_MS));
  }
  return 'held';
}

/**
 * `hub.stop` of the installed hub as this process (#1865): the hello names `peer`, so the hub asks the OS to confirm you
 * before it stops. A hub whose hello doesn't list `hub.restart` is from before #1865 and stops on the token alone, so
 * `older` asks the OS first, as then. The refusal's words, or undefined once the hub closed this connection at its exit
 * and no other gets a hello, as `control` reads a stop. Rejects with Unanswered when no hub answers at `path`.
 */
export async function stopAsPeer(path: string, token: string, params: Obj, peer: { pid: number; start: string }, older: () => Promise<string | undefined>): Promise<string | undefined> {
  const reach = () => connect(path).catch((error: unknown) => { throw new Unanswered(`can't reach the hub at ${path}: ${error instanceof Error ? error.message : String(error)}`); });
  let c = await reach();
  const features = c.hello.features;
  if (!(Array.isArray(features) && features.includes('hub.restart'))) {
    c.close();
    const why = await older();
    if (why) return why;
    c = await reach();
  }
  try {
    c.send({ hello: 'cli', token, peer });
    const hello = await c.next(STATUS_REPLY_MS);
    if (hello.error) return `the hub refused the CLI's credential: ${JSON.stringify(hello.error)}`;
    c.send({ id: 'hub.stop', method: 'hub.stop', params });
    // The OS prompt is yours to answer: the reply waits for it.
    const reply = await c.next(CONFIRM_MS);
    if (reply.error) {
      const remediation = (reply.error as Obj).remediation;
      return typeof remediation === 'string' ? remediation : `hub.stop was refused: ${JSON.stringify(reply.error)}`;
    }
    await waitForStop(path, c);
    return undefined;
  } finally {
    c.close();
  }
}

/**
 * One control call on the hub at `path`, as the CLI, presenting `token`: the hub's hello within `timeoutMs`, and each
 * answer after it within `replyMs`; with `peer`, the call names that process as its caller.
 */
export async function control(path: string, token: string, method: string, params: Obj = {}, timeoutMs = 2000, replyMs = timeoutMs, peer?: { pid: number; start: string }): Promise<Obj> {
  const c = await connect(path, timeoutMs);
  try {
    c.send({ hello: 'cli', token, ...(peer ? { peer } : {}) });
    const hello = await c.next(replyMs);
    if (hello.error) throw Error(`the hub refused the CLI's credential: ${JSON.stringify(hello.error)}`);
    c.send({ id: method, method, params });
    const reply = await c.next(replyMs);
    if (reply.error) throw Error(`${method} was refused: ${JSON.stringify(reply.error)}`);
    if (method === 'hub.stop') await waitForStop(path, c);
    return reply.result as Obj;
  } finally {
    c.close();
  }
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const quoted = (s: string) => `"${s.replace(/(["\\])/g, '\\$1')}"`;

const TASK = 'DeepBuild hub';
const WINDOWS_SERVICE = fileURLToPath(new URL('./service-windows.js', import.meta.url));
const BACKSLASH = String.fromCharCode(92);
const BACKSLASHES_BEFORE_A_QUOTE = new RegExp(`(${BACKSLASH}${BACKSLASH}*)"`, 'g');
const BACKSLASHES_AT_THE_END = new RegExp(`(${BACKSLASH}${BACKSLASH}+)$`);
const asOneArgument = (word: string): string => (/^[^ "]+$/.test(word) ? word : `"${word.replace(BACKSLASHES_BEFORE_A_QUOTE, `$1$1${BACKSLASH}"`).replace(BACKSLASHES_AT_THE_END, '$1$1')}"`);
function logonTask(program: string[], logs: string): string {
  const you = spawnSync('whoami', { encoding: 'utf8', windowsHide: true }).stdout.trim();
  const thisVersionsGit = join(dirname(WINDOWS_SERVICE), '..', '..', '..', 'git', 'cmd');
  const env = { PATH: (process.env.PATH ?? '').split(';').filter((folder) => folder !== thisVersionsGit).join(';'), USERPROFILE: homedir(), LOCALAPPDATA: dirname(installedRoot()), APPDATA: process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming') };
  const current = join(installedRoot(), 'versions', 'current');
  const shipped = program[0]!.startsWith(`${current}${sep}`);
  const words = ['--headless', shipped ? program[0]! : process.execPath, shipped ? join(current, 'packages', 'hub', 'dist', 'service-windows.js') : WINDOWS_SERVICE, join(logs, 'hub.log'), ...Object.entries(env).map(([name, value]) => `${name}=${value}`), '--', ...program];
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>DeepBuild hub</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>${xml(you)}</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${xml(you)}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>4</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${xml(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'conhost.exe'))}</Command>
      <Arguments>${xml(words.map(asOneArgument).join(' '))}</Arguments>
    </Exec>
  </Actions>
</Task>
`;
}

/** The login service's definition: where it goes, and what it holds. It runs `deep hub run`. */
export function definition(program: string[], logs: string): { file: string; text: string } {
  if (process.platform === 'win32') return { file: join(installedRoot(), 'hub-task.xml'), text: program.length ? logonTask(program, logs) : '' };
  // HOME too: launchd and systemd start a job with the user's own, so a hub set up in another home would read and
  // write ~/.deepbuild there instead.
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: homedir() };
  if (process.platform === 'darwin') {
    const strings = (items: string[]) => items.map((s) => `<string>${xml(s)}</string>`).join('\n    ');
    return {
      file: join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`),
      text: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    ${strings(program)}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>SoftResourceLimits</key>
  <dict>
    <key>NumberOfFiles</key>
    <integer>${FILES}</integer>
  </dict>
  <key>ProcessType</key>
  <string>${PROCESS_TYPE}</string>
  <key>EnvironmentVariables</key>
  <dict>
    ${Object.entries({ ...env, ...SPACE_EFFICIENT_MALLOC }).map(([k, v]) => `<key>${xml(k)}</key>\n    <string>${xml(v)}</string>`).join('\n    ')}
  </dict>
  <key>StandardOutPath</key>
  <string>${xml(join(logs, 'hub.log'))}</string>
  <key>StandardErrorPath</key>
  <string>${xml(join(logs, 'hub.log'))}</string>
</dict>
</plist>
`,
    };
  }
  // 75 is the hub's restart (#1865, #2975): clean when systemd itself stops the unit, and restarted otherwise. RestartSec
  // keeps signals sent back to back under systemd's start limit, 5 starts in 10 s, which would leave the hub down.
  // SIGTERM, SIGINT and SIGHUP restart too: one that lands before the hub's handlers exist kills it, which systemd counts
  // as clean. systemd's own stops are never restarted, whatever the exit.
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return {
    file: join(config, 'systemd', 'user', UNIT),
    text: `[Unit]
Description=DeepBuild hub

[Service]
ExecStart=${program.map(quoted).join(' ')}
Environment=${Object.entries(env).map(([k, v]) => quoted(`${k}=${v}`)).join(' ')}
Restart=on-failure
RestartSec=3
SuccessExitStatus=75
RestartForceExitStatus=75 SIGTERM SIGINT SIGHUP
LimitNOFILE=${FILES}

[Install]
WantedBy=default.target
`,
  };
}

const run = (command: string, args: string[]) => spawnSync(command, args, { encoding: 'utf8' });
const same = (a: string, b: string) => { try { return realpathSync(a) === realpathSync(b); } catch { return a === b; } };
const throwaway = (manager: string) => underTemp(homedir()) && !underTemp(onPath(manager) ?? '');
function loadedFrom(): string | undefined {
  const read = process.platform === 'darwin'
    ? /^\s*path = (.+)$/m.exec(run('launchctl', ['print', `gui/${process.getuid!()}/${LABEL}`]).stdout ?? '')?.[1]
    : run('systemctl', ['--user', 'show', '--property=FragmentPath', '--value', UNIT]).stdout;
  return read?.trim() || undefined;
}

/** Hands the definition to the service manager, or to $DEEP_HUB_LAUNCHER where a test stands in for it. */
function launch(file: string): string | undefined {
  const launcher = process.env.DEEP_HUB_LAUNCHER;
  if (launcher) {
    const r = process.platform === 'win32' ? spawnSync(launcher, [file], { stdio: 'ignore', windowsHide: true }) : run(launcher, [file]);
    return r.status === 0 ? undefined : `${launcher} exited ${r.status}: ${r.stderr}`;
  }
  if (process.platform === 'darwin') {
    // A job outlives the run that loaded it and holds the one label every home shares, so a home under a temp folder
    // (a test's, a throwaway run's) is never loaded into the real launchd (#2203). A launchctl that is itself under a
    // temp folder is a test's stand-in, and loads as before.
    if (throwaway('launchctl')) return `a temp home gets no login service: ${homedir()} is under a temp folder, and its hub would hold ${LABEL}, the one label every home shares, after that folder is gone; run a dev hub there with deep hub start --root <folder>`;
    const domain = `gui/${process.getuid!()}`;
    const loaded = run('launchctl', ['bootstrap', domain, file]);
    if (loaded.status === 0) return undefined;
    // Already loaded: start it again, but only the job this home's plist loaded. One label serves every home, so a
    // job loaded from another home's plist (a test's, a second checkout's) is that home's hub, never this one's.
    const path = loadedFrom();
    if (path && !same(path, file)) return `${LABEL} is already loaded from ${path}, another home's hub; unload it with launchctl bootout ${domain}/${LABEL} if it is yours to stop, then start this one again`;
    const kicked = run('launchctl', ['kickstart', `${domain}/${LABEL}`]);
    return kicked.status === 0 ? undefined : `launchctl: ${loaded.stderr.trim()} ${kicked.stderr.trim()}`;
  }
  if (process.platform === 'win32') {
    if (throwaway('schtasks')) return `a temp home gets no login service: ${homedir()} is under a temp folder, and its hub would hold ${TASK}, the one logon task every home shares, after that folder is gone; run a dev hub there with deep hub start --root <folder>`;
    const made = spawnSync('schtasks', ['/Create', '/TN', TASK, '/XML', file, '/F'], { encoding: 'utf8', windowsHide: true });
    if (made.status !== 0) return `schtasks /Create /TN "${TASK}": ${(made.stderr || made.stdout || String(made.error)).trim()}`;
    const started = spawnSync('schtasks', ['/Run', '/TN', TASK], { encoding: 'utf8', windowsHide: true });
    return started.status === 0 ? undefined : `schtasks /Run /TN "${TASK}": ${(started.stderr || started.stdout || String(started.error)).trim()}`;
  }
  if (process.platform === 'linux') {
    const reloaded = run('systemctl', ['--user', 'daemon-reload']);
    if (reloaded.status !== 0) return `systemctl --user daemon-reload: ${reloaded.stderr.trim()}`;
    // The same for systemd: one unit name serves every home, and a unit loaded from another home's file is that hub.
    const path = loadedFrom();
    if (path && !same(path, file)) return `${UNIT} is loaded from ${path}, another home's hub; stop it with systemctl --user disable --now ${UNIT} if it is yours to stop, then start this one again`;
    // The user manager reads units from its own home; a unit written under another one, as a test's home is, is linked in.
    if (!path) {
      const linked = run('systemctl', ['--user', 'link', file]);
      if (linked.status !== 0) return `systemctl --user link ${file}: ${linked.stderr.trim()}`;
    }
    const started = run('systemctl', ['--user', 'enable', '--now', UNIT]);
    return started.status === 0 ? undefined : `systemctl --user enable --now ${UNIT}: ${started.stderr.trim()}`;
  }
  return `a login service on ${process.platform} isn't supported yet`;
}

/** Writes the login service's definition for `program` and hands it to the service manager; why it couldn't, or undefined. */
export function startService(program: string[], logs: string): string | undefined {
  mkdirSync(logs, { recursive: true, mode: 0o700 });
  const { file, text } = definition(program, logs);
  mkdirSync(dirname(file), { recursive: true });
  if (process.platform === 'win32') writeFileSync(file, `${String.fromCharCode(0xfeff)}${text}`, 'utf16le');
  else writeFileSync(file, text);
  return launch(file);
}

const loginctl = (args: string[]): string | undefined => {
  const ran = spawnSync(process.env.DEEP_HUB_TEST_LOGINCTL || 'loginctl', ['--no-ask-password', ...args], { encoding: 'utf8', timeout: 10_000 });
  return ran.status === 0 ? ran.stdout : undefined;
};

export function lingers(): boolean | undefined {
  const value = loginctl(['show-user', userInfo().username, '--property=Linger', '--value'])?.trim();
  return value === 'yes' ? true : value === 'no' ? false : undefined;
}

export function linger(): string | undefined {
  if (process.platform !== 'linux' || activePlant() === 'setup-skips-linger') return undefined;
  if (underTemp(homedir()) && !process.env.DEEP_HUB_TEST_LOGINCTL) return undefined;
  if (lingers()) return undefined;
  const user = userInfo().username;
  return loginctl(['enable-linger', user]) === undefined ? `loginctl enable-linger ${user} didn't turn lingering on, so ${UNIT} stops at your last logout; run it yourself, and deep doctor says when it is on` : undefined;
}
/** Where the login service's definition is: the launchd plist on macOS, the systemd user unit elsewhere. */
export const serviceFile = (): string => definition([], '').file;

/**
 * Waits for the hub that answers at the root's socket to answer `hub.health`, which it does once its core has started
 * (#2801): 0 then, so `deep hub status` reads it from then on. Any answer ends the wait, a refusal too, as does a token
 * this CLI can't read, since start never read the hub further. But a hub whose record replays its log answers at once
 * with how far the replay is (#3544): that is said in one sentence, again each time the count has moved, and the health
 * is asked again until the core answers. 3 when the hub closed the connection first, when the wait ran out with no
 * answer, or when a replay's count has not moved for the wait, naming where it stands.
 */
async function coreAnswers(root: Root): Promise<number> {
  let token: string;
  try {
    token = rootToken(root);
  } catch {
    return 0;
  }
  // The start's wait: only a test sets another (#3544).
  const set = Number(process.env.DEEP_HUB_TEST_START_WAIT_MS);
  const wait = set > 0 ? set : CORE_WAIT_MS;
  let c: Connection | undefined;
  try {
    c = await connect(root.socket, wait);
    c.send({ hello: 'cli', token });
    if ((await c.next()).error) return 0;
    let at: Replaying | undefined;
    let moved = Date.now();
    for (;;) {
      c.send({ id: 'hub.health', method: 'hub.health', params: {} });
      const now = replayingOf((await c.next()).result);
      if (!now) return 0;
      if (now.replayed !== at?.replayed) {
        process.stderr.write(`${rebuilding(now)}\n`);
        moved = Date.now();
      } else if (Date.now() - moved >= wait) {
        process.stderr.write(`deep hub start: the hub at unix:${root.socket} is rebuilding its tables from the log, and its replay has stood at ${counted(now.replayed)} of ${counted(now.events)} events for ${wait / 1000} s; see ${join(root.logs, 'hub.log')}\n`);
        return 3;
      }
      at = now;
      await new Promise((done) => setTimeout(done, REPLAY_POLL_MS));
    }
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    process.stderr.write(`deep hub start: the hub at unix:${root.socket} ${why.startsWith('no answer within') ? `answers, but its core didn't start within ${wait / 1000} s` : `closed the connection before it answered hub.health (${why})`}; see ${join(root.logs, 'hub.log')}\n`);
    return 3;
  } finally {
    c?.close();
  }
}

/**
 * `deep hub start [--root <folder>]`: exits 0 once a hub, started now or already running, answers `hub.health` on the
 * root's socket: its core has started, and a `deep hub status` run right after reads it (#2801). It says so in one line
 * (#1812); setup, which starts it too, says what it set up instead.
 */
export async function startHub(options: { root?: string; cli: string; quiet?: boolean }): Promise<number> {
  const root = rootOf(options.root ?? installedRoot());
  const deadline = Date.now() + WAIT_MS;
  const noHub = () => {
    process.stderr.write(`deep hub start: no hub answered at unix:${root.socket} within ${WAIT_MS / 1000} s; see ${join(root.logs, 'hub.log')}\n`);
    return 3;
  };
  const up = async (already: boolean): Promise<number> => {
    const code = await coreAnswers(root);
    if (code === 0 && !options.quiet) process.stdout.write(`The hub is up${already ? '; it was already running' : ''}.\n`);
    return code;
  };
  if (await answers(root.socket)) return up(true);
  const old = await exiting(root, deadline);
  // A hub that answers while the old one exits was started by someone else: this start started nothing.
  if (old === 'answers') return up(true);
  if (old === 'held') return noHub();
  mkdirSync(root.logs, { recursive: true, mode: 0o700 });
  // An installed version's login service runs the versions folder's current link, which every update keeps, never a
  // version's own folder (#41); a checkout's runs its own CLI through Node.
  const installed = options.root ? undefined : installedPrograms(root.dir);
  const program = installed ? [...installed.deep, 'hub', 'run'] : [options.root ? process.execPath : lastingNode(), ...HUB_COLLECTION, COLLECTOR, realpathSync(options.cli), 'hub', 'run', ...(options.root ? ['--root', root.dir] : [])];
  if (options.root) {
    // A dev hub: in a session of its own, so its terminal's hangup never reaches it.
    const log = openSync(join(root.logs, 'hub.log'), 'a', 0o600);
    spawn(program[0]!, program.slice(1), { detached: true, stdio: ['ignore', log, log], env: { ...process.env, ...SPACE_EFFICIENT_MALLOC } }).unref();
  } else {
    const failed = startService(program, root.logs);
    if (failed) {
      process.stderr.write(`deep hub start: ${failed}\n`);
      return 3;
    }
  }
  // An installed hub's old process can still run after its lock is free, and a service manager does nothing for a job it
  // still counts as running, then leaves it stopped once it exits 0 (#2570). So it is asked again while no hub answers:
  // `launch` starts a stopped job and leaves a running one alone. An error on a later ask is the first ask's to report.
  const again = options.root ? undefined : () => void launch(serviceFile());
  if (await waitForHub(root.socket, Date.now() + WAIT_MS, again)) return up(false);
  return noHub();
}

/** `deep hub status [--root <folder>]`: the hub's health as one JSON line; 3 when no hub could be read. */
export async function hubStatus(options: { root?: string }): Promise<number> {
  let path: string;
  try {
    path = options.root ? rootOf(options.root).socket : hubAddress().path;
  } catch (error) {
    process.stderr.write(`deep hub status: ${error instanceof Error ? error.message : String(error)}\n`);
    return 3;
  }
  try {
    const token = options.root ? rootToken(rootOf(options.root)) : controlToken(path);
    process.stdout.write(`${JSON.stringify(await control(path, token, 'hub.health', {}, 2000, STATUS_REPLY_MS))}\n`);
    return 0;
  } catch (error) {
    // No socket, nothing listening, or a home whose hub never wrote its token: the one sentence (#1812).
    const code = (error as NodeJS.ErrnoException).code;
    return notAnswered(code === 'ENOENT' || code === 'ECONNREFUSED' || code === 'EOF' ? new Unanswered(String(error)) : error, path);
  }
}

function stopFailed(path: string, error: unknown): number {
  process.stderr.write(`deep hub stop: no hub could be stopped at unix:${path}: ${error instanceof Error ? error.message : String(error)}\n`);
  return 3;
}

/** `deep hub stop --root <folder>`: stops a dev hub and waits for its socket to go quiet. */
export async function stopHub(options: { root: string }): Promise<number> {
  const root = rootOf(options.root);
  try {
    await control(root.socket, rootToken(root), 'hub.stop', {}, 2000, STATUS_REPLY_MS);
  } catch (error) {
    return stopFailed(root.socket, error);
  }
  return 0;
}

/** Unloads the login service this home loaded and removes its definition, so no login starts the hub again (`deep setup --undo`). */
export function removeService(): void {
  const { file } = definition([], '');
  if (process.platform === 'win32' && !throwaway('schtasks')) for (const how of [['/End'], ['/Delete', '/F']]) spawnSync('schtasks', [how[0]!, '/TN', TASK, ...how.slice(1)], { encoding: 'utf8', windowsHide: true });
  const path = process.platform === 'win32' ? undefined : loadedFrom();
  const ours = !path || same(path, file);
  if (process.platform === 'darwin' && ours && !throwaway('launchctl')) run('launchctl', ['bootout', `gui/${process.getuid!()}`, file]);
  if (process.platform === 'linux' && ours) run('systemctl', ['--user', 'disable', '--now', UNIT]);
  rmSync(file, { force: true });
  if (process.platform === 'linux') run('systemctl', ['--user', 'daemon-reload']);
}
