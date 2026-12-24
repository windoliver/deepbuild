// `deep doctor` (#19): the hub, its socket and disk, the hook installation, and each agent's own items, each with a
// stable code from the doctor family (doctor.item@1), a level, what was read and the fix. An item that didn't run
// reads not_checked, never ok: the test prompt spends plan usage, so it runs only with --prompt. The exit status is
// the one table's: 1 when any item failed, else 3 when any wasn't checked, else 0.
import { execFile } from 'node:child_process';
import { constants, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { access } from 'node:fs/promises';
import net from 'node:net';
import { homedir, userInfo } from 'node:os';
import { basename, delimiter, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADAPTERS, readFacts } from '@deepbuild/adapters';
import { coverage, coveredBy } from './adapter-facts.js';
import { canvasItems } from './canvas-doctor.js';
import { appFootprintItem } from './footprint-doctor.js';
import { wikiItems } from './wiki-doctor.js';
import { repair } from './doctor-fix.js';
import { claudeSettings, commands, FORWARDER, installed, readJson, shadowedBy, topLevel } from './claude-settings.js';
import { call } from './client.js';
import { deprecatedCalls, rpcTable } from './contracts.js';
import { keychain } from './keychain.js';
import { addedHosts } from './host-sessions.js';
import { controlToken, endpoint, hubAddress, installedPrograms, installedRoot, onPath, rootOf, underTemp } from './paths.js';
import { RECORD_FLOOR, recordRoom, sized, sizeOf } from './disk.js';
import { majorsApart, outsideContract } from './wire.js';
import { activePlant as plant } from './plant.js';
import { counted, rebuilding, replayingOf } from './replay.js';
import { covered, listedPlugin, paseoCovered, paseoVersion, PLUGIN_ID, pluginProblem, pluginSource, sourceProblem } from './paseo-reading.js';
import { lingers, serviceFile } from './service.js';
import { relationItems } from './setup.js';
import { describe, entryPrograms, unrunnable } from './hook-programs.js';
import { PROOFS, proofsProblem } from './guards.js';
import { claudeHomes, denyHolds, homeMods, loginPlan, managedSettings, overrideWords } from './mods.js';
import { probeSignIn } from './sign-in.js';
import { lostIn } from './rule-load.js';
import { readRuleFiles } from './rules.js';
import { isRecord as isObj } from '@deepbuild/contracts';
import { codexHooks, hooksDisabled, installedCodex, modified, readTrust, recordedHome, trustProblems } from './codex-settings.js';
import type { Item } from './doctor-item.js';

export type { Item } from './doctor-item.js';

type Obj = Record<string, unknown>;

const OURS = /deep-hook|packages\/cli\/dist\/main\.js/;

/** Runs a program with a 10 s cap; its exit code and output, or null when it couldn't start. */
function ran(program: string, args: string[], input?: string): Promise<{ code: number | null; out: string; err: string } | null> {
  return new Promise((done) => {
    const child = execFile(program, args, { timeout: 10_000, encoding: 'utf8', env: process.env }, (error, out, err) => {
      if (error && (error as NodeJS.ErrnoException).code === 'ENOENT') return done(null);
      done({ code: error ? (typeof error.code === 'number' ? error.code : null) : 0, out: String(out), err: String(err) });
    });
    // A program that exits before reading its input (a stub, a quick `--version`) closes the pipe: no crash of doctor's.
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input ?? '');
  });
}
/** The first executable `name` on a PATH. */
async function which(name: string, path: string): Promise<string | undefined> {
  for (const dir of path.split(delimiter)) {
    if (!dir) continue;
    const file = join(dir, name);
    if (await access(file, constants.X_OK).then(() => true, () => false)) return file;
  }
  return undefined;
}
const facts = (agent: string): { billing?: { apiKeyVariables?: string[] }; process: { binary: string } } => readFacts(`${agent}.facts.json`);
/** A job is reported only at this many failures in a row (#909), so one blip stays quiet. */
const JOB_FAILURES = 3;

const hubAnswers = (socket: string): Promise<boolean> => new Promise((done) => {
  const sock = net.connect(endpoint(socket));
  const timer = setTimeout(() => { sock.destroy(); done(false); }, 2000);
  sock.once('data', () => { clearTimeout(timer); sock.destroy(); done(true); });
  sock.once('error', () => { clearTimeout(timer); done(false); });
});

/** The first port from `from` (inclusive) to `to` that nothing listens on at 127.0.0.1. */
async function firstFree(from: number, to: number): Promise<number | undefined> {
  for (let port = from; port < to; port++) {
    const free = await new Promise<boolean>((done) => {
      const server = net.createServer();
      server.once('error', () => done(false));
      server.listen(port, '127.0.0.1', () => server.close(() => done(true)));
    });
    if (free) return port;
  }
  return undefined;
}

/** Every item, in the order a person reads them; `prompt` sends each signed-in agent its test prompt; `said` takes a sentence that can't wait for the items. */
export async function askReceiver(cwd: string): Promise<{ receiver: 'running' | 'off'; why?: string } | undefined> {
  try {
    const socket = hubAddress(cwd).path;
    const reply = await call(socket, controlToken(socket), 'telemetry.start', {});
    return 'result' in reply ? reply.result as { receiver: 'running' | 'off'; why?: string } : undefined;
  } catch {
    return undefined;
  }
}

export async function doctorItems(env: NodeJS.ProcessEnv, options: { prompt: boolean; cwd: string; said?: (sentence: string) => void }): Promise<Item[]> {
  const root = installedRoot();
  const items: Item[] = [];
  const add = (item: string, agent: string, code: Item['code'], level: Item['level'], evidence: string, fix: string) => items.push({ item, agent, code, level, evidence, fix });

  // The hub and its disk.
  let socket = '';
  let answering = false;
  try { socket = hubAddress(options.cwd).path; } catch (error) { add('hub.socket', 'deepbuild', 'hub_unreachable', 'fail', error instanceof Error ? error.message : String(error), 'Fix ~/.deepbuild/config.json\'s hub.address.'); }
  if (socket) {
    answering = await hubAnswers(socket);
    if (answering) add('hub.socket', 'deepbuild', 'healthy', 'ok', `the hub answers at unix:${socket}`, 'Nothing to do.');
    // Before setup, `deep hub start` would start a hub that no hook reaches: setup adds the hooks and starts it.
    else add('hub.socket', 'deepbuild', 'hub_unreachable', 'fail', `no hub answers at unix:${socket}`, installed(root) ? 'Run `deep hub start`; deep setup installs it as a login service.' : 'Run `deep setup`, which adds the hooks and starts the hub at login.');
  }
  // Each added host's deep-hook (#999): within the hub's contract it records, whatever its version; a major apart, its hooks send nothing.
  for (const [host, h] of Object.entries(addedHosts(root))) {
    if (majorsApart(h.contract, h.hubContract)) add('host.hook', 'deepbuild', 'hook_outside_contract', 'fail', outsideContract(host, h.version, h.contract!, h.hubVersion, h.hubContract), `Run \`deep host add ${host}\`, which installs the deep-hook this hub's contract speaks; sessions running there keep running.`);
    else add('host.hook', 'deepbuild', 'healthy', 'ok', `${host}'s deep-hook ${h.version ?? 'of no version it reports'} speaks contract ${h.contract ?? 'none it reports'}, within the hub's ${h.hubContract} (hub ${h.hubVersion})`, 'Nothing to do.');
  }
  // Linux's trusted path (#70): polkit knows the action only from a root-owned file, and without it nothing you confirm counts.
  if (process.platform === 'linux') {
    const known = await new Promise<boolean>((done) => { execFile('/usr/bin/pkaction', ['--action-id', 'dev.deepbuild.confirm'], { timeout: 5000 }, (error) => done(!error)); });
    const policy = fileURLToPath(new URL('../native/dev.deepbuild.confirm.policy', import.meta.url));
    if (known) add('hub.polkit', 'deepbuild', 'healthy', 'ok', 'polkit knows dev.deepbuild.confirm', 'Nothing to do.');
    else add('hub.polkit', 'deepbuild', 'polkit_action_missing', 'fail', 'polkit has no dev.deepbuild.confirm, so no answer, secret or confirmation of yours can count', `Run \`sudo install -m 644 ${policy} /usr/share/polkit-1/actions/\`.`);
  }
  // The hub's background jobs (#909): one failing at its third run in a row or later, each with when the row began.
  if (answering) {
    try {
      const reply = await call(socket, controlToken(socket), 'hub.health', {});
      if ('error' in reply) throw Error(`${reply.error.code}: ${reply.error.remediation}`);
      // A hub whose record replays reads none of what follows until the replay ends (#3544): said at once, ahead of the items that take their time.
      const replaying = replayingOf(reply.result);
      if (replaying) {
        options.said?.(rebuilding(replaying));
        throw Error(`the hub is rebuilding its tables from the log, ${counted(replaying.replayed)} of ${counted(replaying.events)} events replayed, and reads its jobs, packs and notification setting once that ends`);
      }
      const jobs = isObj(reply.result.jobs) ? reply.result.jobs : {};
      const failing = Object.entries(jobs).flatMap(([name, job]) => {
        const f = isObj(job) && isObj(job.failing) ? job.failing : undefined;
        return f && typeof f.failures === 'number' && f.failures >= JOB_FAILURES ? [{ name, failures: f.failures, since: Number(f.since), error: String(f.error) }] : [];
      });
      for (const f of failing) add('hub.jobs', 'deepbuild', 'job_failing', 'warn', `the hub's job ${f.name} failed ${f.failures} times in a row since ${new Date(f.since).toISOString()}: ${f.error}`, 'Read the error; the job runs again on its own, and its next clean run clears this.');
      if (!failing.length) add('hub.jobs', 'deepbuild', 'healthy', 'ok', `none of the hub's ${Object.keys(jobs).length} jobs has failed ${JOB_FAILURES} times in a row`, 'Nothing to do.');
      // A hook handler set aside (#2402): one item each, naming its extension, its hook kind and its last failure.
      for (const a of isObj(reply.result.hooks) && Array.isArray(reply.result.hooks.aside) ? reply.result.hooks.aside.filter(isObj) : []) {
        add('extensions.hooks', 'deepbuild', 'handler_set_aside', 'warn', `${String(a.extension)}'s ${String(a.hook)} handler is set aside after ${String(a.failures)} failures in a row, so DeepBuild no longer asks it; the last: ${String(a.last)}`, `Install ${String(a.extension)} again, or a fixed version, with \`deep install <its folder>\`, or restart the hub (\`deep hub stop\`, then \`deep hub start\`): either gives its handler a fresh try.`);
      }
      // The release's packs (#1720): one that failed the canvas core's pack check isn't installed, and is named here.
      const packs = Array.isArray(reply.result.packs) ? reply.result.packs.filter(isObj) : [];
      const named = (p: Obj) => `${typeof p.pack === 'string' ? `${p.pack}@${String(p.version)}` : 'a pack'} (packs/${String(p.folder)})`;
      const refused = packs.filter((p) => p.state === 'refused');
      const unchecked = packs.filter((p) => p.state === 'not_checked');
      for (const p of refused) add('canvas.packs', 'deepbuild', 'pack_refused', 'fail', `the release's pack ${named(p)} failed the pack check, so it isn't installed: ${JSON.stringify(p.issues).slice(0, 600)}`, `Fix packs/${String(p.folder)} so it passes the pack check, or reinstall DeepBuild; then restart the hub.`);
      if (!refused.length && unchecked.length) add('canvas.packs', 'deepbuild', 'not_checked', 'skip', `the canvas core hasn't checked ${unchecked.map(named).join(', ')} yet`, 'Nothing to run: the first drawing that uses a pack checks them.');
      if (!refused.length && !unchecked.length) add('canvas.packs', 'deepbuild', 'healthy', 'ok', `the release's ${packs.length} packs passed the pack check and are installed`, 'Nothing to do.');
      // What macOS says of the app's notifications (#994): only the app can read it, so with no reading it isn't checked.
      items.push(notificationsItem(reply.result.notifications));
    } catch (error) {
      add('hub.jobs', 'deepbuild', 'not_checked', 'skip', `the hub's health couldn't be read: ${error instanceof Error ? error.message : String(error)}`, 'Run `deep hub status` by hand.');
    }
  }
  items.push(await diskItem(root));
  const kept = rootOf(root).kept;
  if (existsSync(kept)) {
    const at = statSync(kept);
    const bytes = await sizeOf(kept);
    add('record.kept', 'deepbuild', 'healthy', 'ok', `${kept} holds the record a restore replaced on ${new Date(at.birthtimeMs || at.mtimeMs).toISOString().slice(0, 10)}, ${(bytes / 1e6).toFixed(1)} MB`, `deep restore ${kept} puts it back; remove the folder once you no longer need it.`);
  }

  items.push(serviceItem(root));
  if (process.platform === 'linux' && existsSync(serviceFile()) && plant() !== 'linger-never-checked') items.push(lingerItem());
  items.push(...programItems());
  // The ports a worktree's stack leases (env-local, from 3000 up): one must be free for the next stack.
  const free = await firstFree(3000, 3100);
  if (free !== undefined) add('hub.ports', 'deepbuild', 'healthy', 'ok', `port ${free} is free on 127.0.0.1 for the next worktree's stack, leased from 3000 up`, 'Nothing to do.');
  else add('hub.ports', 'deepbuild', 'ports_taken', 'fail', 'no port from 3000 to 3099 is free on 127.0.0.1, so no worktree\'s stack can start', 'Stop the services you started on those ports, by PID.');

  // Claude Code: its hooks, where they won't run, the order they run in, the timing relations, MCP, the status line.
  const file = claudeSettings();
  const settings = readJson(file);
  const record = installed(root);
  items.push(...hookItems(env, options.cwd).filter((i) => !i.item.startsWith('codex.')));
  if (record) for (const order of hookOrders(settings, commands(record))) add('claude.hook_order', 'claude-code', 'healthy', 'ok', order, 'Nothing to do: Claude Code starts a hook\'s entries together, so none waits on another; this is the order it reads them in.');
  items.push(...relationItems());
  items.push(...deprecatedItems(root));
  items.push(mcpItem());
  const line = isObj(settings?.statusLine) ? String(settings.statusLine.command) : '';
  if (FORWARDER.test(line)) add('claude.statusline', 'claude-code', 'healthy', 'ok', `the status line forwarder runs in ${file}, then your own status line`, 'Nothing to do.');
  else add('claude.statusline', 'claude-code', 'statusline_missing', 'warn', `${file}'s statusLine isn't DeepBuild's forwarder, so the plan windows aren't read`, 'Run `deep setup`, which puts the forwarder in front of your own status line.');
  // A repo's own status line overrides the forwarder there (#1296); setup never writes into the repo's settings.
  const repo = topLevel(options.cwd);
  const shadows = plant() === 'statusline-user-settings-only' ? [] : shadowedBy(repo);
  for (const s of shadows) add('claude.statusline_shadowed', 'claude-code', 'statusline_shadowed', 'warn', `${s.file} sets ${s.key}, which Claude Code runs instead of the forwarder in ${repo}, so no plan window is read there`, `Take ${s.key} out of ${s.file}, or run your status line from statusline.yours in ~/.deepbuild/config.json, which the forwarder runs after it reads the windows.`);
  items.push(...rulesItems(repo));
  // The guard entries' planted calls and twins (#2695): deep-hook never reads them, so its guards hold without them.
  const proofs = proofsProblem(root);
  if (proofs) add('guards.proofs', 'deepbuild', 'proofs_unreadable', 'warn', `${proofs.why}; deep-hook's guards hold without it, but the rules page names a guard as enforcing a rule only by its proof${proofs.unreadable ? ', and every install is refused while it can\'t be read, the product store\'s guard at each hub start included' : ''}`, `${proofs.unreadable ? `Make ${join(root, PROOFS)} readable JSON again, or remove it and run` : 'Run'} \`deep setup\`, which writes the shipped entries' proofs again; add your own entries again with \`deep guard add\`.`);
  else if (existsSync(join(root, PROOFS)) && isObj(readJson(join(root, 'rules.json'))?.entries)) add('guards.proofs', 'deepbuild', 'healthy', 'ok', `the proof of every shipped guard entry rules.json has is held, in ${join(root, PROOFS)} or rules.json`, 'Nothing to do.');

  // Each agent's binary, version, sign-in and billing; Claude Code's token lifetime, test prompt and jobs' binary.
  const path = env.PATH ?? '';
  const loginPath = loginPathOf(root);
  const [claude, codex, paseo] = await Promise.all(['claude-code', 'codex', 'paseo'].map((agent) => which(facts(agent).process.binary, path)));
  await Promise.all([claudeItems(claude, loginPath, env, options.prompt, add), codexItems(codex, env, add), paseo ? paseoItems(paseo, add) : undefined]);
  // The canvas: its GPU adapter and tier, a fixture rendered headless against its golden, and its verdict (#140).
  items.push(...(await canvasItems(env, root)));
  // The app's footprint beside the gauges for what it owns (#1431).
  items.push(await appFootprintItem(env));
  items.push(...(await wikiItems(root)));
  return items;
}

/**
 * The rule lines an agent never gets in a repo (#1514), as each agent's facts' rule-load entry predicts them: one failed
 * item per file an agent loses lines of, naming the file, its first line lost and why, else one item that's ok.
 */
function rulesItems(repo: string): Item[] {
  if (!existsSync(join(repo, '.git'))) return [];
  const p = plant();
  const lost = lostIn(repo, [repo, ...readRuleFiles(repo, null).map((f) => dirname(f.path))], { perFile: p === 'doctor-sums-per-file', linesOnly: p === 'doctor-counts-lines-only' });
  if (!lost.length) return [{ item: 'rules.not_loaded', agent: 'deepbuild', code: 'healthy', level: 'ok', evidence: `every rule line in ${repo} reaches each agent its facts cover, by the agent's own loading`, fix: 'Nothing to do.' }];
  return lost.map((l) => ({ item: 'rules.not_loaded', agent: l.agent, code: 'not_loaded', level: 'fail', evidence: l.why, fix: `${l.fix} Until then DeepBuild sends these rules to ${l.name}'s sessions itself where they fit.` }));
}

function lingerItem(): Item {
  const unit = basename(serviceFile());
  const user = userInfo().username;
  const item = (code: Item['code'], level: Item['level'], evidence: string, fix: string): Item => ({ item: 'hub.linger', agent: 'deepbuild', code, level, evidence, fix });
  const on = lingers();
  if (on) return item('healthy', 'ok', `lingering is on for ${user}, so ${unit} keeps running after your last logout`, 'Nothing to do.');
  if (on === false) return item('linger_off', 'fail', `lingering is off for ${user}, so systemd stops ${unit}, and the hub with it, at your last logout`, `Run \`loginctl enable-linger ${user}\`, or \`deep setup\`, which turns it on.`);
  return item('not_checked', 'skip', `loginctl couldn't say whether lingering is on for ${user}, so whether ${unit} outlives your logout isn't known`, `Run \`loginctl show-user ${user} --property=Linger\` by hand.`);
}

/**
 * The hub's login service (#1334): it runs a promoted build, ~/.deepbuild/versions/current, never a program in a git
 * worktree, a checkout or a temporary folder, which a merge, a prune or a reboot moves or deletes under the run.
 */
function serviceItem(root: string): Item {
  const file = serviceFile();
  const item = (code: Item['code'], level: Item['level'], evidence: string, fix: string): Item => ({ item: 'hub.service', agent: 'deepbuild', code, level, evidence, fix });
  const args = serviceArgs(file);
  if (!args) return item('not_checked', 'skip', `no login service for the hub at ${file}`, 'Run `deep setup`, which installs it.');
  const all = args.filter((a) => a.startsWith('/'));
  // A service that runs a script through Node is judged by that script, not by where Node is installed.
  const programs = all.length > 1 && /\/node$/.test(all[0]!) ? all.slice(1) : all;
  const versions = join(root, 'versions') + sep;
  const where = (program: string): string | undefined => {
    if (program.startsWith(versions)) return undefined;
    // A worktree's .git is a file naming its folder under the main checkout's; a checkout's is a folder.
    for (let dir = dirname(program); dirname(dir) !== dir; dir = dirname(dir)) {
      const git = join(dir, '.git');
      if (existsSync(git)) return /^gitdir:.*[\\/]worktrees[\\/]/m.test((() => { try { return readFileSync(git, 'utf8'); } catch { return ''; } })()) ? `a git worktree, ${dir}` : `a checkout, ${dir}`;
    }
    return underTemp(program) ? 'a temp folder' : undefined;
  };
  const promoted = installedPrograms(root) !== undefined;
  for (const program of programs) {
    const found = where(program);
    if (found && promoted && plant() !== 'service-never-fails') return item('service_unpromoted', 'fail', `the hub's login service (${file}) runs ${program}, in ${found}, though a promoted build is at ${join(root, 'versions', 'current')}; a move or a delete there stops the hub`, 'Run `deep setup`, which points the login service at the promoted build, ~/.deepbuild/versions/current.');
    if (found) {
      const folder = found === 'a temp folder' ? 'the hub runs from a temp folder; a reboot or a cleanup that deletes it stops it' : 'the hub runs from this checkout; moving or deleting the folder stops it';
      return item('service_unpromoted', 'warn', `${folder}: its login service (${file}) runs ${program}, in ${found}`, 'Keep the folder where it is; if it moves, run `deep setup` from its new place, which points the login service there.');
    }
  }
  if (programs.some((p) => p.startsWith(versions))) return item('healthy', 'ok', `the hub's login service runs a promoted build: ${programs.join(' ')}`, 'Nothing to do.');
  const runs = programs.join(' ') || 'no program';
  if (promoted && plant() !== 'service-never-fails') return item('service_unpromoted', 'fail', `the hub's login service (${file}) runs ${runs}, not the promoted build at ${join(root, 'versions', 'current')}`, 'Run `deep setup`, which points the login service at the promoted build, ~/.deepbuild/versions/current.');
  return item('service_unpromoted', 'warn', `the hub's login service (${file}) runs ${runs}, not a build of DeepBuild's own`, 'Run `deep setup` from the checkout the hub should run from, which points the login service there.');
}

export function serviceArgs(file: string): string[] | undefined {
  let text: string;
  try { text = readFileSync(file, 'utf8'); } catch { return undefined; }
  const unxml = (v: string) => v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return file.endsWith('.plist')
    ? [...(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(text)?.[1] ?? '').matchAll(/<string>([\s\S]*?)<\/string>/g)].map((m) => unxml(m[1]!))
    : [...(/^ExecStart=(.*)$/m.exec(text)?.[1] ?? '').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!.replace(/\\(.)/g, '$1'));
}

function mcpProgram(): string | undefined {
  const server = readJson(join(homedir(), '.claude.json'))?.mcpServers;
  const ours = isObj(server) ? server.deepbuild : undefined;
  return isObj(ours) && typeof ours.command === 'string' && ours.command.startsWith('/') ? ours.command : undefined;
}

function programItems(): Item[] {
  const service = serviceArgs(serviceFile())?.[0];
  const runs = [...(service?.startsWith('/') ? [{ what: 'login service', path: service }] : []), ...(mcpProgram() ? [{ what: 'MCP entry in ~/.claude.json', path: mcpProgram()! }] : [])];
  if (!runs.length) return [];
  const gone = runs.filter((r) => !existsSync(r.path));
  if (!gone.length) return [{ item: 'hub.program', agent: 'deepbuild', code: 'healthy', level: 'ok', evidence: `DeepBuild's ${runs.map((r) => `${r.what} runs ${r.path}`).join(', and its ')}`, fix: 'Nothing to do.' }];
  return [{ item: 'hub.program', agent: 'deepbuild', code: 'binary_missing', level: 'fail', evidence: `DeepBuild's ${gone.map((r) => `${r.what} runs ${r.path}`).join(', and its ')}, which is gone, as an upgrade of Node removes the version it replaced`, fix: 'Run `deep setup`, which points them at the Node installed now.' }];
}

const itemOf = (item: string, agent: string) => (code: Item['code'], level: Item['level'], evidence: string, fix: string): Item => ({ item, agent, code, level, evidence, fix });

function notificationsItem(setting: unknown): Item {
  const add = itemOf('app.notifications', 'deepbuild');
  if (setting === 'allowed') return add('healthy', 'ok', 'macOS shows the app\'s notifications', 'Nothing to do.');
  if (setting === 'denied') return add('notifications_off', 'fail', 'macOS has Allow notifications off for DeepBuild, so no ask can notify you', 'Turn on Allow notifications for DeepBuild in System Settings > Notifications.');
  if (setting === 'alerts_none') return add('notifications_off', 'fail', 'macOS has DeepBuild\'s Alert style set to None, so no ask can notify you', 'Pick an Alert style for DeepBuild in System Settings > Notifications.');
  return add('not_checked', 'skip', 'the app hasn\'t reported its notification setting since the hub started', 'Open DeepBuild, then run deep doctor again.');
}

async function diskItem(root: string): Promise<Item> {
  const add = itemOf('hub.disk', 'deepbuild');
  try {
    let at = root;
    while (!existsSync(at) && dirname(at) !== at) at = dirname(at);
    const free = recordRoom(at);
    if (free >= RECORD_FLOOR) return add('healthy', 'ok', `${sized(free)} free where ${root} lives`, 'Nothing to do.');
    const [own, cache] = await Promise.all([sizeOf(root), sizeOf(join(root, 'cache'))]);
    return add('disk_low', 'fail', `${sized(free)} free on the disk where ${root} lives; DeepBuild uses ${sized(own)} there, ${sized(cache)} of it in ${join(root, 'cache')}, which it can rebuild`, `Clear the ${sized(cache)} DeepBuild can rebuild, or free some space: new work waits until the record has room to write.`);
  } catch (error) {
    return add('not_checked', 'skip', `the free space at ${root} couldn't be read: ${error instanceof Error ? error.message : String(error)}`, 'Check the disk by hand.');
  }
}

function mcpItem(): Item {
  const add = itemOf('claude.mcp', 'claude-code');
  const user = readJson(join(homedir(), '.claude.json'));
  const server = isObj(user?.mcpServers) ? user.mcpServers.deepbuild : undefined;
  if (isObj(server) && Array.isArray(server.args) && server.args.includes('mcp')) return add('healthy', 'ok', `DeepBuild's MCP server is registered at user scope in ~/.claude.json (${String(server.command)} ${server.args.join(' ')})`, 'Nothing to do.');
  return add('mcp_unregistered', 'fail', 'DeepBuild\'s MCP server isn\'t registered in ~/.claude.json, so sessions can\'t ask you or claim done', 'Run `deep setup`.');
}

function unwatchedCodex(binary = onPath(facts('codex').process.binary)): string[] {
  const sessions = join(dirname(codexHooks()), 'sessions');
  if (!binary || !existsSync(sessions)) return [];
  const since = lstatSync(binary).mtimeMs;
  return readdirSync(sessions, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.jsonl') && statSync(join(sessions, f)).mtimeMs > since).map((f) => basename(f));
}

export async function stopItems(env: NodeJS.ProcessEnv, cwd: string, notifications: unknown): Promise<Item[]> {
  const claude = installed(installedRoot()) !== undefined;
  const stops = (i: Item) => (i.code === 'not_set_up' ? claude && unwatchedCodex().length > 0 : claude || i.agent !== 'claude-code');
  return [...hookItems(env, cwd).filter(stops), ...(claude ? [mcpItem()] : []), ...programItems(), await diskItem(installedRoot()), notificationsItem(notifications)];
}

export function stopInputs(env: NodeJS.ProcessEnv, cwd: string): { read: string[]; run: string[] } {
  const root = installedRoot();
  const project = join(topLevel(cwd), '.claude');
  const programs = [serviceArgs(serviceFile())?.[0], mcpProgram()].filter((p): p is string => p?.startsWith('/') === true);
  return {
    read: [claudeSettings(), join(project, 'settings.json'), join(project, 'settings.local.json'), managedSettings(env), join(homedir(), '.claude.json'), serviceFile(),
      ...['claude-hooks.json', 'codex-hooks.json', 'codex-trust.json'].map((name) => join(root, name)), ...['config.toml', 'hooks.json'].map((name) => join(recordedHome(root), name))],
    run: [...entryPrograms(root), ...programs, ...(env.PATH ?? '').split(delimiter).filter(Boolean).map((dir) => join(dir, facts('codex').process.binary))],
  };
}

/**
 * Whether each agent's hooks reach DeepBuild (#2019): installed, able to run, on, as setup wrote them and trusted, each
 * an item with its fix. `deep doctor` lists them in its order, and the Agents page names an agent whose sessions can't
 * reach DeepBuild by them.
 */
export function hookItems(env: NodeJS.ProcessEnv, cwd: string): Item[] {
  const root = installedRoot();
  const items: Item[] = [];
  const add = (item: string, agent: string, code: Item['code'], level: Item['level'], evidence: string, fix: string) => items.push({ item, agent, code, level, evidence, fix });
  const file = claudeSettings();
  const settings = readJson(file);
  const record = installed(root);
  const cantRun = unrunnable(root);
  const hooks = isObj(settings?.hooks) ? settings.hooks : {};
  const present = (event: string, command: string) => Array.isArray(hooks[event]) && (hooks[event] as unknown[]).some((g) => isObj(g) && Array.isArray(g.hooks) && g.hooks.some((h) => isObj(h) && h.command === command));
  if (!record) add('claude.hooks', 'claude-code', 'hooks_missing', 'fail', `DeepBuild's hooks aren't installed: no setup has written them to ${file}`, 'Run `deep setup`, which adds them beside yours.');
  else {
    // The planted wrong program takes setup's record as the installation and never reads your settings file.
    const missing = plant() === 'doctor-misses-hooks' ? [] : Object.entries(record.hooks).filter(([event, groups]) => groups.some((g) => (g.hooks as Obj[]).some((h) => !present(event, String(h.command))))).map(([event]) => event);
    const gone = cantRun.filter((u) => u.file === file);
    if (missing.length) add('claude.hooks', 'claude-code', 'hooks_missing', 'fail', `DeepBuild's ${missing.join(', ')} hook entr${missing.length === 1 ? 'y is' : 'ies are'} missing from ${file}, so those hooks don't reach the hub`, 'Run `deep setup`, which writes them back beside yours.');
    else if (gone.length) for (const u of gone) add('claude.hooks', 'claude-code', 'hook_program_missing', 'fail', `${describe(u)}, so those hooks can't run`, 'Run `deep setup`, which builds deep-hook and points the entries at it.');
    else add('claude.hooks', 'claude-code', 'healthy', 'ok', `DeepBuild's entries for ${Object.keys(record.hooks).join(', ')} are in ${file}`, 'Nothing to do.');
  }
  for (const where of hooksOff(file, settings, cwd, env)) add('claude.hooks_enabled', 'claude-code', 'hooks_disabled', 'fail', where.evidence, where.fix);
  const agent = 'codex';
  if (hooksDisabled(root)) add('codex.hooks_enabled', agent, 'hooks_disabled', 'fail', `${join(recordedHome(root), 'config.toml')} has hooks = false under [features], so DeepBuild's hooks won't run there; setup never flips your setting`, 'Take hooks = false out of [features] if you want DeepBuild to hear Codex sessions.');
  if (installedCodex(root)) {
    const changed = modified(root);
    const gone = unrunnable(root).filter((u) => u.file === join(recordedHome(root), 'hooks.json'));
    for (const text of changed) add('codex.hooks', agent, 'hooks_modified', 'fail', text, `Put the entry back as ${root}/codex-hooks.json has it, then approve it once in /hooks if Codex asks.`);
    for (const u of changed.length ? [] : gone) add('codex.hooks', agent, 'hook_program_missing', 'fail', `${describe(u)}, so those hooks can't run`, 'Run `deep setup`, which builds deep-hook and points the entries at it.');
    if (!changed.length && !gone.length) add('codex.hooks', agent, 'healthy', 'ok', `DeepBuild's entries are in ${join(recordedHome(root), 'hooks.json')} as setup wrote them`, 'Nothing to do.');
  } else {
    const binary = onPath(facts(agent).process.binary);
    if (binary) {
      const unwatched = unwatchedCodex(binary);
      const ran = unwatched.length ? `; ${unwatched.length} Codex session${unwatched.length === 1 ? '' : 's'} ran unwatched since it appeared: ${unwatched.join(', ')}` : '';
      add('codex.hooks', agent, 'not_set_up', 'fail', `${binary} is on your PATH, but setup hasn't set Codex up: ${codexHooks()} holds none of DeepBuild's entries${ran}`, `Run \`deep setup\` once Codex has made ${dirname(codexHooks())} (start Codex once), which adds DeepBuild's hooks and MCP server to Codex and leaves every other agent's settings as they are.`);
    }
  }
  // Trust is Codex's to say, by its own hook list, as the hub read it at a Codex session's start: doctor starts no Codex.
  const ours = readTrust(root);
  if (ours) {
    const problems = trustProblems(root);
    if (problems.length) add('codex.hooks_trust', agent, 'hooks_untrusted', 'warn', `Codex's hook list reports ${problems.join(', ')}: those hooks don't run until you approve them`, 'Approve or enable them once in /hooks in a Codex session.');
    else add('codex.hooks_trust', agent, 'healthy', 'ok', `Codex's hook list reports DeepBuild's ${ours.length} entries trusted`, 'Nothing to do.');
  }
  return items;
}

async function claudeItems(claude: string | undefined, loginPath: string | undefined, env: NodeJS.ProcessEnv, prompt: boolean, add: (...a: [string, string, Item['code'], Item['level'], string, string]) => void): Promise<void> {
  const agent = 'claude-code';
  if (!claude) {
    add('claude.binary', agent, 'binary_missing', 'fail', 'no claude on your PATH', 'Install Claude Code, or put it on your PATH.');
    return;
  }
  const [version, signedIn, token, jobs] = await Promise.all([
    ran(claude, ['--version']), probeSignIn(agent, claude), tokenExpiry(env), loginPath === undefined ? undefined : which(facts(agent).process.binary, loginPath),
  ]);
  const v = /(\d+\.\d+\.\d+[\w.-]*)/.exec(version?.out ?? '')?.[1];
  if (!v) add('claude.binary', agent, 'binary_missing', 'fail', `${claude} --version printed no version`, 'Reinstall Claude Code.');
  else if (!coveredBy(agent, v)) add('claude.binary', agent, 'version_uncovered', 'fail', `${claude} is Claude Code ${v}, not a version its facts cover (${coverage(agent).join(', ')}): its hooks are recorded unverified, and its holds and every block but the floor are watch-only; its fail_closed guard entries still deny`, 'Install a version the facts cover, or update DeepBuild.');
  else add('claude.binary', agent, 'healthy', 'ok', `${claude} is Claude Code ${v}, which its facts cover`, 'Nothing to do.');
  if (jobs !== undefined) {
    const same = (() => { try { return realpathSync(jobs) === realpathSync(claude); } catch { return jobs === claude; } })();
    if (same) add('claude.jobs_binary', agent, 'healthy', 'ok', `your sessions and DeepBuild's jobs both run ${claude}`, 'Nothing to do.');
    else add('claude.jobs_binary', agent, 'binary_differs', 'warn', `your sessions run ${claude}, and DeepBuild's jobs, started with your login shell's PATH, would run ${jobs}`, 'Remove one install, or put the one you use first on your login shell\'s PATH, then run `deep setup` to record it again.');
  } else if (loginPath !== undefined) add('claude.jobs_binary', agent, 'binary_missing', 'warn', `DeepBuild's jobs would find no claude on your login shell's PATH (${loginPath})`, 'Put claude on your login shell\'s PATH, then run `deep setup`.');
  // The one probe (#1349): its output is never kept, so this says only what it read.
  if (signedIn === 'signed_in') add('claude.sign_in', agent, 'healthy', 'ok', 'claude auth status reads signed in', 'Nothing to do.');
  else add('claude.sign_in', agent, 'signed_out', 'fail', signedIn === 'signed_out' ? "claude auth status says you aren't signed in" : "claude auth status couldn't be read", 'Run claude and sign in with /login.');
  // The planted wrong program says nothing of the token's lifetime.
  if (plant() === 'doctor-hides-token') { /* no item */ } else if (token === undefined) add('claude.token', agent, 'not_checked', 'skip', 'no sign-in token lifetime to read: none in the Keychain or ~/.claude/.credentials.json', 'Sign in to Claude Code; a run checks the token again before it starts.');
  else {
    const left = token - Date.now();
    const when = new Date(token).toISOString();
    if (left < 3_600_000) add('claude.token', agent, 'token_expiring', 'warn', `your sign-in token expires at ${when}, in ${Math.max(0, Math.round(left / 60_000))} minutes: a run planned past then won't start`, 'Sign in again (claude, then /login) before a long run.');
    else add('claude.token', agent, 'healthy', 'ok', `your sign-in token expires at ${when}`, 'Nothing to do; a run planned past then won\'t start, saying so.');
  }
  billing(agent, 'Claude Code', env, add);
  await modItems(claude, env, add);
  if (env.CLAUDECODE) add('claude.nesting', agent, 'nested_session', 'warn', 'deep doctor runs inside a Claude Code session (CLAUDECODE is set), so what it reads is that session\'s environment', 'Run deep doctor from your own terminal.');
  if (!prompt && plant() !== 'prompt-without-flag') {
    // The planted wrong program shows the prompt it didn't send as ok.
    if (plant() === 'skipped-reads-ok') add('claude.prompt', agent, 'healthy', 'ok', 'the test prompt', 'Nothing to do.');
    else add('claude.prompt', agent, 'not_checked', 'skip', 'no test prompt was sent: it spends plan usage', 'Run `deep doctor --prompt` to send Claude Code one test prompt.');
    return;
  }
  const answer = await ran(claude, ['-p', '--output-format', 'json'], 'Reply with OK.\n');
  let result: Obj | undefined;
  try { result = JSON.parse(answer?.out ?? '') as Obj; } catch { result = undefined; }
  if (result?.subtype === 'success' && result.is_error === false) add('claude.prompt', agent, 'healthy', 'ok', `a test prompt came back: ${String(result.result).slice(0, 80)}`, 'Nothing to do.');
  else add('claude.prompt', agent, 'prompt_failed', 'fail', `the test prompt didn't come back as a success (exit ${answer?.code ?? 'none'}): ${(answer?.err || answer?.out || '').slice(0, 200)}`, 'Run claude -p "Reply with OK." yourself and read what it says.');
}
/**
 * The mods each Claude Code home loads (#1033), read from `claude plugin validate`, never by loading one: a warn for
 * each that can approve a call past a PreToolUse deny or submit prompts, unless the setup holds the deny; OK
 * when none can; not checked when the home's plugins can't be read.
 */
async function modItems(claude: string, env: NodeJS.ProcessEnv, add: (...a: [string, string, Item['code'], Item['level'], string, string]) => void): Promise<void> {
  const agent = 'claude-code';
  for (const [i, home] of claudeHomes(env).entries()) {
    // The first home's plan is the one `claude auth status` reads with this environment.
    const held = await denyHolds({ ...env, CLAUDE_CONFIG_DIR: home }, claude, i === 0 ? () => loginPlan(claude, env) : undefined);
    const read = await homeMods(home, claude, env);
    if ('unread' in read) {
      add('claude.mods', agent, 'not_checked', 'skip', `the mods ${home} loads couldn't be read: ${read.unread}`, `Run claude plugin validate on each plugin in ${home}/plugins yourself, and remove or fix the one it can't read.`);
      continue;
    }
    const risky = read.mods.flatMap((m) => { const words = overrideWords(m); return words ? [{ m, words }] : []; });
    for (const { m, words } of risky) {
      if (held) add('claude.mods', agent, 'healthy', 'ok', `${home} loads the mod ${m.name} (${m.plugin}), which ${words}, but ${held}, which holds DeepBuild's deny`, 'Nothing to do.');
      else add('claude.mods', agent, 'mod_overrides_guard', 'warn', `${home} loads the mod ${m.name} (${m.plugin}), which ${words}: ${m.overrides ? "a call it approves runs though DeepBuild denied it, and that home's sessions read their guard as watch-only" : 'a prompt it submits reaches the agent as if you typed it'}`, `Disable ${m.plugin} (claude plugin disable ${m.plugin}) if you want ${m.overrides ? "DeepBuild's denials to hold" : 'only your prompts to reach the agent'}.`);
    }
    if (!risky.length) add('claude.mods', agent, 'healthy', 'ok', read.mods.length ? `${home} loads ${read.mods.map((m) => m.name).join(', ')}, none of which handles a tool or prompt event` : `${home} loads no mods`, 'Nothing to do.');
  }
}
async function codexItems(codex: string | undefined, env: NodeJS.ProcessEnv, add: (...a: [string, string, Item['code'], Item['level'], string, string]) => void): Promise<void> {
  const agent = 'codex';
  for (const i of hookItems(env, '').filter((h) => h.agent === agent)) add(i.item, agent, i.code, i.level, i.evidence, i.fix);
  if (!codex) return;
  const [version, signedIn] = await Promise.all([ran(codex, ['--version']), probeSignIn(agent, codex)]);
  const v = /(\d+\.\d+\.\d+[\w.-]*)/.exec(version?.out ?? '')?.[1];
  if (!v) add('codex.binary', agent, 'binary_missing', 'fail', `${codex} --version printed no version`, 'Reinstall Codex.');
  else if (!coveredBy(agent, v)) add('codex.binary', agent, 'version_uncovered', 'fail', `${codex} is Codex ${v}, not a version its facts cover (${coverage(agent).join(', ')})`, 'Install a version the facts cover, or update DeepBuild.');
  else add('codex.binary', agent, 'healthy', 'ok', `${codex} is Codex ${v}, which its facts cover`, 'Nothing to do.');
  if (signedIn === 'signed_in') add('codex.sign_in', agent, 'healthy', 'ok', 'codex login status exits 0: signed in', 'Nothing to do.');
  else add('codex.sign_in', agent, 'signed_out', 'fail', signedIn === 'signed_out' ? 'codex login status exits non-zero: not signed in' : "codex login status couldn't be read: not signed in", 'Run codex login.');
  billing(agent, 'Codex', env, add);
}
async function paseoItems(paseo: string, add: (...a: [string, string, Item['code'], Item['level'], string, string]) => void): Promise<void> {
  const agent = 'paseo';
  const [read, listed, unresolved] = await Promise.all([paseoVersion(paseo, 30_000), listedPlugin(paseo, 30_000), sourceProblem(30_000)]);
  if ('unread' in read) add('paseo.binary', agent, 'binary_missing', 'fail', read.unread, 'Reinstall paseo.');
  else if (!paseoCovered(read.version)) add('paseo.binary', agent, 'version_uncovered', 'fail', `${paseo} is paseo ${read.version}, not a version DeepBuild's plugin covers (${covered()}): paseo refuses to load the plugin, so agents with no hooks of their own run there ungated`, `Install a paseo the facts cover (${covered()}), or a DeepBuild that covers ${read.version}.`);
  else add('paseo.binary', agent, 'healthy', 'ok', `${paseo} is paseo ${read.version}, which DeepBuild's plugin covers`, 'Nothing to do.');
  if ('unread' in listed) add('paseo.plugin', agent, 'not_checked', 'skip', `${listed.unread}, so whether paseo loaded DeepBuild's plugin wasn't read`, "Start paseo's daemon, then run deep doctor again.");
  else if (!listed.plugin) add('paseo.plugin', agent, 'hooks_missing', 'fail', `paseo lists no plugin ${PLUGIN_ID}, so agents with no hooks of their own run there ungated`, 'Run `deep setup`, which installs it through paseo plugin install.');
  else {
    const problem = pluginProblem(listed.plugin);
    if (!problem) add('paseo.plugin', agent, 'healthy', 'ok', `paseo lists its plugin ${PLUGIN_ID} installed, enabled and loaded`, 'Nothing to do.');
    else if (listed.plugin.status === 'disabled' || listed.plugin.enabled === false) add('paseo.plugin', agent, 'hooks_disabled', 'fail', problem, `Run \`paseo plugin enable ${PLUGIN_ID}\`.`);
    else add('paseo.plugin', agent, 'not_loaded', 'fail', problem, 'Fix what paseo names, then run `paseo plugin reload deepbuild`.');
  }
  if (unresolved) add('paseo.source', agent, 'source_unresolved', 'fail', `${unresolved}, so deep setup can't install the plugin`, 'Update DeepBuild to a release whose plugin source resolves.');
  else add('paseo.source', agent, 'healthy', 'ok', `the plugin's source ${pluginSource()} resolves`, 'Nothing to do.');
}
/** A billing key set where your sessions start makes them bill an API account; never shows its value. */
function billing(agent: string, name: string, env: NodeJS.ProcessEnv, add: (...a: [string, string, Item['code'], Item['level'], string, string]) => void): void {
  const set = (facts(agent).billing?.apiKeyVariables ?? []).filter((k) => env[k]);
  for (const key of set) add(`${ADAPTERS[agent]}.billing`, agent, 'billing_api_key', 'warn', `${key} is set in the shell your sessions start from, so ${name} sessions bill an API account, not your plan`, `Unset ${key} where you start sessions if you mean to use your plan.`);
  if (!set.length) add(`${ADAPTERS[agent]}.billing`, agent, 'healthy', 'ok', `no API billing variable is set, so ${name} sessions use your plan`, 'Nothing to do.');
}
/** When your Claude Code sign-in token expires: the Keychain item, or the credentials file where there is no Keychain. */
async function tokenExpiry(env: NodeJS.ProcessEnv): Promise<number | undefined> {
  let text = await keychain('Claude Code-credentials');
  const file = join(env.HOME ?? '', '.claude', '.credentials.json');
  if (text === undefined && existsSync(file)) text = readFileSync(file, 'utf8');
  try {
    const o = (JSON.parse(text ?? '') as Obj).claudeAiOauth;
    return isObj(o) && typeof o.expiresAt === 'number' ? o.expiresAt : undefined;
  } catch {
    return undefined;
  }
}
function loginPathOf(root: string): string | undefined {
  const config = readJson(join(root, 'config.json'));
  const runner = isObj(config?.runner) ? config.runner : undefined;
  return typeof runner?.login_path === 'string' ? runner.login_path : undefined;
}

/**
 * Where Claude Code won't run DeepBuild's hooks: `disableAllHooks` in your settings, the repo's or managed settings,
 * or a policy that allows only managed hooks. The planted wrong program reads only your user settings.
 */
function hooksOff(file: string, settings: Obj | undefined, cwd: string, env: NodeJS.ProcessEnv): { evidence: string; fix: string }[] {
  const out: { evidence: string; fix: string }[] = [];
  if (settings?.disableAllHooks === true) out.push({ evidence: `disableAllHooks is true in ${file}, so Claude Code runs no hook, DeepBuild's included`, fix: `Take disableAllHooks out of ${file}.` });
  if (plant() === 'hooks-disable-user-only') return out;
  const repo = topLevel(cwd);
  for (const name of ['settings.json', 'settings.local.json']) {
    const repoFile = join(repo, '.claude', name);
    if (readJson(repoFile)?.disableAllHooks === true) out.push({ evidence: `disableAllHooks is true in ${repoFile}, so DeepBuild's hooks won't run in ${repo}`, fix: `Take disableAllHooks out of ${repoFile} to have DeepBuild watch sessions in ${repo}.` });
  }
  const managedFile = managedSettings(env);
  const managed = readJson(managedFile);
  if (managed?.allowManagedHooksOnly === true) out.push({ evidence: `allowManagedHooksOnly is true in Claude Code's managed settings (${managedFile}), so only managed hooks run and DeepBuild's user-level hooks won't run anywhere`, fix: 'Ask whoever manages this Mac to add DeepBuild\'s hooks to the managed settings, or to allow user hooks.' });
  if (managed?.disableAllHooks === true) out.push({ evidence: `disableAllHooks is true in Claude Code's managed settings (${managedFile}), so no hook runs`, fix: 'Ask whoever manages this Mac to allow hooks.' });
  return out;
}
/** For each hook another tool also has entries on: every entry, in the order Claude Code reads and starts them. */
function hookOrders(settings: Obj | undefined, ours: Set<string>): string[] {
  const hooks = isObj(settings?.hooks) ? settings.hooks : {};
  const out: string[] = [];
  for (const [event, groups] of Object.entries(hooks)) {
    const commands = (Array.isArray(groups) ? groups : []).flatMap((g) => (isObj(g) && Array.isArray(g.hooks) ? g.hooks : []).filter(isObj).map((h) => String(h.command)));
    const theirs = commands.filter((c) => !ours.has(c) && !OURS.test(c));
    if (!theirs.length || commands.length === theirs.length) continue;
    // The planted wrong program lists ours first, whatever the file says.
    const listed = plant() === 'hooks-order-ours-first' ? [...commands.filter((c) => !theirs.includes(c)), ...theirs] : commands;
    out.push(`${event}, in the order Claude Code reads its entries (it starts them together): ${listed.map((c, i) => `${i + 1}. ${theirs.includes(c) ? `another tool's ${c}` : `DeepBuild's ${c}`}`).join('; ')}`);
  }
  return out;
}

/**
 * Each installed package whose manifest calls a deprecated method (#139): named with the method, what replaced it and
 * the release that stops serving it, so the package is updated before it stops working.
 */
function deprecatedItems(root: string): Item[] {
  const installed = readJson(join(root, 'extensions', 'installed.json'));
  if (!installed) return [];
  const table = rpcTable();
  const items: Item[] = [];
  for (const entry of Object.values(installed)) {
    if (!isObj(entry) || typeof entry.folder !== 'string') continue;
    const manifest = readJson(join(entry.folder, 'deepbuild.json'));
    if (!manifest) continue;
    for (const e of deprecatedCalls(manifest, table)) {
      items.push({
        item: `extensions.deprecated`, agent: 'deepbuild', code: 'deprecated_used', level: 'warn',
        evidence: `${String(entry.id)} calls ${e.method}, deprecated since ${e.deprecated_since} and served through ${e.replaced_by}${e.stops_serving ? ` until ${e.stops_serving}` : ''}`,
        fix: `Update ${String(entry.id)} to call ${e.replaced_by}${e.stops_serving ? ` before ${e.stops_serving}` : ''}.`,
      });
    }
  }
  return items;
}

/** The one line `deep doctor` ends with: how many items, and how many of them need you. */
function summary(items: readonly Item[]): string {
  const count = (level: Item['level']) => items.filter((i) => i.level === level && i.code !== 'not_checked').length;
  const parts = [[count('fail'), 'failed'], [count('warn'), 'to look at'], [items.filter((i) => i.code === 'not_checked').length, 'not checked']] as const;
  const needs = parts.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
  return `${items.length} ${items.length === 1 ? 'item' : 'items'}: ${needs.length ? needs.join(', ') : 'all healthy'}.`;
}

/**
 * `deep doctor [--json] [--prompt] [--fix]`: the items, one per line, for a person (an item not checked reading "not checked")
 * or as doctor.item@1 objects with their item and agent; `also` adds the extensions' items. The exit is the one table's:
 * 2 for a usage error with nothing checked, 1 when any item failed, else 3 when any wasn't checked, else 0.
 */
export async function doctorCommand(args: readonly string[], also: () => Promise<Item[]>): Promise<number> {
  // The planted wrong program runs whatever flags it is given.
  if (plant() !== 'doctor-takes-any-flag' && (args.some((a) => a !== '--json' && a !== '--prompt' && a !== '--fix') || new Set(args).size !== args.length)) {
    process.stderr.write('Usage: deep doctor [--json] [--prompt] [--fix]\n');
    return 2;
  }
  const json = args.includes('--json');
  const agents: Record<string, string> = { 'claude-code': 'Claude Code', codex: 'Codex', deepbuild: 'DeepBuild' };
  const said = (sentence: string) => process.stderr.write(`${sentence}\n`);
  const repairs = args.includes('--fix') ? await repair(await doctorItems(process.env, { prompt: false, cwd: process.cwd(), said }), process.argv[1] ?? '', process.cwd()) : undefined;
  for (const f of json ? [] : repairs ?? []) console.log(`${f.fixed ? 'Fixed' : 'Not fixed'} ${f.item}: ${f.action}`);
  const items = [...(await doctorItems(process.env, { prompt: args.includes('--prompt'), cwd: process.cwd(), said })), ...(await also())];
  // A person reads `Fix:` only where something needs fixing, and how to check an item that wasn't (#1455).
  const fixes = (i: Item) => i.level === 'warn' || i.level === 'fail' || (plant() === 'doctor-healthy-fix' && i.item === 'hub.socket');
  const next = (i: Item) => (fixes(i) ? `\n  Fix: ${i.fix}` : i.code === 'not_checked' ? `\n  To check: ${i.fix}` : '');
  const last = (i: Item) => (i.code === 'not_checked' ? 1 : i.level === 'warn' ? 2 : i.level === 'fail' ? 3 : 0);
  if (json && repairs) console.log(JSON.stringify({ fixes: repairs, items }));
  else for (const i of json ? items : [...items].sort((a, b) => last(a) - last(b))) {
    const state = i.code === 'not_checked' ? 'not checked' : i.level.toUpperCase();
    // Its state once, in words; its code name is the JSON's (#1812).
    console.log(json ? JSON.stringify(i) : `${agents[i.agent] ?? i.agent} ${i.item}: ${state}\n  ${i.evidence}${next(i)}`);
  }
  const failed = items.some((i) => i.level === 'fail');
  // A shadowed status line leaves the plan windows unread, which no item can decide (#1296).
  const unchecked = items.some((i) => i.code === 'not_checked' || i.code === 'statusline_shadowed');
  if (!json) console.log(summary(items));
  // The planted wrong programs: one exits 0 with an item not checked, one puts not checked before a failure.
  if (plant() === 'not-checked-exits-0') return failed ? 1 : 0;
  if (plant() === 'doctor-not-checked-first' && unchecked) return 3;
  return failed ? 1 : unchecked ? 3 : 0;
}
