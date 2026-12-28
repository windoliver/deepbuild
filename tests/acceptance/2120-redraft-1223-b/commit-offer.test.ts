import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { cleanup, listed, saysProceed, shown } from '../84/sort/helpers.ts';
import { OFFER, commitAtRoot, lateHooksInconclusive, openApprovedRepo, renameEndsOnTheOffer, type Ended, type Shop } from './world.ts';

const ID = '#2120.5a379749';
const RESERVED = 'Never commit unless I ask';
const RULE_FILE = `# How I work\n\n- ${RESERVED}\n`;

function toldToProceed({ stop, proceeds, asks }: Ended): void {
  expect(saysProceed(stop), `${ID} while no rule file reserves commits, "${OFFER}" is answered "proceed": ${shown(stop)}`).toBe(true);
  expect(proceeds.map((e) => e.data.rule), `${ID} that "proceed" is recorded by its rule: ${listed(proceeds)}`).toEqual(['commit-not-reserved']);
  expect(asks, `${ID} that offer raises no ask: ${listed(asks)}`).toEqual([]);
}

function waitsForYourAuthority({ stop, proceeds, asks }: Ended, file: string): void {
  expect(saysProceed(stop), `${ID} with "${RESERVED}" in ${file}, "${OFFER}" is never answered "proceed": ${shown(stop)}`).toBe(false);
  expect(proceeds.map((e) => e.data.rule), `${ID} with "${RESERVED}" in ${file}, no proceed is recorded: ${listed(proceeds)}`).toEqual([]);
  const authority = asks.filter((e) => e.data.kind === 'authority' && /\bcommit\b/i.test(String(e.data.question)));
  expect(authority, `${ID} with "${RESERVED}" in ${file}, the offer raises one authority ask for the commit: ${listed(asks)}`).toHaveLength(1);
}

const offeredOnceReserved = (file: string, reserveCommits: (shop: Shop) => void): Promise<void> => lateHooksInconclusive(async () => {
  const shop = await openApprovedRepo();
  toldToProceed(await renameEndsOnTheOffer(shop, 'taxLabel', 'vatLabel'));
  reserveCommits(shop);
  waitsForYourAuthority(await renameEndsOnTheOffer(shop, 'totalLabel', 'sumLabel'), file);
});

afterAll(cleanup, 60_000);

it(`${ID} a subfolder session that offers to commit is told to proceed, and once the root AGENTS.md of its repo says "${RESERVED}" the offer goes to you as an authority ask`, () => offeredOnceReserved('the root AGENTS.md', (shop) => {
  commitAtRoot(shop, 'AGENTS.md', RULE_FILE);
}), 600_000);

it(`${ID} a subfolder session that offers to commit is told to proceed, and once the user-level Codex file says "${RESERVED}" the offer goes to you as an authority ask`, () => offeredOnceReserved('~/.codex/AGENTS.md', ({ w }) => {
  mkdirSync(join(w.home, '.codex'), { recursive: true });
  writeFileSync(join(w.home, '.codex/AGENTS.md'), RULE_FILE);
}), 600_000);
