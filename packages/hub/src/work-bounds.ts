import { ruleOf } from './work-rule.js';

export function boundsOf(words: string, now: number): Record<string, unknown> | string {
  const rule = ruleOf(words);
  if (typeof rule === 'string') return rule;
  const issues = new Set<number>();
  if (!rule) for (const m of words.matchAll(/#(\d+)(?:\s*(?:-|–|to|through)\s*#?(\d+))?/g)) {
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    for (let n = from; n <= to && n - from < 1000; n++) issues.add(n);
  }
  if (!rule && !issues.size) return 'Name the issues by number, such as "work through #12, #14 and #15 with Claude Code, two at a time", or a rule, such as "every issue labelled ready".';
  const agents = [...new Set([...words.matchAll(/\b(claude[ -]?code|claude|codex)\b/gi)].map((m) => (/codex/i.test(m[1]!) ? 'codex' : 'claude-code')))];
  const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const once = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+at\s+(?:a\s+time|once)\b/i.exec(words);
  const share = /\b(\d{1,3})\s*%/.exec(words);
  const wait = /\b(\d{1,4})\s*min(?:ute)?s?\b/i.exec(words);
  const until = /\buntil\s+(\S+)/i.exec(words);
  const tried = /\btried\s+up\s+to\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+times?\b/i.exec(words);
  const end = until ? Date.parse(until[1]!) : null;
  if (until && (end === null || Number.isNaN(end) || end <= now)) return `"${until[1]}" is no time still to come: give the end as an ISO time.`;
  return {
    issues: [...issues].sort((a, b) => a - b), ...(rule ? { rule } : {}), agents: agents.length ? agents : ['claude-code'],
    at_once: once ? (NUM[once[1]!.toLowerCase()] ?? Number(once[1])) : 1, plan_share: share ? Math.min(100, Number(share[1])) : 100,
    ...(wait ? { check_wait_ms: Number(wait[1]) * 60_000 } : {}), ...(end !== null ? { until: end } : {}), ...(tried ? { attempts: NUM[tried[1]!.toLowerCase()] ?? Number(tried[1]) } : {}),
  };
}
