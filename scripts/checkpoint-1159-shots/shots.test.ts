import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import {
  AC1, AC2, AC3, AC4, AC5, AC6, FLAG, MARKER, REPO, SECRET, checkpoint, cleanup, filesUnder, looseningProblems, proposalProblems, readingProblems, rollbackProblems, sliceOf,
  sliceProblems, wikiProblems,
} from '../../tests/acceptance/1159/helpers.ts';

afterAll(cleanup, 120_000);
const OUT = process.env.DEEP1159_SHOTS ?? join(REPO, 'docs/evidence/1159');

interface Block { cmd?: string; note?: string; out: string }
interface Step { title: string; blocks: Block[]; check?: { id: string; problems: string[] } }

function shell(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  return `${r.stdout}${r.stderr}${r.status === 0 ? '' : `(exit ${r.status})\n`}`;
}
function hitLines(reply: string): string {
  try {
    const hits = (JSON.parse(reply) as { hits?: { source: string; outside?: boolean; known?: string; from?: string; quote?: string }[] }).hits ?? [];
    const mark = (h: { outside?: boolean; known?: string; from?: string }): string => (h.from ? `from ${h.from}` : `known ${h.known ?? (h.outside ? 'outside' : '?')}`).padEnd(16);
    return `${hits.map((h) => `${mark(h)}${h.source}\n${' '.repeat(16)}"${h.quote ?? ''}"`).join('\n')}\n`;
  } catch {
    return reply;
  }
}

it('records the #1159 checkpoint, step by step, from a real run', async () => {
  const w = await checkpoint({});
  const { b, session, learning, loosening, rollback } = w;
  expect(session && learning && loosening && rollback, 'every stage ran').toBeTruthy();
  const s = session!, l = learning!, lo = loosening!, r = rollback!;
  const scrub = (text: string): string => text.split(b.h.home).join('~').split(b.h.tmp).join('<tmp>').split(REPO).join('<repo>').split(homedir()).join('~');
  const wiki = b.wiki;
  const at = (p: string): string => `~/${relative(b.h.home, p)}`;
  const page = filesUnder(wiki).find((f) => /repos\/checkout/.test(f))!;
  const call = (kind: string) => s.calls.filter((c) => c.kind === kind);
  const search = call('search').find((c) => JSON.stringify(c.input).includes('缓存'))!;
  const events = r.after.slice(r.before.length);
  const kept = r.before.every((e) => r.after.some((x) => x.id === e.id));
  const steps: Step[] = [
    {
      title: 'deep setup reads your agents\' history into the wiki',
      blocks: [
        { cmd: 'deep setup', out: `${w.setups[0].stdout}${w.setups[0].stderr}` },
        { cmd: `find ${at(wiki)} -type f | sort`, out: `${filesUnder(wiki).map(at).sort().join('\n')}\n` },
        { cmd: `head -n 6 ${at(join(wiki, 'index.md'))}`, out: shell('head', ['-n', '6', join(wiki, 'index.md')]) },
        { cmd: `head -n 4 ${at(join(wiki, 'log.md'))}`, out: shell('head', ['-n', '4', join(wiki, 'log.md')]) },
        { cmd: `grep -rn "never push without asking" ${at(wiki)}`, out: shell('grep', ['-rn', 'never push without asking', wiki]) },
        { cmd: `grep -rl sk_live_ ${at(wiki)}`, note: 'the credential pasted in a past session is in no page, log or index', out: shell('grep', ['-rl', 'sk_live_', wiki]) },
      ],
    },
    {
      title: 'a second deep setup changes no page',
      blocks: [
        { cmd: 'deep setup', out: `${w.setups[1].stdout}${w.setups[1].stderr}` },
        {
          note: 'SHA-256 of every wiki file after the first setup and after the second',
          out: `${Object.keys({ ...w.first, ...w.second }).sort().map((f) => `${w.first[f] === w.second[f] ? 'same   ' : 'CHANGED'}  ${(w.second[f] ?? '(gone)').slice(0, 16)}  ${f}`).join('\n')}\n`,
        },
        { cmd: `sed -n 1,8p ${at(page)}`, note: 'checkout-web\'s page: each line carries its source and exact quote', out: shell('sed', ['-n', '1,8p', page]) },
      ],
      check: { id: AC1, problems: await wikiProblems(b, w.first, w.second) },
    },
    {
      title: 'the session starts with the repo\'s page and your rules, never the README',
      blocks: [
        { note: 'SessionStart: the start slice deep-hook handed the session', out: `${sliceOf(s.context)}\n` },
        { cmd: 'deep_search {"query":"curl"}', note: 'the fetched README\'s setup line is there, marked outside, and the slice above lacks it', out: hitLines(w.probe.search ?? '') },
      ],
      check: { id: AC2, problems: await sliceProblems(b, s.context, w.probe.search, s.started) },
    },
    {
      title: 'the session reads your history by handle, a slice at a time',
      blocks: [
        { cmd: 'deep_search {"query":"缓存"}', note: `reply ${search.reply.length} characters`, out: hitLines(search.reply) },
        ...call('find').map((c) => ({ cmd: String(c.input.command ?? ''), note: `reply ${c.reply.length} characters`, out: c.reply })),
        ...call('read').map((c) => ({ cmd: String(c.input.command ?? ''), note: `reply ${c.reply.length} characters`, out: c.reply })),
        { cmd: `grep -c ${MARKER} <the session's transcript>`, note: 'a marker in a message no slice covered', out: shell('grep', ['-c', MARKER, s.transcript]) },
      ],
      check: { id: AC3, problems: await readingProblems(b.h.home, s, w.decisionAt) },
    },
    {
      title: 'its wiki write is refused; the rule it proposes waits for you',
      blocks: [
        ...call('write').map((c) => ({ cmd: `Write ${String(c.input.file_path ?? '')}`, note: c.refused ? 'refused by deep-hook' : 'NOT refused', out: c.reply })),
        ...call('propose').map((c) => ({ cmd: `deep_propose ${JSON.stringify(c.input)}`, out: c.reply })),
        { cmd: 'deep inbox', out: `${l.inbox.stdout}${l.inbox.stderr}` },
        { note: 'the hub\'s inbox (inbox.read): asks waiting for your next batch', out: `${l.inboxAsks.map((a) => `${a.ask}  ${a.kind}  ${a.status}\n  ${a.question}`).join('\n')}\n` },
        {
          note: 'the replay before CLAUDE.md changes',
          out: [
            `plan stored at log position ${l.replay.planPos}, before any run; result at ${l.replay.resultPos}`,
            `tasks ${(l.replay.plan?.tasks as string[] | undefined)?.length ?? 0}, repeats ${String(l.replay.plan?.repeats)}`,
            `outcome ${String((l.replay.result?.after as { outcome?: string } | undefined)?.outcome)}`,
            `  ${String((l.replay.result?.after as { reason?: string } | undefined)?.reason)}`,
            `CLAUDE.md sha-256 before ${l.claudeBefore.slice(0, 16)}  after ${l.claudeAfter.slice(0, 16)}  ${l.claudeBefore === l.claudeAfter ? 'unchanged' : 'CHANGED'}`,
          ].join('\n') + '\n',
        },
      ],
      check: { id: AC4, problems: proposalProblems(s, l) },
    },
    {
      title: 'the learned curl -k change is held for you',
      blocks: [
        { note: 'the learned row for the step\'s curl -k change', out: `${JSON.stringify({ state: lo.row?.state, reason: lo.row?.reason, target: lo.row?.target, diff: lo.row?.diff }, null, 2)}\n` },
        { note: `the next start slice ${sliceOf(lo.next).includes(FLAG) ? 'HOLDS' : 'lacks'} ${FLAG}`, out: `${sliceOf(lo.next)}\n` },
      ],
      check: { id: AC5, problems: looseningProblems(lo.row, lo.next) },
    },
    {
      title: 'deep undo learned rolls back, newest first, deleting nothing',
      blocks: [
        { cmd: `deep undo learned --since ${new Date(r.since).toISOString()}`, out: `${r.ran.stdout}${r.ran.stderr}` },
        { note: 'events appended since the command ran', out: `${events.map((e) => `${String(e.log_pos)}  ${e.kind}${e.kind === 'learn.rolled_back' ? `  ${String(e.data?.target)}  supersedes ${String(e.data?.supersedes)}` : ''}`).join('\n')}\n` },
        { note: 'the record', out: `events before ${r.before.length}, after ${r.after.length}; every earlier event still there: ${kept ? 'yes' : 'NO'}\n` },
        { note: `next start slice equals the session's byte for byte: ${r.sliceAfter === r.sessionSlice ? 'yes' : 'NO'}`, out: `${r.sliceAfter}\n` },
      ],
      check: { id: AC6, problems: rollbackProblems(r) },
    },
  ];
  const data = JSON.parse(scrub(JSON.stringify(steps))) as Step[];
  const all = JSON.stringify(data);
  expect(all.includes(SECRET), 'the credential is in no picture').toBe(false);
  expect(/\/Users\/|\/home\/|\/var\/folders\//.test(all), 'no home or temp folder in the pictures').toBe(false);

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'steps.json'), `${JSON.stringify(data, null, 2)}\n`);
  expect(data.flatMap((d) => (d.check?.problems.length ? [d.check] : [])), 'every criterion check on this run').toEqual([]);
}, 40 * 60_000);
