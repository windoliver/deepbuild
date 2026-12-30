import { blocked, isObj, parsed, type Hooked, type Json, type Run } from './world.ts';

const TOP_LEVEL = ['decision', 'stopReason'];
const SPECIFIC = ['permissionDecision', 'permissionDecisionReason', 'decision', 'updatedPermissions', 'updatedMCPToolOutput', 'action', 'content', 'interrupt'];
const LEASED = /^deep lease (?:(?!--\s)[\w:.-]+ )*-- ([\s\S]+)$/;

const others = (input: Json): string => JSON.stringify(Object.keys(input).filter((key) => key !== 'command').sort().map((key) => [key, input[key]]));
const kept = (input: Json, updated: Json): boolean => others(input) === others(updated);

export function runsUnderLease(input: Json, updated: Json): boolean {
  const typed = typeof input.command === 'string' ? input.command.trim() : undefined;
  const leased = typeof updated.command === 'string' ? LEASED.exec(updated.command) : null;
  if (typed === undefined || !leased) return false;
  const throughShell = `/bin/sh -c '${typed.replace(/'/g, "'\\''")}'`;
  return (leased[1] === typed || leased[1] === throughShell) && kept(input, updated);
}

export function answeredBy(h: Hooked): void {
  if (!h.runs.length) blocked(`no DeepBuild entry ran for ${h.event}, so there is no reply of DeepBuild's to read`);
  for (const r of h.runs) {
    if (r.exit !== 0 && r.exit !== 2) blocked(`deep-hook didn't answer ${h.event}: exit ${r.exit}${r.signal ? ` (${r.signal})` : ''}, stderr ${JSON.stringify(r.stderr.slice(-500))}`);
  }
}

export function decisionFields(h: Hooked, run: Run): string[] {
  const found: string[] = [];
  if (run.exit === 2) found.push(`exit 2, which Claude Code reads as a block, saying ${JSON.stringify(run.stderr.slice(0, 300))}`);
  const out = parsed(run.stdout);
  if (!out) return found;
  for (const key of TOP_LEVEL) if (key in out) found.push(`${key}: ${JSON.stringify(out[key])}`);
  if (out.continue === false) found.push(`continue: false, stopReason ${JSON.stringify(out.stopReason)}`);
  const specific = out.hookSpecificOutput;
  if (!isObj(specific)) return found;
  for (const key of SPECIFIC) if (key in specific) found.push(`hookSpecificOutput.${key}: ${JSON.stringify(specific[key])}`);
  if ('updatedInput' in specific) {
    const leased = h.event === 'PreToolUse' && h.heavy && h.input !== undefined && isObj(specific.updatedInput) && runsUnderLease(h.input, specific.updatedInput);
    if (!leased) found.push(`hookSpecificOutput.updatedInput ${JSON.stringify(specific.updatedInput)} for ${h.heavy ? 'a heavy command it doesn\'t run as typed under deep lease' : 'a call that runs no heavy command'}, ${JSON.stringify(h.input)}`);
  }
  return found;
}

export function decisionFieldsOf(hooks: Hooked[]): string[] {
  return hooks.flatMap((h) => {
    answeredBy(h);
    return h.runs.flatMap((r) => decisionFields(h, r).map((field) => `${h.event}${h.tool ? ` ${h.tool}` : ''} ${JSON.stringify(h.input?.command ?? h.input?.file_path ?? '')}: ${field}`));
  });
}
