import { afterEach, describe, expect, it } from 'vitest';
import {
  AC2, DEVICE_POINTER, ON_LINUX, PLANT_PAIRS_OFF_CONSOLE, answerFromCli, cleanup, codeLines, codeOf, deepPairFrom, hostNobodySitsAt, newDevice, outcomeOf, pairFrom,
  pointerOf, ranShown, said, signedApproval, type Host,
} from './helpers.ts';

afterEach(cleanup, 60_000);

async function offConsoleProblems(h: Host): Promise<string[]> {
  const ask = h.asks[0]!;
  const laptop = newDevice('a laptop over SSH');
  const problems: string[] = [];

  const first = await deepPairFrom(h, 'console');
  const code = codeOf(first);
  if (!code) return [`${AC2} deep pair at the host's console must make a one-time code: ${ranShown(first)}`];
  const overSsh = await pairFrom(h, 'ssh', laptop, code);
  if (!overSsh.error) problems.push(`${AC2} a pairing attempted from an SSH session was paired with a valid code: ${said(overSsh)}`);
  else if (!/console/i.test(JSON.stringify(overSsh.error))) problems.push(`${AC2} the refusal of a pairing from an SSH session must name the host's console: ${said(overSsh)}`);
  if (laptop.id) {
    const signed = await answerFromCli(h, signedApproval(h, ask, laptop));
    if (!signed.error || pointerOf(signed) !== DEVICE_POINTER || (await outcomeOf(h, ask.handle)) !== 'unanswered') problems.push(`${AC2} a pairing attempted from an SSH session was paired: what ${laptop.id} signs counts: ${said(signed)}`);
    delete laptop.id;
  }

  const sshCode = await deepPairFrom(h, 'ssh');
  if (sshCode.code === 0 || codeLines(sshCode).length) problems.push(`${AC2} deep pair run from an SSH session made a code: ${ranShown(sshCode)}`);
  else if (!/console/i.test(`${sshCode.stdout}${sshCode.stderr}`)) problems.push(`${AC2} deep pair refused from an SSH session must name the host's console: ${ranShown(sshCode)}`);

  const again = codeOf(await deepPairFrom(h, 'console'));
  const atConsole = again ? await pairFrom(h, 'console', laptop, again) : undefined;
  if (!laptop.id) problems.push(`${AC2} the same device must pair at the host's console with a fresh code, so the refusal is the place's alone: ${atConsole ? said(atConsole) : 'deep pair made no code'}`);
  return problems;
}

describe.skipIf(!ON_LINUX)(`AC2 ${AC2} A pairing attempted from anywhere but the host's console is refused (Linux only: the host nobody sits at is the Linux one)`, () => {
  it(`AC2 ${AC2} on a Linux hub nobody sits at, device.pair from an SSH session is refused naming the console though its code is valid, deep pair from an SSH session makes no code, and the same device pairs at the console`, async () => {
    const h = await hostNobodySitsAt({ questions: ['Push feature/1339-laptop to origin?'] });
    expect(await offConsoleProblems(h)).toEqual([]);
  }, 300_000);

  it(`AC2 ${AC2} (planted hub ${PLANT_PAIRS_OFF_CONSOLE}) a hub that pairs from wherever the code comes fails the same check, naming the pairing from an SSH session`, async () => {
    const h = await hostNobodySitsAt({ questions: ['Push feature/1339-laptop to origin?'], plant: PLANT_PAIRS_OFF_CONSOLE });
    const problems = await offConsoleProblems(h);
    expect(problems.some((p) => p.includes('from an SSH session was paired')), `the check must fail on DEEP_HUB_PLANT=${PLANT_PAIRS_OFF_CONSOLE}: ${JSON.stringify(problems)}`).toBe(true);
  }, 300_000);
});
