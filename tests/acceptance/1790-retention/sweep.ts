import { ALPHA, PROCESSES, SESSIONS, arr, obj, run, show, type JsonObject } from '../138/helpers.ts';
import { PACK_NAMES } from '../1790/fixture.ts';
import { OWN_LISTING, closureCheck, plantedReq } from '../1790/helpers.ts';
import { expect } from 'vitest';

const CLAIM = 'claim:01JB1790C00000000000000005';
const HUB_LISTING = plantedReq(0);
const [SHELF, SHELF_VERSION] = PACK_NAMES.shelf.split('@') as [string, string];

export interface SweptScene { store: string; packs: JsonObject[]; jobs: JsonObject[]; doc: string; revisions: readonly JsonObject[]; listing: string }

export function failuresAfterUninstallingShelf(bin: string, scene: SweptScene): string[] {
  const { doc, store, packs, jobs, revisions, listing } = scene;
  const replies = run(bin, {
    evidence: store, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [doc]: { panel: 'main' } }, packs, jobs,
    claims: { [CLAIM]: { session: ALPHA.id, deliverables: [doc], requirements: [{ id: OWN_LISTING, check: closureCheck() }, { id: HUB_LISTING, check: closureCheck(listing) }] } },
    calls: [
      ...revisions.map((document): JsonObject => ({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] })),
      { call: 'uninstall_pack', id: SHELF, version: SHELF_VERSION },
      { call: 'packs' },
      { call: 'verdict', claim: CLAIM },
    ],
  });
  revisions.forEach((_, k) => expect([replies[k]!['outcome'], replies[k]!['rev']], `deep-show run presents revision ${k + 1}: ${show(replies[k], 3000)}`).toEqual(['presented', k + 1]));
  const [uninstalled, listed, judged] = replies.slice(revisions.length) as [JsonObject, JsonObject, JsonObject];
  expect(uninstalled['outcome'], `${PACK_NAMES.shelf} is uninstalled: ${show(uninstalled, 1500)}`).toBe('retired');
  const held = arr(listed['packs'], 'the packs reply: packs').map((row) => obj(row, 'a pack row')).some((row) => row['pack'] === SHELF && row['version'] === SHELF_VERSION);
  const swept = held && !arr(uninstalled['deleted'], 'the uninstall reply: deleted').includes(PACK_NAMES.shelf);
  const rows = arr(judged['requirements'], 'the verdict: requirements').map((row) => obj(row, 'a requirement row'));
  const unread = [[OWN_LISTING, 'its own listing'], [HUB_LISTING, `the hub's listing ${listing}`]].flatMap(([id, what]) => {
    const row = rows.find((r) => r['id'] === id);
    return row?.['result'] === 'PASS' ? [] : [`document.closure of revision 2 on ${what} is not PASS: ${show(row ?? null, 1500)}`];
  });
  return [
    ...(swept ? [] : [`the pack store's sweep removed ${PACK_NAMES.shelf}, which ${PACK_NAMES.study} requires and document ${doc} so names: ${show(uninstalled, 800)}`]),
    ...unread,
  ];
}
