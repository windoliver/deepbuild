export interface Pr { owner: string; repo: string; number: number }
export function parsePrUrl(url: string): Pr | undefined {
  const m = /^https:\/\/[^/]+\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/.exec(url);
  return m ? { owner: m[1]!, repo: m[2]!, number: Number(m[3]) } : undefined;
}
export function prUrlIn(text: string): string | undefined {
  return /https:\/\/[^/\s]+\/[^/\s]+\/[^/\s]+\/pull\/\d+/.exec(text)?.[0];
}
export const isPrCreate = (command: string): boolean => isPrCommand(command, 'create');
export const isPrEdit = (command: string): boolean => isPrCommand(command, 'edit');
function isPrCommand(command: string, verb: 'create' | 'edit'): boolean {
  const cmd = command.trimEnd();
  if (!new RegExp(`^\\s*gh\\s+pr\\s+${verb}\\b`).test(cmd)) return false;
  const HEREDOC = /^<<(-?)[ \t]*(["']?)(\w+)\2(?=[ \t\n;&|<>()]|$)/;
  const EXPANDS = /(?:^|[^\\])(?:\\\\)*(?:[$`]|\\\n)/;
  const bodyEnd = (from: number, tag: string, dash: boolean, quoted: boolean): number | undefined => {
    for (let at = from + 1; at <= cmd.length;) {
      const nl = cmd.indexOf('\n', at);
      const line = cmd.slice(at, nl < 0 ? cmd.length : nl);
      const bare = dash ? line.replace(/^\t+/, '') : line;
      if (bare.startsWith(tag) && /^[ \t]*\)/.test(bare.slice(tag.length))) return undefined;
      if (bare === tag) return quoted || !EXPANDS.test(cmd.slice(from + 1, at)) ? (nl < 0 ? cmd.length : nl + 1) : undefined;
      if (nl < 0) return undefined;
      at = nl + 1;
    }
    return undefined;
  };
  let quote: '"' | "'" | undefined;
  let pending: { tag: string; dash: boolean; quoted: boolean } | undefined;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i]!;
    if (quote === "'") { if (c === "'") quote = undefined; continue; }
    if (c === '\\') { i++; continue; }
    if (c === '`') return false;
    if (c === '$' && cmd[i + 1] === '(') {
      const m = /^\$\([ \t]*cat[ \t]+<<(-?)[ \t]*(["']?)(\w+)\2[ \t]*\n/.exec(cmd.slice(i));
      if (!m) return false;
      const end = bodyEnd(i + m[0].length - 1, m[3]!, m[1] === '-', m[2] !== '');
      if (end === undefined) return false;
      const close = /^[ \t]*\)/.exec(cmd.slice(end));
      if (!close) return false;
      i = end + close[0].length - 1;
      continue;
    }
    if (quote === '"') { if (c === '"') quote = undefined; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '#' && /\s/.test(cmd[i - 1]!)) return false;
    else if (c === '$' && cmd[i + 1] === "'") return false;
    else if (c === '<' && cmd[i + 1] === '<') {
      const m = HEREDOC.exec(cmd.slice(i));
      if (!m || pending) return false;
      pending = { tag: m[3]!, dash: m[1] === '-', quoted: m[2] !== '' };
      i += m[0].length - 1;
    } else if (c === '\n') {
      if (!pending) return false;
      const end = bodyEnd(i, pending.tag, pending.dash, pending.quoted);
      if (end === undefined || end < cmd.length) return false;
      pending = undefined;
      i = end - 1;
    } else if (c === '&' && (cmd[i - 1] === '>' || cmd[i - 1] === '<' || cmd[i + 1] === '>')) continue;
    else if (c === ';' || c === '&' || c === '|' || c === '(' || c === ')') return false;
  }
  return quote === undefined && pending === undefined;
}
export function closingIssues(body: string, repo?: string): number[] {
  return [...body.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/gi)]
    .filter((m) => !m[1] || m[1].toLowerCase() === repo?.toLowerCase()).map((m) => Number(m[2]));
}
export const closesIssue = (command: string): number | undefined => closingIssues(command)[0];
export const partOfIssue = (command: string): number | undefined => { const m = /\bpart of:?\s+#(\d+)/i.exec(command); return m ? Number(m[1]) : undefined; };
