/**
 * The ways a command masks its tool's exit, each with the text named as the mask: a failure branch (`|| true`,
 * `|| :`, `|| echo`, `|| exit 0`), a pipe, `|` or `|&` (the pipeline's exit is the last command's), an `exit N`, `set +e`, a
 * leading `!`, a `trap` that exits 0, a command left running with `&`, `make -i` or `-k` (the letter anywhere in a
 * cluster of short flags), `--if-present`, `--passWithNoTests` and `continue-on-error`. A Makefile's or justfile's own
 * masks are read only once the runner reads the target a command runs.
 */
const MASKS: RegExp[] = [
  /\|\|\s*\S+(?:\s+\d+)?/, /(?<![|&])\|(?!\|)&?\s*\S+/, /(?<![-\w])exit\s+\d+/, /\bset\s+\+e\b/, /(?:^|[;&|(]\s*)(!)(?=\s)/, /\btrap\b[^;&|]*\bexit\b/,
  /(?<![&>|])&(?![&>])/, /\bmake\b[^;&|]*\s-[A-Za-z]*[ik]\b/, /\bmake(?=\s)[^;&|]*\s-(?:(?![CEIOWfjlo])[A-Za-z])*[ik][A-Za-z0-9]*/, /--if-present\b/, /--passWithNoTests\b/, /continue-on-error/,
];
/** The command with the text of each quoted span blanked, its length kept: what's inside quotes is a word's, not the shell's. */
export const blanked = (command: string): string => command.replace(/'[^']*'|"[^"]*"/g, (q) => `${q[0]}${'_'.repeat(q.length - 2)}${q[0]}`);
/** The command's parts between the shell's separators (`at`), never split inside quotes. */
export function segmentsOf(command: string, at = /&&|\|\||[;|\n]/g): string[] {
  const parts: string[] = [];
  let from = 0;
  for (const m of blanked(command).matchAll(at)) { parts.push(command.slice(from, m.index)); from = m.index + m[0].length; }
  return [...parts, command.slice(from)];
}
/** Whole shell words, their quotes removed: `--testNamePattern="a b"` is one word. */
export const wordsOf = (text: string): string[] => [...text.matchAll(/(?:'[^']*'|"[^"]*"|[^\s'"]+)+/g)].map((m) => m[0].replace(/'([^']*)'|"([^"]*)"/g, (_, a, b) => a ?? b));

export function joinedLines(text: string): string {
  const shell = blanked(text);
  let out = '';
  let from = 0;
  const unpaired = /\\['"]|(?:^|[\s;&|()<>])#[^\n]*['"]/m.exec(text)?.index ?? text.length;
  for (const m of shell.matchAll(/(?<!\\)(?:\\\\)*\\\n/g)) {
    const at = m.index + m[0].length - 2;
    if (at >= unpaired) break;
    if (/(?:^|[\s;&|()<>])#/.test(text.slice(text.lastIndexOf('\n', at) + 1, at))) continue;
    out += text.slice(from, at);
    from = at + 2;
  }
  return out + text.slice(from);
}
function trapIn(command: string, shell: string): string | null {
  for (const m of shell.matchAll(/\btrap\b[^;&|]*/g)) {
    const quoted = /^trap\s+(?:--\s+)?('[^']*'|"[^"]*")/.exec(command.slice(m.index));
    if (quoted && segmentsOf(quoted[1]!.slice(1, -1), /&&|\|\||[;\n]/g).some((s) => /^\s*exit\s+0+\s*$/.test(s))) return quoted[0];
  }
  return null;
}

/** The mask in a command, or null: also any command after the tool on `;` or a new line, whose exit is the run's. */
export function maskIn(written: string): string | null {
  const command = joinedLines(written);
  const shell = blanked(command);
  for (const m of MASKS) {
    const hit = m.exec(shell);
    if (hit) return (hit[1] ?? command.slice(hit.index, hit.index + hit[0].length)).trim();
  }
  const segments = segmentsOf(command, /;|\n/g).map((s) => s.trim()).filter(Boolean);
  if (segments.length > 1) return `; ${wordsOf(segments[segments.length - 1]!)[0]}`;
  return trapIn(command, shell);
}
