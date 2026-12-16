import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CommandRun } from '../../../packages/checks-command/src/index.ts';
import {
  build, caught, crashReport, DEREF_LINE, endOf, fileValue, frameText, ID, launchedMs, none, noReport, openWorld, osReport, parseReport, pidOf,
  projectFrames, reasonsOf, runFixture, sha256, short, signalCause, tag, tempDir, verdictOf, withReports, type Build, type OsReport, type World,
} from './helpers.ts';

let w: World;
beforeAll(async () => { w = await openWorld(); });
afterAll(async () => { await w?.close(); });

function reportProblems(run: CommandRun, pid: number, os: OsReport): string[] {
  const c = signalCause(run);
  if (!c) return [noReport(run)];
  const problems: string[] = [];
  if (c.signal !== 'SIGSEGV') problems.push(`${run.run}: its signal reads ${c.signal}, not SIGSEGV`);
  if (c.pid !== pid) problems.push(`${run.run}: matched pid ${c.pid}, not the crashed process ${pid}`);
  if (!c.report) return [...problems, `${run.run}: no report kept for pid ${pid}, though the OS wrote ${os.path}`];
  const kept = parseReport(c.report.text);
  if (!kept) return [...problems, `${run.run}: the kept report isn't the OS's header line and body: ${short(c.report.text, 300)}`];
  if (kept.body.pid !== pid) problems.push(`${run.run}: the kept report is pid ${kept.body.pid}'s, not ${pid}'s`);
  if (kept.header.incident_id !== os.header.incident_id || kept.body.procLaunch !== os.body.procLaunch) {
    problems.push(`${run.run}: the kept report (incident ${String(kept.header.incident_id)}) isn't the one the OS wrote for pid ${pid} (incident ${String(os.header.incident_id)})`);
  }
  if (sha256(c.report.text) !== c.report.sha256) problems.push(`${run.run}: report.sha256 ${c.report.sha256} isn't the digest of its text`);
  if (!run.evidence.some((e) => e.includes(c.report!.sha256))) problems.push(`${run.run}: its evidence doesn't name the report ${c.report.sha256}: ${short(run.evidence)}`);
  return problems;
}

function dsymProblems(run: CommandRun): string[] {
  const c = signalCause(run);
  if (!c) return [noReport(run)];
  const top = c.frames[0];
  if (!top) return [`${run.run}: its crash keeps no frame`];
  const want = `crash +0x... crash_here crash.c:${DEREF_LINE}`;
  if (top.image !== 'crash' || top.symbol !== 'crash_here' || !top.file?.endsWith('crash.c') || top.line !== DEREF_LINE) {
    return [`${run.run}: the top frame reads ${frameText(top)}, not ${want} from the dSYM`];
  }
  return [];
}

function unsymbolizedProblems(run: CommandRun, b: Build): string[] {
  if (!signalCause(run)) return [noReport(run)];
  const own = projectFrames(run);
  if (!own.length) return [`${run.run}: its crash keeps no frame in image crash`];
  const problems: string[] = [];
  for (const f of own) {
    if (f.symbol !== 'unsymbolized') problems.push(`frame crash +0x${f.offset.toString(16)} reads "${f.symbol}", a name the stripped build doesn't hold, not unsymbolized`);
    if (f.file !== null || f.line !== null) problems.push(`frame crash +0x${f.offset.toString(16)} names a source line ${f.file}:${f.line} the stripped build doesn't hold`);
  }
  const top = own[0]!;
  if (top.offset < b.here.from || top.offset >= b.here.to) {
    problems.push(`frame crash +0x${top.offset.toString(16)} lies outside crash_here's bytes +0x${b.here.from.toString(16)} to +0x${b.here.to.toString(16)}`);
  }
  return problems;
}

function ownReportProblems(runs: CommandRun[]): string[] {
  const problems: string[] = [];
  for (const run of runs) {
    const pid = pidOf(run);
    const c = signalCause(run);
    if (!c?.report) { problems.push(c ? `${run.run} (pid ${pid}) kept no report` : noReport(run)); continue; }
    const kept = parseReport(c.report.text);
    if (c.pid !== pid || kept?.body.pid !== pid) problems.push(`${run.run} (pid ${pid}) got the report of pid ${String(kept?.body.pid ?? c.pid)}`);
  }
  return problems;
}

describe(`${ID.ac1} a null dereference gives a FAIL whose evidence holds its .ips`, () => {
  it(`${ID.ac1} the fixture run as a command check is FAIL with the OS's .ips matched by PID, SIGSEGV and crash_here from its dSYM`, async () => {
    const run = await runFixture(w, build('debug'), 'here');
    const pid = pidOf(run);
    const os = await osReport(pid);
    console.log(`PROOF ${ID.ac1} ${endOf(run)}; cause ${short(run.cause, 1500)}`);
    none(reportProblems(run, pid, os), `the run's evidence holds the OS's report for pid ${pid}`);
    none(dsymProblems(run), 'crash_here is symbolized from its dSYM');
    const v = verdictOf('null-deref', './crash here', run);
    expect(v.outcome, `a crash of what the check runs is FAIL: ${reasonsOf(v)}`).toBe('FAIL');
  }, 120_000);
});

describe(`${ID.ac2} a build without symbols reads its frames as unsymbolized`, () => {
  it(`${ID.ac2} the stripped fixture's frames read unsymbolized with image and offset; a nearest-exported-symbol symbolizer fails naming the frame`, async () => {
    const b = build('stripped');
    const run = await runFixture(w, b, 'here');
    console.log(`PROOF ${ID.ac2} ${endOf(run)}; frames ${short(signalCause(run)?.frames, 1500)}`);
    none(unsymbolizedProblems(run, b), 'the stripped build reads unsymbolized, with image and offset');
    const planted = await runFixture(w, b, 'here', { plant: 'nearest-exported-symbol' });
    const problems = unsymbolizedProblems(planted, b);
    console.log(`PROOF ${ID.ac2} nearest-exported-symbol: ${problems.join('; ')}`);
    caught(problems, /^frame crash \+0x[0-9a-f]+ reads "/, 'the planted symbolizer that names the nearest exported symbol fails');
  }, 120_000);
});

describe(`${ID.ac3} two crashes of one binary each get their own report`, () => {
  it(`${ID.ac3} two crashes within a second with different PIDs each get their own report; a matcher by binary name fails`, async () => {
    const b = build('debug');
    const runs = await Promise.all([runFixture(w, b, 'here'), runFixture(w, b, 'here')]);
    const pids = runs.map(pidOf);
    const launched = await Promise.all(pids.map(async (pid) => launchedMs(await osReport(pid))));
    if (pids[0] === pids[1] || !(Math.abs(launched[0]! - launched[1]!) < 1000)) throw Error(`BLOCKED: the two crashes weren't two PIDs within a second: pids ${pids.join(', ')}, launched ${launched.join(', ')}`);
    console.log(`PROOF ${ID.ac3} pids ${pids.join(', ')}; ${runs.map((r) => `${r.run} kept pid ${String(signalCause(r)?.pid)}`).join('; ')}`);
    none(ownReportProblems(runs), 'each crash gets the report of its own PID');
    const planted = await Promise.all([runFixture(w, b, 'here', { plant: 'crash-report-by-name' }), runFixture(w, b, 'here', { plant: 'crash-report-by-name' })]);
    const problems = ownReportProblems(planted);
    console.log(`PROOF ${ID.ac3} crash-report-by-name: ${problems.join('; ')}`);
    caught(problems, /got the report of pid|kept no report/, 'the planted matcher by binary name fails');
  }, 180_000);
});

describe(`${ID.ac4} a crash report is scrubbed as all evidence is`, () => {
  it(`${ID.ac4} a report holding /Users/<name>/ and a token in an environment value is stored with both scrubbed`, async () => {
    const b = build('debug');
    const seam = tempDir('reports');
    const name = ['quill', 'marrow', randomBytes(2).toString('hex')].join('');
    const token = ['dh1650', randomBytes(16).toString('hex'), 'x'].join('');
    const pidFile = `pid-${tag()}`;
    const run = await withReports(seam, async () => {
      const running = runFixture(w, b, `here ${pidFile}`, { env: { DEPLOY_TOKEN: token } });
      running.catch(() => undefined);
      const pid = Number(await fileValue(join(b.dir, pidFile)));
      const os = await osReport(pid);
      crashReport(seam, os, (body) => {
        body.procPath = `/Users/${name}/src/app/crash`;
        body.asi = { crash: [`DEPLOY_TOKEN=${token}`] };
      });
      return running;
    });
    const pid = pidOf(run);
    const c = signalCause(run);
    console.log(`PROOF ${ID.ac4} ${endOf(run)}; kept ${short(c?.report?.text.replaceAll(token, '<token>').replaceAll(name, '<name>'), 400)}`);
    const problems: string[] = [];
    if (!c?.report) problems.push(c ? `${run.run} kept no report for pid ${pid}` : noReport(run));
    else {
      if (c.report.text.includes(name)) problems.push(`the stored report still holds the home folder /Users/${'<name>'}/`);
      if (c.report.text.includes(token)) problems.push('the stored report still holds the DEPLOY_TOKEN value');
      if (!c.report.text.includes(String(pid)) || !c.report.text.includes('SIGSEGV')) problems.push(`the stored report lost its pid ${pid} or SIGSEGV: ${short(c.report.text, 300)}`);
    }
    none(problems, 'the report is stored with the home folder and the token scrubbed');
  }, 120_000);
});
