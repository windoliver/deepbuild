// `deep install <folder>` (#351): shows the package's source and permissions first, read from its manifest as data,
// then asks the hub to install it as the cli role. The install counts only once the OS confirms you, which the hub
// asks for, naming the package; the installer's own refusals (a digest, a signature, a conflict...) come back named.
// `--trust-key` trusts the publisher key the package names first, in the same confirmation: an update signed by
// another key than the one trusted for the package installs only that way.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { call, callAsYou } from './client.js';
import { deprecatedCalls } from './contracts.js';
import { libraryHosts } from './libraries.js';
import { readPack } from './packs.js';
import { hubControl } from './paths.js';
import { typed, visible } from './visible.js';

const USAGE = 'Usage: deep install [--trust-key] <package folder>';
const LOOK_MS = 2000;

interface Manifest {
  id?: string; version?: string; digest?: string; publisher_key?: string; access?: { words?: string[] }; notices?: string[]; actions?: string[];
  checks?: string[]; provides?: { interface: string }[]; uses?: { interface: string }[]; replaces?: string[]; conflicts?: string[]; kernel?: string[];
  calls?: string[]; sources?: { name?: string; variant?: string; host?: string }[];
}

function permissions(m: Manifest): string[] {
  const asked = Object.entries({
    access: m.access?.words, notices: m.notices, actions: m.actions, 'check kinds': m.checks, provides: m.provides?.map((p) => p.interface), uses: m.uses?.map((u) => u.interface),
    replaces: m.replaces, 'conflicts with': m.conflicts, 'runs on': m.kernel, hosts: libraryHosts(m),
  }).flatMap(([kind, values]) => (values?.length ? [`  ${kind}: ${values.join(', ')}`] : []));
  return asked.length ? ['Permissions:', ...asked] : ['Permissions: none'];
}

interface Listed { ask: string; kind: string; session: string; closed_at: number | null; question: string }

async function sayWhatWaits(id: string, version: string, over: AbortSignal): Promise<void> {
  const { path: socket, token } = hubControl();
  const read = async (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const reply = await call(socket, token, method, params, undefined, over);
    if ('error' in reply) throw Error(reply.error.remediation);
    return reply.result;
  };
  for (;;) {
    await sleep(LOOK_MS, undefined, { signal: over });
    let list = await read('inbox.read', {});
    const asks = list.asks as Listed[];
    while (typeof list.next === 'string' && asks.at(-1)?.closed_at === null) {
      list = await read('inbox.read', { page: list.next });
      asks.push(...(list.asks as Listed[]));
    }
    const [found, ...others] = asks.filter((a) => a.closed_at === null && a.kind === 'authority' && a.session === '' && a.question.startsWith(`Install ${id} ${version}? It no longer provides `));
    if (!found || others.length) continue;
    const yes = ((await read('ask.card', { ask: found.ask })).options as { id: string; decision: string }[]).find((o) => o.decision === 'allow');
    over.throwIfAborted();
    if (yes) process.stderr.write(`Waiting for you: ${visible(found.question)} Answer with \`deep inbox answer ${found.ask} ${typed(yes.id)}\`.\n`);
    return;
  }
}

/** `deep install [--trust-key] <folder>`: exit 0 installed, 2 a usage error, 3 not decided, 1 refused. */
export async function installCommand(args: readonly string[], setUp: () => Promise<number> = async () => 0): Promise<number> {
  const trustKey = args[0] === '--trust-key';
  const folders = trustKey ? args.slice(1) : args;
  if (folders.length !== 1 || folders[0]!.startsWith('-')) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const from = resolve(folders[0]!);
  if (!existsSync(join(from, 'deepbuild.json')) && existsSync(join(from, 'pack.json'))) {
    try {
      const pack = readPack(from);
      const stopped = await setUp();
      if (stopped) return stopped;
      process.stdout.write(`Source: ${from}\n  ${pack.ref}, digest ${pack.digest}\n  Assets fetch only on first use after an authority ask or your standing rule.\n`);
      const result = await callAsYou('extension.install', { from, digest: pack.digest });
      if (typeof result === 'number') return result;
      if (result.status !== 'installed') { process.stderr.write(`deep install: ${String(result.reason ?? JSON.stringify(result))}\n`); return 1; }
      process.stdout.write(`Installed ${pack.ref}\n`);
      return 0;
    } catch (e) { process.stderr.write(`deep install: ${e instanceof Error ? e.message : String(e)}\n`); return 1; }
  }
  let m: Manifest;
  try {
    m = JSON.parse(readFileSync(join(from, 'deepbuild.json'), 'utf8')) as Manifest;
  } catch (error) {
    process.stderr.write(`deep install: ${from} has no readable deepbuild.json (${error instanceof Error ? error.message : String(error)})\n`);
    return 2;
  }
  const stopped = await setUp();
  if (stopped) return stopped;
  process.stdout.write([
    `Source: ${from}`,
    `  ${m.id}@${m.version}, digest ${m.digest}, ${m.publisher_key ? `signed by ${m.publisher_key}` : 'unsigned'}`,
    ...permissions(m),
    // The install check names each deprecated method the manifest calls, served through its adapter until it stops (#139).
    ...deprecatedCalls(m).map((e) => `  deprecated: ${m.id} calls ${e.method}, deprecated since ${e.deprecated_since}; it is served through ${e.replaced_by}${e.stops_serving ? ` until ${e.stops_serving}` : ''}, so call ${e.replaced_by}`),
    '',
  ].join('\n'));
  const over = new AbortController();
  void sayWhatWaits(String(m.id), String(m.version), over.signal).catch(() => undefined);
  const result = await callAsYou('extension.install', { from, ...(trustKey ? { trust_key: true } : {}) }).finally(() => over.abort());
  if (typeof result === 'number') return result;
  process.stdout.write(`Installed ${String(result.id)}@${String(result.version)}\n`);
  if (typeof result.not_loaded === 'string') {
    process.stderr.write(`It is not loaded: ${result.not_loaded}\n`);
    return 1;
  }
  return 0;
}
