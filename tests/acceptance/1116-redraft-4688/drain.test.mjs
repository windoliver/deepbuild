import assert from 'node:assert/strict';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { CORES, IDLE_UNDER_LOAD, SLOW, ask, dump, fixture, issueBody, marked, marksOf, merge, openWindow, sandbox, tableLog, until, windowAsked, windowEntry, writeIssue } from './helpers.mjs';

const NUMBER = 9511;
const HELD_S = 12; // deadline: the held grants outlast the window's five-second reading, so only a drain keeps the window waiting
const box = sandbox(after);

async function play() {
  const repo = fixture(box, [NUMBER]);
  writeIssue(box, NUMBER, issueBody(NUMBER));
  await marked(box, repo);
  merge(repo, { branch: 'drained', from: repo.head(), number: NUMBER, files: { 'notes/drained.md': 'A note.\n' } });
  const held = ['build', 'test'].map((cls) => ask(box, repo, cls, { name: `held-${cls}`, seconds: HELD_S, wait: 1 })); // deadline: nothing is held yet, so each is granted at once
  await until('both held grants starting their commands', () => held.every((run) => marksOf(run.marks).length), 60_000); // deadline: two grants on an empty table
  const samples = join(box.dir, 'drain.samples');
  const window = openWindow(box, repo, IDLE_UNDER_LOAD, { wait: 0.5, samples }); // deadline: the held grants' 12 s, the five-second reading, and room
  await until("the window's request in the table, or its end", () => windowAsked(box, window) || window.done, 60_000); // deadline: one request written to an isolated table
  const draining = ask(box, repo, 'build', { name: 'asked-while-draining', seconds: 0, wait: 2 }); // deadline: a wait does not run down while a window is open
  await until("the window's first sample, or its end", () => marksOf(samples).length || window.done, 120_000); // deadline: the drain, then one commit's copies
  const during = window.done ? null : ask(box, repo, 'build', { name: 'asked-in-window', seconds: 0, wait: 0.05 }); // deadline: shorter than the window left to run, so only a wait held still by the window lets it start
  await window.ended;
  await Promise.all([...held, draining, during].filter(Boolean).map((run) => run.ended));
  return { window, held, draining, during, samples: marksOf(samples), log: tableLog(box) };
}
let played;
const scene = () => (played ??= play());

function opened(s) {
  assert.equal(s.window.status, 0, `${s.window.name} must open with every slot drained and ${IDLE_UNDER_LOAD.idle} of ${CORES} cores idle, though the load reads ${IDLE_UNDER_LOAD.load}, and end 0\n${dump(box, s.window)}`);
  const open = windowEntry(s.log, 'window-open', s.window), close = windowEntry(s.log, 'window-close', s.window);
  const first = s.samples.find(({ what }) => what === 'start'), last = s.samples.findLast(({ what }) => what === 'end');
  assert.ok(open && close && first && last, `${s.window.name} left no window-open, window-close or sample\n${dump(box, s.window)}`);
  return { open: Date.parse(open.at), close: Date.parse(close.at), first: first.at, last: last.at };
}

const startOf = (run) => marksOf(run.marks).find(({ what }) => what === 'start');

test("#1116.8a08ae16 a window drains every slot before its first sample and reopens after its last", SLOW, async () => {
  const s = await scene();
  const w = opened(s);
  for (const run of s.held) {
    const end = marksOf(run.marks).find(({ what }) => what === 'end');
    assert.ok(end && end.at <= w.first, `${run.name}, holding its grant when the window asked, ended at ${end?.at ?? 'no time'}, after the window's first sample at ${w.first}\n${dump(box, s.window, run)}`);
  }
  assert.ok(s.draining.asked < w.open, `${s.draining.name} was asked at ${s.draining.asked}, not while the window drained (it opened at ${w.open})`);
  assert.ok(s.during, `${s.window.name} ended before a build could be asked inside it\n${dump(box, s.window)}`);
  for (const run of [s.draining, s.during]) {
    const started = startOf(run);
    assert.ok(started, `${run.name} never started its command once the window ended\n${dump(box, s.window, run)}`);
    assert.ok(started.at >= w.last, `${run.name} started at ${started.at}, before the window's last sample ended at ${w.last}\n${dump(box, s.window, run)}`);
  }
});

test("#1116.96a59f57 an agent's build requested during a window starts within a minute of the window ending", SLOW, async () => {
  const s = await scene();
  const w = opened(s);
  const run = s.during;
  assert.ok(run && run.asked > w.open && run.asked < w.close, `no build was asked while the window was open (${w.open} to ${w.close})\n${dump(box, s.window)}`);
  const started = startOf(run);
  assert.ok(started, `${run.name}, asked during the window, never started; it ended ${run.status}\n${dump(box, s.window, run)}`);
  assert.ok(started.at >= w.close && started.at - w.close <= 60_000, `${run.name} started ${(started.at - w.close) / 1000} s after the window ended, not within the minute after it\n${dump(box, s.window, run)}`);
});
