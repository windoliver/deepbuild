// `deep library on | off | rule`, `deep pack rule`, `deep job rule | export | import` and `deep person invite | revoke`:
// each is one call the hub takes only from your own terminal, most once the OS confirms you (#1731, #1820, #1922,
// #1910, #1338); run inside an agent's process tree, it changes nothing. A library ships off, so `deep library on` is
// what puts it in deep_kinds' asset search, and `deep person invite` prints the one-time invite `deep join` takes.
import { resolve } from 'node:path';
import { callAsYou } from './client.js';

type Obj = Record<string, unknown>;
/** One call, and the line that says what it did. */
interface Call { method: string; params: Obj; done(result: Obj): string }

const USAGE: Record<string, string> = {
  library: 'Usage: deep library on <library>\n       deep library off <library>\n       deep library rule <library> <license>...',
  pack: 'Usage: deep pack rule <owner/name> <license>...',
  job: 'Usage: deep job rule <tool@version> <usd>\n       deep job export <folder>\n       deep job import <folder>',
  pair: 'Usage: deep pair, at the host\'s own console',
  person: "Usage: deep person invite <login> --address <host>:<port>, in a clone of the project's repo\n       deep person revoke <login>",
  gateway: 'Usage: deep gateway pair read_only|propose|work_run\n       deep gateway revoke <token_id>',
};

const exported = (r: Obj): string => `Exported ${String(r.outputs)} job outputs and ${String(r.qualified)} qualification runs to ${String(r.folder)}; deep job import ${String(r.folder)} takes them on another machine.`;
function imported(r: Obj): string {
  const refused = Array.isArray(r.refused) ? r.refused.map(String) : [];
  const notices = Array.isArray(r.notices) ? r.notices as { tool: string; held: { triple: string | null }; rerun: { triple: string | null } }[] : [];
  return [
    `Took ${String(r.taken)} job outputs and ${String(r.records)} qualification runs from ${String(r.folder)}; ${String(r.differed)} differed from what this hub holds and weren't swapped in, ${refused.length} refused.`,
    ...notices.map((n) => `Notice: ${n.tool}'s output on ${n.rerun.triple ?? 'another machine'} differs from the one held from ${n.held.triple ?? 'this hub'}; the held bytes stay.`),
    ...refused.map((x) => `Refused: ${x}`),
  ].join('\n');
}

/** The call a command line makes, or undefined when it is none of its command's forms: a flag is never read as a name. */
function parsed([command, verb, name, ...rest]: readonly string[]): Call | undefined {
  if (command === 'pair') return verb === undefined ? { method: 'device.code', params: {}, done: (r) => `A one-time code that pairs one device, good for 5 minutes:\n${String(r.code)}` } : undefined;
  if (!name || name.startsWith('-')) return undefined;
  const licenses = rest.length > 0 && rest.every((arg) => !arg.startsWith('-'));
  if (command === 'library' && (verb === 'on' || verb === 'off') && !rest.length) return { method: `library.${verb}`, params: { library: name }, done: () => `Turned ${name} ${verb}.` };
  if (command === 'library' && verb === 'rule' && licenses) return { method: 'library.rule', params: { library: name, licenses: rest }, done: () => `${name} fetches under ${rest.join(', ')} with no ask.` };
  if (command === 'pack' && verb === 'rule' && licenses) return { method: 'pack.rule', params: { pack: name, licenses: rest }, done: () => `${name} fetches its assets under ${rest.join(', ')} with no ask.` };
  if (command === 'job' && verb === 'rule' && rest.length === 1 && /^\d+(?:\.\d+)?$/.test(rest[0]!)) return { method: 'job.rule', params: { tool: name, usd: Number(rest[0]) }, done: () => `${name} runs at up to $${rest[0]} a run with no ask.` };
  if (command === 'job' && (verb === 'export' || verb === 'import') && !rest.length) return { method: `job.${verb}`, params: { folder: resolve(name) }, done: verb === 'export' ? exported : imported };
  if (command === 'person' && verb === 'invite' && rest.length === 2 && rest[0] === '--address') {
    return { method: 'person.invite', params: { person: name, repo: process.cwd(), address: rest[1] }, done: (r) => `Invited ${name}. They run deep join <repo link> --invite with this, in a clone of the repo, within 24 hours:\n${String(r.invite)}` };
  }
  if (command === 'gateway' && verb === 'pair' && !rest.length) return { method: 'mcp.pair', params: { scope: name }, done: (r) => `Paired a ${name} token. The outside agent posts this one-time code to the gateway's /pair within 10 minutes:\n${String(r.code)}` };
  if (command === 'gateway' && verb === 'revoke' && !rest.length) return { method: 'mcp.revoke', params: { token_id: name }, done: (r) => `Revoked gateway token ${String(r.token_id)}; its next call is refused.` };
  if (command === 'person' && verb === 'revoke' && !rest.length) return { method: 'person.revoke', params: { person: name }, done: (r) => `Revoked ${String(r.revoked)} of ${name}'s credentials and invites.` };
  return undefined;
}

/** Exit 0 done, 2 usage or a name the hub doesn't hold, 3 not decided: not confirmed, an agent's command, or no hub. */
export async function confirmedCommand(args: readonly string[]): Promise<number> {
  const asked = parsed(args);
  if (!asked) {
    process.stderr.write(`${USAGE[args[0]!]}\n`);
    return 2;
  }
  const result = await callAsYou(asked.method, asked.params);
  if (typeof result === 'number') return result;
  process.stdout.write(`${asked.done(result)}\n`);
  return 0;
}
