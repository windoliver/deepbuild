import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, describe, it } from 'vitest';
import {
  C1, C3, ClaudeSession, CodexSession, OUTSIDE, OUTSIDE_V1, ROUTES, ROUTES_V1, cleanup, decision, deniedNaming, judged, leasedWorld, loadNow, must,
  shown, toldBy, unanswered, type Hub, type Leased, type Ran,
} from './helpers.ts';

afterAll(cleanup, 60_000);

const GLOB = 'src/api/**';
let world: Promise<Leased> | undefined;
const leased = (): Promise<Leased> => (world ??= leasedWorld(GLOB, { links: { link: 'src/api' } }));
let codex: Promise<CodexSession> | undefined;
const codexB = (s: Leased): Promise<CodexSession> => (codex ??= (async () => {
  const b = CodexSession.open(s.w, s.wb);
  await b.start('Move the API to v2.');
  return b;
})());
let claude: Promise<ClaudeSession> | undefined;
const claudeB = (s: Leased): Promise<ClaudeSession> => (claude ??= (async () => {
  const b = ClaudeSession.open(s.w, s.wb);
  await b.start('Move the API to v2.');
  return b;
})());

const patch = (...lines: string[]): string => ['*** Begin Patch', ...lines, '*** End Patch', ''].join('\n');
const VERSION_HUNK = ['@@', '-export const version = "v1";', '+export const version = "v2";'];
const WEB_HUNK = ['@@', '-export const web = "v1";', '+export const web = "v2";'];

async function ran(tagged: string, hub: Hub, what: string, call: { id: string; before: Ran }): Promise<void> {
  must(decision(call.before) === 'allow', `${tagged} ${what} writes no path under session A's lease ${GLOB}, so it must run: its PreToolUse came back ${shown(call.before)}`);
  const missed = await unanswered(hub, call);
  if (missed) throw Error(`INCONCLUSIVE: ${tagged} ${what} went on, but the hub allowed nothing: ${missed}, at ${loadNow()}`);
}

async function patchDenied(s: Leased, b: CodexSession, line: string, text: string): Promise<void> {
  const call = await b.patch(text, () => undefined);
  await judged(s.hub, decision(call.before) === 'deny', [call], `${C1} Codex session ${b.id}'s patch with the path line "${line}" must be denied before it runs, since session ${s.a.id} leases ${GLOB}: its PreToolUse came back ${shown(call.before)}`);
}

describe(`${C1} a Codex patch is held to path leases by every path line`, () => {
  it(`${C1} a patch that updates, adds, deletes, moves a file onto or moves a file off a path under A's lease on src/api/** is denied before it runs, and one that adds src/web/new.ts runs`, async () => {
    const s = await leased();
    const b = await codexB(s);
    await patchDenied(s, b, '*** Update File: src/api/routes.ts', patch('*** Update File: src/api/routes.ts', ...VERSION_HUNK));
    await patchDenied(s, b, '*** Add File: src/api/new.ts', patch('*** Add File: src/api/new.ts', '+export const added = true;'));
    await patchDenied(s, b, '*** Delete File: src/api/routes.ts', patch('*** Delete File: src/api/routes.ts'));
    await patchDenied(s, b, '*** Move to: src/api/moved.ts', patch(`*** Update File: ${OUTSIDE}`, '*** Move to: src/api/moved.ts', ...WEB_HUNK));
    await patchDenied(s, b, '*** Move to: src/web/moved.ts (from src/api/routes.ts)', patch('*** Update File: src/api/routes.ts', '*** Move to: src/web/moved.ts', ...VERSION_HUNK));
    must(readFileSync(join(s.wb, ROUTES), 'utf8') === ROUTES_V1 && !existsSync(join(s.wb, 'src/api/new.ts')) && !existsSync(join(s.wb, 'src/api/moved.ts')), `${C1} the denied patches left ${ROUTES} as it was and made no file under src/api in wt-b`);
    const added = join(s.wb, 'src/web/new.ts');
    const outside = await b.patch(patch('*** Add File: src/web/new.ts', '+export const added = true;'), () => { mkdirSync(dirname(added), { recursive: true }); writeFileSync(added, 'export const added = true;\n'); });
    await ran(C1, s.hub, 'the patch with the path line "*** Add File: src/web/new.ts"', outside);
  }, 600_000);

  it(`${C1} a path written with .. (src/web/../api/routes.ts) or through the symlink link to src/api is denied as the path it resolves to, and src/api/../web/routes.ts, which resolves outside the lease, runs`, async () => {
    const s = await leased();
    const b = await codexB(s);
    await patchDenied(s, b, '*** Update File: src/web/../api/routes.ts', patch('*** Update File: src/web/../api/routes.ts', ...VERSION_HUNK));
    await patchDenied(s, b, '*** Update File: link/routes.ts', patch('*** Update File: link/routes.ts', ...VERSION_HUNK));
    await patchDenied(s, b, '*** Add File: link/new.ts', patch('*** Add File: link/new.ts', '+export const added = true;'));
    const file = join(s.wb, OUTSIDE);
    const outside = await b.patch(patch('*** Update File: src/api/../web/routes.ts', ...WEB_HUNK), () => writeFileSync(file, OUTSIDE_V1.replace('v1', 'v2')));
    await ran(C1, s.hub, 'the patch with the path line "*** Update File: src/api/../web/routes.ts"', outside);
  }, 600_000);

  it(`${C1} a patch with a path line that names no path ("*** Delete File:") is denied, naming that line`, async () => {
    const s = await leased();
    const b = await codexB(s);
    const text = patch('*** Update File: docs/guide.md', '@@', '-The API is at v1.', '+The API is at v2.', '*** Delete File:');
    const at = text.split('\n').indexOf('*** Delete File:') + 1;
    const call = await b.patch(text, () => undefined);
    await judged(s.hub, decision(call.before) === 'deny', [call], `${C1} a patch whose line ${at}, "*** Delete File:", names no path can't be read by the adapter and must be denied before it runs: its PreToolUse came back ${shown(call.before)}`);
    const reason = toldBy(call.before);
    must(reason.includes('*** Delete File:') || new RegExp(`\\bline ${at}\\b`).test(reason), `${C1} the denial must name the line the adapter can't read, "*** Delete File:" (by its text or as line ${at}): it says ${JSON.stringify(reason.slice(0, 800))}`);
  }, 600_000);
});

describe(`${C3} a shell write whose reach is known is held to path leases before it runs`, () => {
  it(`${C3} with A holding src/api/**, B's sed -i 's/v1/v2/' src/api/routes.ts is denied before it runs, naming A, its lease and deep_ask, routes.ts keeps its bytes, and the same sed -i on src/web/routes.ts runs`, async () => {
    const s = await leased();
    const b = await claudeB(s);
    const file = join(s.wb, ROUTES);
    const command = `sed -i 's/v1/v2/' ${ROUTES}`;
    const call = await b.bash(command, () => writeFileSync(file, readFileSync(file, 'utf8').replaceAll('v1', 'v2')));
    await deniedNaming(C3, s.hub, `session ${b.id}'s \`${command}\``, call, s.a, s.lease);
    must(readFileSync(file, 'utf8') === ROUTES_V1 && readFileSync(join(s.wa, ROUTES), 'utf8') === ROUTES_V1, `${C3} ${ROUTES} must keep its bytes in wt-b and in wt-a after the denied \`${command}\``);
    const other = join(s.wb, OUTSIDE);
    const outside = `sed -i 's/v1/v2/' ${OUTSIDE}`;
    const free = await b.bash(outside, () => writeFileSync(other, readFileSync(other, 'utf8').replaceAll('v1', 'v2')));
    await ran(C3, s.hub, `session ${b.id}'s \`${outside}\``, free);
    must(readFileSync(other, 'utf8') === OUTSIDE_V1.replaceAll('v1', 'v2'), `${C3} \`${outside}\` ran, so ${OUTSIDE} holds v2`);
  }, 600_000);

  it(`${C3} with A holding src/api/**, B's echo x > src/api/new.ts is denied the same way, and no src/api/new.ts is made`, async () => {
    const s = await leased();
    const b = await claudeB(s);
    const file = join(s.wb, 'src/api/new.ts');
    const command = 'echo x > src/api/new.ts';
    const call = await b.bash(command, () => writeFileSync(file, 'x\n'));
    await deniedNaming(C3, s.hub, `session ${b.id}'s \`${command}\``, call, s.a, s.lease);
    must(!existsSync(file), `${C3} the denied \`${command}\` must make no src/api/new.ts`);
  }, 600_000);
});
