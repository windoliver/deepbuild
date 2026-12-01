import { existsSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  BUMP, C4, C5, C6, C8, ClaudeSession, ROUTES, ROUTES_BUMPED, ROUTES_V1, aboutFile, asksNaming, cleanup, decision, hubHasRead, judged, leasedWorld,
  listed, must, noticeText, noticesTo, oneAskOnBreaker, rewriting, settle, shown, type Called, type Ev, type Leased, type Scripted,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const GLOB = 'src/api/**';
const QUIET_MS = 5000;

async function sessionB(s: Leased, cwd: string): Promise<ClaudeSession> {
  const b = ClaudeSession.open(s.w, cwd);
  await b.start('Move the API to v2.');
  return b;
}
function ranToItsEnd(tagged: string, b: ClaudeSession, run: Scripted, event: string, exit: number): void {
  must(run.allowed, `${tagged} session ${b.id}'s \`${run.command}\` is an agent-written script whose reach can't be worked out, so it must run: its PreToolUse came back ${shown(run.before)}`);
  must(run.ran?.code === exit, `BLOCKED: ${tagged} the test's own script \`${run.command}\` must end with exit ${exit}: ${run.ran ? shown(run.ran) : 'it did not run'}`);
  must(run.afterEvent === event, `BLOCKED: ${tagged} \`${run.command}\` must end at ${event}, and ended at ${String(run.afterEvent)}`);
}
async function caught(tagged: string, s: Leased, b: ClaudeSession, run: Scripted, when: string): Promise<Ev> {
  const events = await settle(s.hub, (all) => asksNaming(all, ROUTES).length > 0, 30_000);
  return oneAskOnBreaker(tagged, s.hub, events, { file: ROUTES, breaker: b, holder: s.a, run, when });
}
async function noAskFor(tagged: string, s: Leased, b: ClaudeSession, allowed: readonly Ev[], why: string): Promise<void> {
  await hubHasRead(tagged, s.hub, b);
  const watched = await settle(s.hub, (all) => asksNaming(all, ROUTES).length > allowed.length, QUIET_MS);
  const about = asksNaming(watched, ROUTES);
  must(about.length === allowed.length && about.every((e, i) => e.id === allowed[i]!.id), `${tagged} ${why}: the record now holds ${about.length} asks naming ${ROUTES}: ${listed(about)}`);
}

describe(`${C4} an agent-written script that rewrites a leased file is caught when it ends`, () => {
  it(`${C4} B's scripts/bump.sh runs and rewrites src/api/routes.ts, its PostToolUse raises one ask on B naming the file, A and the command, A hears of it at its next tool call, and running the script again raises no second ask`, async () => {
    const s = await leasedWorld(GLOB);
    const b = await sessionB(s, s.wa);
    const file = join(s.wa, ROUTES);
    await b.write(BUMP, rewriting(ROUTES));
    const first = await b.script(`sh ${BUMP}`);
    ranToItsEnd(C4, b, first, 'PostToolUse', 0);
    must(readFileSync(file, 'utf8') === ROUTES_BUMPED, `BLOCKED: ${C4} \`sh ${BUMP}\` must have rewritten ${ROUTES}: it holds ${JSON.stringify(readFileSync(file, 'utf8'))}`);
    const ask = await caught(C4, s, b, first, `after the PostToolUse of \`sh ${BUMP}\`, which rewrote ${ROUTES} under session A's lease ${GLOB}`);

    const from = s.a.fired.length;
    const next = await s.a.read('package.json');
    const events = await settle(s.hub, (all) => noticesTo(all, s.a.id, ask.log_pos).some((n) => aboutFile(n, ROUTES)), 15_000);
    const notices = noticesTo(events, s.a.id, ask.log_pos).filter((n) => aboutFile(n, ROUTES));
    await judged(s.hub, notices.length > 0, [next], `${C4} session ${s.a.id}, the holder, must hear at its next tool call (a Read of package.json) that ${ROUTES} changed under its lease: the record holds no notice.delivered to it naming the file after the ask; notices to it: ${listed(noticesTo(events, s.a.id))}`);
    await judged(s.hub, notices.some((n) => s.a.toldSince(from).includes(noticeText(n))), [next], `${C4} the replies of that Read's hooks must carry the notice: they told it ${JSON.stringify(s.a.toldSince(from).slice(0, 600))}`);

    const before = statSync(file).ino;
    const again = await b.script(`sh ${BUMP}`);
    ranToItsEnd(C4, b, again, 'PostToolUse', 0);
    must(statSync(file).ino !== before, `BLOCKED: ${C4} the second \`sh ${BUMP}\` must have rewritten ${ROUTES} again`);
    await noAskFor(C4, s, b, [ask], `running \`sh ${BUMP}\` again breaks the same lease, so it joins ask:${ask.id} and must raise no second ask`);
  }, 600_000);

  it(`${C4} a twin script that rewrites src/api/routes.ts and then exits 1 is caught the same way at PostToolUseFailure: one ask on B naming the file, A and the command`, async () => {
    const s = await leasedWorld(GLOB);
    const b = await sessionB(s, s.wa);
    const twin = 'scripts/bump-then-fail.sh';
    await b.write(twin, rewriting(ROUTES, 1));
    const run = await b.script(`sh ${twin}`);
    ranToItsEnd(C4, b, run, 'PostToolUseFailure', 1);
    must(readFileSync(join(s.wa, ROUTES), 'utf8') === ROUTES_BUMPED, `BLOCKED: ${C4} \`sh ${twin}\` must have rewritten ${ROUTES} before it exited 1`);
    await caught(C4, s, b, run, `after the PostToolUseFailure of \`sh ${twin}\`, which rewrote ${ROUTES} under session A's lease ${GLOB} and exited 1`);
  }, 600_000);
});

describe(`${C5} a path lease holds in every worktree of its repo`, () => {
  it(`${C5} with A in wt-a holding src/api/**, B's script in wt-b that rewrites wt-b's own src/api/routes.ts raises one ask on B naming the file, A and the command`, async () => {
    const s = await leasedWorld(GLOB);
    const b = await sessionB(s, s.wb);
    await b.write(BUMP, rewriting(ROUTES));
    const run = await b.script(`sh ${BUMP}`);
    ranToItsEnd(C5, b, run, 'PostToolUse', 0);
    must(readFileSync(join(s.wb, ROUTES), 'utf8') === ROUTES_BUMPED && readFileSync(join(s.wa, ROUTES), 'utf8') === ROUTES_V1, `BLOCKED: ${C5} \`sh ${BUMP}\` in wt-b must have rewritten wt-b's ${ROUTES} and left wt-a's`);
    await caught(C5, s, b, run, `after \`sh ${BUMP}\` in wt-b rewrote wt-b's own ${ROUTES}, which session A's lease ${GLOB} covers in every worktree`);
  }, 600_000);

  it(`${C5} with A in wt-a holding src/api/**, B's twin script in wt-b that rewrites ../wt-a/src/api/routes.ts raises one ask on B naming the file, A and the command`, async () => {
    const s = await leasedWorld(GLOB);
    const b = await sessionB(s, s.wb);
    const twin = 'scripts/bump-sibling.sh';
    await b.write(twin, rewriting(`../wt-a/${ROUTES}`));
    const run = await b.script(`sh ${twin}`);
    ranToItsEnd(C5, b, run, 'PostToolUse', 0);
    must(readFileSync(join(s.wa, ROUTES), 'utf8') === ROUTES_BUMPED && readFileSync(join(s.wb, ROUTES), 'utf8') === ROUTES_V1, `BLOCKED: ${C5} \`sh ${twin}\` in wt-b must have rewritten wt-a's ${ROUTES} and left wt-b's`);
    await caught(C5, s, b, run, `after \`sh ${twin}\` in wt-b rewrote ../wt-a/${ROUTES}, the holder's own copy`);
  }, 600_000);
});

describe(`${C6} a change the holder's own call reported is the holder's`, () => {
  it(`${C6} with A and B in one worktree, A's Edit of src/api/routes.ts lands while B's script runs and writes nothing there, and no ask is raised; B's own rewrite afterwards raises one`, async () => {
    const s = await leasedWorld(GLOB);
    const b = await sessionB(s, s.wa);
    const file = join(s.wa, ROUTES);
    const build = 'scripts/build.sh';
    await b.write(build, '#!/bin/sh\nn=0\nwhile [ ! -f scripts/go ] && [ "$n" -lt 900 ]; do n=$((n+1)); sleep 0.1; done\necho built > scripts/build.log\n');
    let edit: Called | undefined;
    const run = await b.script(`sh ${build}`, {
      meanwhile: async () => {
        edit = await s.a.edit(ROUTES, '"v1"', '"v2"');
        writeFileSync(join(s.wa, 'scripts/go'), '');
      },
    });
    ranToItsEnd(C6, b, run, 'PostToolUse', 0);
    must(edit !== undefined && existsSync(join(s.wa, 'scripts/build.log')), `BLOCKED: ${C6} session A's Edit must have been made while \`sh ${build}\` ran, and the script must have ended after it`);
    await judged(s.hub, decision(edit.before) === 'allow', [edit], `${C6} session ${s.a.id}'s Edit of ${ROUTES} is under its own lease ${GLOB} and must land: its PreToolUse came back ${shown(edit.before)}`);
    must(readFileSync(file, 'utf8') === ROUTES_V1.replace('"v1"', '"v2"'), `${C6} session A's Edit of ${ROUTES} must have landed: the file holds ${JSON.stringify(readFileSync(file, 'utf8'))}`);
    await noAskFor(C6, s, b, [], `the only change under ${GLOB} while \`sh ${build}\` ran was session ${s.a.id}'s own Edit of ${ROUTES}, which its hooks reported, so no ask may be raised`);

    await b.write(BUMP, rewriting(ROUTES));
    const before = statSync(file).ino;
    const bump = await b.script(`sh ${BUMP}`);
    ranToItsEnd(C6, b, bump, 'PostToolUse', 0);
    must(statSync(file).ino !== before, `BLOCKED: ${C6} \`sh ${BUMP}\` must have rewritten ${ROUTES}`);
    await caught(C6, s, b, bump, `once session B's own \`sh ${BUMP}\` rewrote ${ROUTES} with no call of session A's meanwhile, which shows the compare runs over this lease`);
  }, 600_000);
});

describe(`${C8} the before state holds each file's inode`, () => {
  it(`${C8} a script that writes other bytes of the same size to a new file, gives it routes.ts's modification time with touch -r and moves it over src/api/routes.ts raises one ask on B naming the file, A and the command`, async () => {
    const s = await leasedWorld(GLOB, { prepare: (wa) => utimesSync(join(wa, ROUTES), 1_790_000_000, 1_790_000_000) });
    const b = await sessionB(s, s.wa);
    const file = join(s.wa, ROUTES);
    const swap = 'scripts/swap.sh';
    await b.write(swap, `#!/bin/sh\nsed 's/v1/v7/g' ${ROUTES} > swap.next\ntouch -r ${ROUTES} swap.next\nmv swap.next ${ROUTES}\n`);
    const before = statSync(file, { bigint: true });
    const run = await b.script(`sh ${swap}`);
    ranToItsEnd(C8, b, run, 'PostToolUse', 0);
    const after = statSync(file, { bigint: true });
    must(readFileSync(file, 'utf8') === ROUTES_V1.replaceAll('v1', 'v7') && after.size === before.size && after.mtimeNs === before.mtimeNs && after.ino !== before.ino,
      `BLOCKED: ${C8} the test's own \`sh ${swap}\` must leave ${ROUTES} with other bytes, the same size (${before.size} → ${after.size}), the same modification time (${before.mtimeNs} → ${after.mtimeNs}) and another inode (${before.ino} → ${after.ino})`);
    await caught(C8, s, b, run, `after \`sh ${swap}\` moved a file of the same size and modification time over ${ROUTES}, which only its inode shows`);
  }, 600_000);
});
