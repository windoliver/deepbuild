import { readFileSync, realpathSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { ForgeRefused, restOf } from './pushes.js';

export interface GitHubSettings {
  delivery: Record<string, 'on' | 'off'>;
  screenshots?: Record<string, 'on' | 'off'>;
}
export interface ReportChange {
  change: string;
  repo: string;
  commit: string;
  verdict: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED' | 'INVALID';
  openItems: string[];
  maps: { change: string; sentence: string }[];
  checks: { id: string; oracle: 'code' | 'model' | 'person'; outcome: string; message: string | null; screenshot: string | null; box: { x: number; y: number; width: number; height: number } | null; atMs: number | null; visual?: boolean }[];
  pageText: string[];
  evidence: { sha256: string; kind: 'screenshot' | 'video' | 'log' | 'trace' | 'receipt'; path: string; origin: 'deepbuild' | 'you' | 'agent'; redaction: 'complete' | 'incomplete' | 'unknown'; license: { name: string; allows: readonly ('export' | 'report' | 'post')[] } }[];
  receipt: string[];
}

const BODY_MAX = 65_536;
const QUOTE_MAX = 4000;
const MARKER = '<!-- deepbuild:pr-comment -->';

const homes = (): string[] => {
  const found = new Set<string>();
  for (const home of [homedir(), (() => { try { return userInfo().homedir; } catch { return ''; } })()]) {
    if (!home || home === '/') continue;
    found.add(home);
    try { found.add(realpathSync(home)); } catch { /* gone: its own name still counts */ }
  }
  return [...found].sort((a, b) => b.length - a.length);
};
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function tilde(text: string): string {
  let out = text;
  for (const home of homes()) out = out.replace(new RegExp(`${escapeRegExp(home)}(?![\\w.-])`, 'g'), '~');
  return out;
}

const longestRun = (text: string): number => Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
const clipped = (text: string): string => (text.length > QUOTE_MAX ? `${text.slice(0, QUOTE_MAX)}…` : text);
function code(text: string): string {
  const flat = clipped(tilde(text)).replace(/\s*\n\s*/g, ' ') || ' ';
  const ticks = '`'.repeat(longestRun(flat) + 1);
  const pad = /^[`\s]|[`\s]$/.test(flat) ? ' ' : '';
  return `${ticks}${pad}${flat}${pad}${ticks}`;
}
function fenced(lines: string[]): string {
  const text = lines.map((line) => clipped(tilde(line))).join('\n');
  const ticks = '`'.repeat(Math.max(3, longestRun(text) + 1));
  return `${ticks}text\n${text}\n${ticks}`;
}

interface Part { title: string; items: string[]; block?: true; noun: string }
function bodyOf(change: ReportChange, logs: string[]): string {
  const head = [MARKER, `## DeepBuild: **${change.verdict}** on \`${change.commit.slice(0, 7)}\``, ''];
  const parts: Part[] = [
    { title: 'Checks', noun: 'checks', items: change.checks.map((c) => `- ${code(c.id)} (${c.oracle}): ${c.outcome}${c.message ? ` ${code(c.message)}` : ''}`) },
    { title: 'What each change maps to', noun: 'mapped changes', items: change.maps.map((m) => `- ${code(m.change)}: ${code(m.sentence)}`) },
    { title: 'Open items', noun: 'open items', items: change.openItems.map((item) => `- ${code(item)}`) },
    { title: 'Page text the run read', noun: 'page text lines', items: change.pageText, block: true },
    { title: 'Logs', noun: 'log lines', items: logs, block: true },
  ];
  const render = (taken: number[], left: string): string => {
    const sections = parts.flatMap((p, i) => {
      const items = p.items.slice(0, taken[i]);
      if (!items.length) return [];
      return [`### ${p.title}`, '', p.block ? fenced(items) : items.join('\n'), ''];
    });
    return [...head, ...sections, ...(left ? [left] : [])].join('\n');
  };
  const all = parts.map((p) => p.items.length);
  const whole = render(all, '');
  if (whole.length <= BODY_MAX) return whole;
  const taken = parts.map(() => 0);
  const leftLine = (): string => {
    const out = parts.map((p, i) => [p.items.length - taken[i]!, p.noun] as const).filter(([n]) => n > 0).map(([n, noun]) => `${n} ${noun}`);
    return `Left out to fit GitHub's size limit: ${out.join(', ')}. Run \`deep report\` for the file that holds them all.`;
  };
  for (let i = 0; i < parts.length; i++) {
    let low = 0, high = parts[i]!.items.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      taken[i] = mid;
      if (render(taken, leftLine()).length <= BODY_MAX) low = mid; else high = mid - 1;
    }
    taken[i] = low;
  }
  return render(taken, leftLine());
}

export const commentBody = (change: ReportChange): string => bodyOf(change, []);

const logLines = (change: ReportChange): string[] => change.evidence
  .filter((e) => e.kind === 'log' && e.redaction === 'complete' && e.license.allows.includes('post'))
  .flatMap((e) => { try { return readFileSync(e.path, 'utf8').split('\n').filter(Boolean); } catch { return []; } });

export async function postComment(o: { api: string; token: string; repo: string; pull: number; change: ReportChange; settings: GitHubSettings }): Promise<void> {
  if (o.settings.delivery[o.repo] !== 'on') return;
  const rest = restOf(o.api, o.token, 15_000);
  const body = bodyOf(o.change, o.settings.screenshots?.[o.repo] === 'on' ? logLines(o.change) : []);
  const marked: number[] = [];
  for (let next: string | undefined = `/repos/${o.repo}/issues/${o.pull}/comments?per_page=100`; next;) {
    const page: { body: unknown; next: string | undefined } = await rest('GET', next);
    for (const c of Array.isArray(page.body) ? page.body as { id?: unknown; body?: unknown }[] : []) {
      if (typeof c.body === 'string' && c.body.startsWith(MARKER) && typeof c.id === 'number') marked.push(c.id);
    }
    next = page.next;
  }
  for (const id of marked) {
    try { await rest('PATCH', `/repos/${o.repo}/issues/comments/${id}`, { body }); return; } catch (error) {
      if (!(error instanceof ForgeRefused) || error.status !== 403) throw error;
    }
  }
  await rest('POST', `/repos/${o.repo}/issues/${o.pull}/comments`, { body });
}
