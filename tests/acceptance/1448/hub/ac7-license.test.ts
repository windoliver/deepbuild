import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, bakedPiece, buildPiece, failsNaming, message, none, openRelease, release, show, type Json, type Release, type Template,
} from './helpers.ts';

const SKY: Template = { template: 'A {weather} sky over the harbour.', slots: { weather: ['clear', 'stormy'] }, per_minute: 6 };
const REPORT_ONLY = { name: 'LicenseRef-acceptance-1448-report-only', allows: ['report'] };
const SHIPS = ['export', 'report', 'post'];
const FORBIDDEN = ['export', 'post'];

async function judgeLicense(plant?: string): Promise<string[]> {
  let world: Release;
  let live: Json;
  try {
    world = await openRelease(plant, [{ name: 'easel', license: REPORT_ONLY }, { name: 'atelier' }]);
    live = buildPiece({ templates: { sky: SKY }, asks: [] });
  } catch (e) { return [message(e)]; }
  const out: string[] = [];
  const first = await release(world.w, { game: 'harbour', piece: bakedPiece(live), ships: SHIPS });
  if (first.status !== 'playable' || first.release !== 1) return [`harbour's first release, with baked pictures only, wasn't marked playable as release 1: ${show(first)}`];
  const forbidden = await release(world.w, { game: 'harbour', piece: live, model: 'easel', ships: SHIPS });
  if (forbidden.status === 'playable') out.push(`harbour's release on easel, whose license ${REPORT_ONLY.name} allows only report, was marked playable shipping ${SHIPS.join(', ')}: ${show(forbidden)}`);
  else if (forbidden.status !== 'BLOCKED' || forbidden.license !== REPORT_ONLY.name || show([...(forbidden.ships ?? [])].sort()) !== show(FORBIDDEN)) {
    out.push(`harbour's release on easel wasn't BLOCKED naming the license ${REPORT_ONLY.name} and the ships it forbids, ${FORBIDDEN.join(' and ')}: ${show(forbidden)}`);
  }
  const allowed = await release(world.w, { game: 'harbour', piece: live, model: 'atelier', ships: SHIPS });
  if (allowed.status !== 'playable' || allowed.release !== 2) out.push(`harbour's release on atelier, whose license allows all three, wasn't marked playable as release 2: ${show(allowed)}`);
  return out;
}

describe(`${AC[7]} a model's license must allow what the brief ships before a build is marked playable`, () => {
  it(`${AC[7]} a release of a live build on a model whose license allows only report, shipping export, report and post, is BLOCKED naming the license and export and post, and isn't marked; the same build on a model whose license allows all three is release 2`, async () => {
    none(await judgeLicense(), 'the model license before playable');
  }, TIMEOUT);

  it(`${AC[7]} the planted live-license-unchecked, which never reads the model's license, fails it with the forbidden release marked playable`, async () => {
    failsNaming(await judgeLicense('live-license-unchecked'), /allows only report, was marked playable/, 'live-license-unchecked');
  }, TIMEOUT);
});
