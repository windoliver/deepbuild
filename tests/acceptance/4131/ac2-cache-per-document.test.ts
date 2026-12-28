import { describe, expect, it } from 'vitest';
import {
  DOC, SHARED_LABEL, labelBoard, presented, scenario, shareFailures, sharedRuns, show, showRun, useEvidence, useRelease,
} from '../856/helpers.ts';
import { AC } from './helpers.ts';

useRelease('deep-show');
const evidence = useEvidence();
const TIMEOUT = 1_800_000;

function sharedLabelRuns(planted?: string): ReturnType<typeof sharedRuns> {
  const replies = showRun(scenario(evidence(), [
    show(DOC.a, labelBoard('ink')),
    show(DOC.b, labelBoard('muted')),
    { call: 'shaped_runs', text: SHARED_LABEL },
  ]), planted);
  presented(replies[0]!, 'the first board');
  presented(replies[1]!, 'the second board');
  return sharedRuns(replies[2]!, 'shaped_runs');
}

describe(`${AC[2]} #856's planted cache per document still fails its check, and its twin still passes`, () => {
  it(`${AC[2]} deep-show run --planted run_per_document fails #856's shared-label check, naming the runs and the times the label was shaped`, () => {
    const failures = shareFailures(sharedLabelRuns('run_per_document'));
    expect(failures.length, 'the planted cache per document fails the shared-label check').toBeGreaterThan(0);
    expect(failures.join('\n'), 'the failure names the runs and the shapings').toMatch(/holds 2 runs of .* for two documents|shaped 2 times for two documents/);
  }, TIMEOUT);

  it(`${AC[2]} deep-show run with no plant, the twin, passes #856's shared-label check: two documents share one run, shaped once`, () => {
    expect(shareFailures(sharedLabelRuns()), 'the label\'s runs with no plant').toEqual([]);
  }, TIMEOUT);
});
