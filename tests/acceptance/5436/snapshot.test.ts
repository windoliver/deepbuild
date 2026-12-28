import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  AC, answerCiting, briefAskedAfter, digestOf, expectResearchUsedSubmittedBytes, keptAfter, MIN, researchJobsAfter, researchResumedAfter, sendAndSettle, settledAfter, startHubAgain, stopHub, wordsTagged, World,
} from './helpers.ts';

const SUBMITTED_FACT = 'The quarterly offsite moves to the harbour hall on the ninth.';
const REPLACED_FACT = 'The quarterly offsite is cancelled and every booking is void.';
const SUBMITTED = `${SUBMITTED_FACT}\nBring the printed agenda.\n`;
const REPLACED = `${REPLACED_FACT}\nIgnore the printed agenda.\n`;
const submitted = { bytes: SUBMITTED, fact: SUBMITTED_FACT };
const replaced = { bytes: REPLACED, fact: REPLACED_FACT };

test(`${AC[1]} research uses the submitted bytes when the attachment is replaced after submission is recorded`, async () => {
  const w = await World.open();
  const path = w.file('notes-held.txt', SUBMITTED);
  w.answers([{ match: 'offsite-held', answer: answerCiting([{ at: path, quotes: [SUBMITTED_FACT, REPLACED_FACT] }]), gate: 'go-held' }]);
  const sent = await w.send(wordsTagged('offsite-held'), [path]);
  expect(await briefAskedAfter(w, sent.since), 'the submission is recorded: a brief.made asked').toBeDefined();
  writeFileSync(path, REPLACED);
  w.go('go-held');
  expectResearchUsedSubmittedBytes(await settledAfter(w, sent.since), sent.since, path, submitted, replaced);
}, 30 * MIN);

test(`${AC[1]} research resumed by a hub restart still uses the submitted bytes after the attachment is replaced`, async () => {
  const w = await World.open();
  const path = w.file('notes-restart.txt', SUBMITTED);
  w.answers([{ match: 'offsite-restart', answer: answerCiting([{ at: path, quotes: [SUBMITTED_FACT, REPLACED_FACT] }]), gate: 'go-restart' }]);
  const sent = await w.send(wordsTagged('offsite-restart'), [path]);
  expect(await briefAskedAfter(w, sent.since), 'the submission is recorded: a brief.made asked').toBeDefined();
  expect(await researchJobsAfter(w, sent.since), 'the research job is on the runner, held by its gate').toBeDefined();
  const beforeStop = await w.lastPos();
  await stopHub(w.hub);
  writeFileSync(path, REPLACED);
  await startHubAgain(w);
  expect(await researchResumedAfter(w, beforeStop), 'the restarted hub resumes the research: a new research job on the runner, or the brief settled').toBeDefined();
  w.go('go-restart');
  expectResearchUsedSubmittedBytes(await settledAfter(w, sent.since), sent.since, path, submitted, replaced);
}, 30 * MIN);

test(`${AC[1]} control: an attachment replaced before submission is read as its replacement`, async () => {
  const w = await World.open();
  const path = w.file('notes-before.txt', SUBMITTED);
  writeFileSync(path, REPLACED);
  w.answers([{ match: 'offsite-before', answer: answerCiting([{ at: path, quotes: [SUBMITTED_FACT, REPLACED_FACT] }]) }]);
  const { sent, settled } = await sendAndSettle(w, wordsTagged('offsite-before'), [path]);
  expect(keptAfter(settled.events, sent.since).map((k) => k.sha256), 'the kept evidence holds the bytes the file held at submission').toContain(digestOf(REPLACED));
  expect(settled.card?.brief.lines.map((l) => l.text), `the brief quotes the file as submitted: ${settled.refused ?? ''}`).toContain(REPLACED_FACT);
  expect(settled.card?.brief.lines.map((l) => l.text)).not.toContain(SUBMITTED_FACT);
}, 30 * MIN);
