// #1854: a pi session's builds and test suites run under the heavy-command lease. Real pi 1.4.0 in RPC mode with the
// package under test, the real hub and deep-hook built from this checkout; the model is #40's scripted provider and
// `cargo` a stand-in (README). Each test is its own session and its own hub.
import { describe, expect, it } from 'vitest';
import {
  AC1, AC2, AC3, bash, FOCUSED, LEASED, leasedForm, openWorld, prompt, resultText, shownLeases, shownRuns, slotsOf, WORKSPACE,
} from './helpers.ts';

const TIMEOUT = 1_200_000;

describe('#1854 a pi session\'s heavy commands run under the lease', () => {
  it(`${AC1} with the hub up, a pi session's \`${WORKSPACE}\` is denied once with its \`deep lease\` form, and the retry runs under the lease`, async () => {
    const steps = [bash(WORKSPACE), { text: 'DeepBuild answered.' }];
    const w = await openWorld(steps);
    try {
      const [first] = await prompt(w, 'Run the whole test suite.');
      expect(first, `pi ran no tool call for \`${WORKSPACE}\`: ${w.pi.stderr().slice(-500)}`).toBeDefined();
      const call = `${String(first!.toolCallId)} \`${WORKSPACE}\``;
      const reason = resultText(first);
      expect(first!.isError, `the pi session's call ${call} ran unleased with the hub up: it wasn't denied with its \`deep lease\` form, and ran as typed (stand-in runs: ${shownRuns(w.runs)}); its result: ${JSON.stringify(reason.slice(0, 400))}`).toBe(true);
      const form = leasedForm(reason);
      expect(form, `the deny of ${call} must give the \`deep lease\` form to run instead, in backticks: ${JSON.stringify(reason.slice(0, 600))}`).toBeDefined();
      expect(form, `the \`deep lease\` form the deny of ${call} gives runs the command the session asked for`).toContain(WORKSPACE);
      expect(w.runs, `the denied call ${call} must not run: ${shownRuns(w.runs)}`).toHaveLength(0);

      // The session's next call is the command the deny gave.
      w.script([...steps, bash(form!), { text: 'Done.' }]);
      const [retry] = await prompt(w, 'Run the command DeepBuild gave.');
      expect(retry, `pi ran no retry \`${form}\``).toBeDefined();
      const retried = `${String(retry!.toolCallId)} \`${form}\``;
      expect(retry!.isError, `the retry ${retried} must run, not be denied again: ${JSON.stringify(resultText(retry).slice(0, 600))}`).toBe(false);
      expect(w.runs.map((r) => r.args), `the retry ${retried} runs \`${WORKSPACE}\` once: ${shownRuns(w.runs)}`).toEqual(['test --workspace']);
      const slots = slotsOf(w.runs[0]!.held, w.pi.session);
      expect(slots.length, `the retry ${retried} must run under the lease: a cpu.slot held by its session (session:${w.pi.session}) while it ran; the record held ${shownLeases(w.runs[0]!.held)}`).toBeGreaterThanOrEqual(1);
      expect(resultText(retry), `the retry ${retried} runs to its end and its output reaches the session`).toContain('test result: ok');
    } finally {
      await w.stop();
    }
  }, TIMEOUT);

  it(`${AC2} a \`${FOCUSED}\` from the same session, which matches no shipped entry, runs as written`, async () => {
    const w = await openWorld([bash(WORKSPACE), bash(FOCUSED), { text: 'Done.' }]);
    try {
      const ends = await prompt(w, 'Run the whole suite, then the tests of `one`.');
      const focused = ends[1];
      expect(focused, `pi ran no second call \`${FOCUSED}\`: tool ends ${JSON.stringify(ends.map((e) => e.toolCallId))}`).toBeDefined();
      const call = `${String(focused!.toolCallId)} \`${FOCUSED}\``;
      expect(focused!.isError, `the focused call ${call} matches no shipped entry, so it must run as written, not be denied: ${JSON.stringify(resultText(focused).slice(0, 600))}`).toBe(false);
      const ran = w.runs.filter((r) => r.args === 'test -p one');
      expect(ran, `the focused call ${call} must run once, as typed: ${shownRuns(w.runs)}`).toHaveLength(1);
      expect(slotsOf(ran[0]!.held, w.pi.session), `the focused call ${call} must run as written, unleased: its session held ${shownLeases(ran[0]!.held)} while it ran`).toHaveLength(0);
      expect(resultText(focused), `the focused call ${call} runs to its end and its output reaches the session`).toContain('test result: ok');
    } finally {
      await w.stop();
    }
  }, TIMEOUT);

  it(`${AC3} a call already under \`deep lease\` is let through`, async () => {
    const w = await openWorld([bash(LEASED), { text: 'Done.' }]);
    try {
      const [end] = await prompt(w, 'Run the whole test suite under the lease.');
      expect(end, `pi ran no tool call for \`${LEASED}\``).toBeDefined();
      const call = `${String(end!.toolCallId)} \`${LEASED}\``;
      expect(end!.isError, `the call ${call} is already under \`deep lease\`, so it must be let through, not denied: ${JSON.stringify(resultText(end).slice(0, 600))}`).toBe(false);
      expect(w.runs.map((r) => r.args), `the call ${call} runs \`${WORKSPACE}\` once: ${shownRuns(w.runs)}`).toEqual(['test --workspace']);
      expect(slotsOf(w.runs[0]!.held, w.pi.session).length, `the call ${call} runs under its own lease: a cpu.slot held by its session (session:${w.pi.session}); the record held ${shownLeases(w.runs[0]!.held)}`).toBeGreaterThanOrEqual(1);
      expect(resultText(end), `the call ${call} runs to its end and its output reaches the session`).toContain('test result: ok');
    } finally {
      await w.stop();
    }
  }, TIMEOUT);
});
