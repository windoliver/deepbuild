import test from 'node:test';
import { AC, ISSUE_PROGRAMS, blocked, brief, must } from '../3529/common.mjs';
import { compileCountOf, openCore } from '../3529/core.mjs';
import { PACK_FOLDERS_THE_ISSUE_READ, compileCount, compileReadings, compiledAgainProblems, firstProgramNamed, logicPacks, openLogic, shippedPacks } from '../3529-redraft-interfaces/logic.mjs';

const PLANTED_RUNNER = 'item_compiles_own_program';
const issueFirst = (packs) => [...packs.filter((p) => p.readByIssue), ...packs.filter((p) => !p.readByIssue)];

async function compilesBeforeFirstAnswer(packs) {
  const core = await openCore(packs.map(({ id, dir }) => ({ id, dir })));
  try {
    const first = await core.call({ call: 'packs' });
    const rows = Array.isArray(first.reply?.packs) ? first.reply.packs : null;
    if (first.ok !== true || !rows) throw blocked(`the core's first call, packs, gave no pack rows: ${brief(first)}`);
    const left = packs.filter(({ id, manifest }) => !rows.some((row) => row.pack === id && row.version === manifest.version && row.state === 'installed'));
    if (left.length) throw blocked(`the core didn't install ${left.map(({ folder }) => folder).join(', ')} of the ${packs.length} packs it was given, so its count isn't theirs`);
    const answer = await core.call({ call: 'compiles' });
    const count = compileCountOf(answer);
    if (count === null) throw blocked(`the core answered its first call and its compiles call gave no count: ${brief(answer, 300)}`);
    return count;
  } finally {
    await core.close();
  }
}

async function logicChecksInOneProcess(planted, again) {
  const logic = openLogic(planted);
  try {
    if ((await compileCount(logic)).count === null) throw blocked(`${logic.name} answers no compile count`);
    return await compileReadings(logic, issueFirst(logicPacks()), { again });
  } finally {
    await logic.close();
  }
}

function programsOutsidePackChecks(shipped) {
  const ran = shipped.filter(({ manifest }) => manifest.programs !== undefined);
  if (ran.length) throw blocked(`${ran.map(({ folder }) => folder).join(', ')} ship programs, which the core checks through the logic module's pack_check and this suite doesn't read`);
  const seen = new Set();
  const fresh = (shas) => [...new Set(shas.filter((sha) => typeof sha === 'string' && !seen.has(sha)))].map((sha) => (seen.add(sha), sha));
  return issueFirst(shipped).map(({ folder, readByIssue, manifest }) => ({
    folder,
    readByIssue,
    providers: fresh(Object.values(manifest.providers ?? {}).map((p) => p?.program)).length,
    validators: fresh(Object.values(manifest.layouts ?? {}).map((l) => l?.validator)).length,
  }));
}

function accountByPackAndKind(outside, logic) {
  const rows = outside.map((row) => ({ ...row, checks: logic.checks.find((c) => c.folder === row.folder)?.made ?? 0 }));
  const compiles = (r) => r.checks + r.providers + r.validators;
  const total = (read) => rows.filter((r) => r.readByIssue === read).reduce((n, r) => n + compiles(r), 0);
  const said = (read) => rows.filter((r) => r.readByIssue === read && compiles(r)).map((r) => `${r.folder} ${r.checks} in its pack_check, ${r.providers} provider and ${r.validators} validator programs`).join('; ') || 'none';
  return { issue: total(true), newer: total(false), saidIssue: said(true), saidNewer: said(false) };
}

function verdictOfCoreCounts({ issueCore, allCore, account, named }) {
  const newerCore = allCore - issueCore;
  const reading = `a fresh canvas core counted ${issueCore} compiles before its first answer with the ${PACK_FOLDERS_THE_ISSUE_READ.length} packs the issue read and ${allCore} with every shipped pack, ${newerCore} for the packs the issue didn't read. Accounted by pack and kind, the issue's packs compile ${account.issue} (${account.saidIssue}), the others ${account.newer} (${account.saidNewer})`;
  const over = issueCore > account.issue || newerCore > account.newer;
  if (over && named) return { kind: 'fail', message: `${reading}. A program compiled twice: ${named}` };
  if (issueCore !== account.issue || newerCore !== account.newer) return { kind: 'blocked', message: `${reading}; ${issueCore - account.issue} on the issue's packs and ${newerCore - account.newer} on the others are no compile of a program this account names, and no program is named compiled twice` };
  if (issueCore !== ISSUE_PROGRAMS) return { kind: 'fail', message: `${reading}, where the issue reads ${ISSUE_PROGRAMS} different programs on its packs${named ? `. A program compiled twice: ${named}` : ''}` };
  return { kind: 'pass', message: reading };
}

const namedTwice = (read) => firstProgramNamed(compiledAgainProblems(read));

test(`AC1 ${AC[1]} a fresh canvas core with the shipped packs answers its first call having counted one compile for each different program, ${ISSUE_PROGRAMS} on the packs the issue read, every compile accounted by pack and kind`, { timeout: 30 * 60_000 }, async (t) => {
  const shipped = shippedPacks();
  const outside = programsOutsidePackChecks(shipped);
  const issueCore = await compilesBeforeFirstAnswer(shipped.filter((p) => p.readByIssue));
  const allCore = await compilesBeforeFirstAnswer(shipped);
  const account = accountByPackAndKind(outside, await logicChecksInOneProcess([], false));
  const first = verdictOfCoreCounts({ issueCore, allCore, account, named: null });
  const verdict = first.kind === 'pass' ? first : verdictOfCoreCounts({ issueCore, allCore, account, named: namedTwice(await logicChecksInOneProcess([], true)) });
  t.diagnostic(verdict.message);
  if (verdict.kind === 'blocked') throw blocked(verdict.message);
  must(verdict.kind === 'pass', `AC1 ${AC[1]}: ${verdict.message}`);
});

test(`AC1 ${AC[1]} a core whose runner compiles an item's own program again fails the same account, naming a program compiled twice`, { timeout: 30 * 60_000 }, async (t) => {
  const shipped = shippedPacks();
  const outside = programsOutsidePackChecks(shipped);
  const issueCore = await compilesBeforeFirstAnswer(shipped.filter((p) => p.readByIssue));
  const allCore = await compilesBeforeFirstAnswer(shipped);
  const plain = accountByPackAndKind(outside, await logicChecksInOneProcess([], false));
  const read = await logicChecksInOneProcess([PLANTED_RUNNER], true);
  const planted = accountByPackAndKind(outside, read);
  const twinIssueCore = issueCore - plain.issue + planted.issue;
  const twinAllCore = twinIssueCore + allCore - issueCore - plain.newer + planted.newer;
  const verdict = verdictOfCoreCounts({ issueCore: twinIssueCore, allCore: twinAllCore, account: plain, named: namedTwice(read) });
  t.diagnostic(`planted ${PLANTED_RUNNER}: ${verdict.kind}: ${verdict.message}`);
  must(verdict.kind === 'fail' && /A program compiled twice: [0-9a-f]{64}/.test(verdict.message), `AC1 ${AC[1]}: the account didn't fail a core whose runner is the planted ${PLANTED_RUNNER}, naming a program compiled twice: ${verdict.kind}: ${verdict.message}`);
});
