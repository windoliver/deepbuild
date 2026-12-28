import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, bakedPiece, buildPiece, failsNaming, message, none, openRelease, release, show, type Json, type Release, type Template,
} from './helpers.ts';

const LAMP: Template = { template: 'A paper lantern glowing {hue}.', slots: { hue: ['amber', 'blue'] }, per_minute: 6 };
const SHIPS = ['export'];

async function judgeFirst(plant?: string): Promise<string[]> {
  let world: Release;
  let live: Json;
  try {
    world = await openRelease(plant, [{ name: 'atelier' }]);
    live = buildPiece({ templates: { lamp: LAMP }, asks: [] });
  } catch (e) { return [message(e)]; }
  const out: string[] = [];
  const first = await release(world.w, { game: 'lantern', piece: live, model: 'atelier', ships: SHIPS });
  if (first.status === 'playable') out.push(`lantern's first release was marked playable with the live template lamp in its build: ${show(first)}`);
  else if (first.status !== 'refused' || first.template !== 'lamp') out.push(`lantern's first release, its build holding the live template lamp, wasn't refused naming lamp: ${show(first)}`);
  const baked = await release(world.w, { game: 'lantern', piece: bakedPiece(live), ships: SHIPS });
  if (baked.status !== 'playable' || baked.game !== 'lantern' || baked.release !== 1) out.push(`lantern's first release with baked pictures only wasn't marked playable as release 1: ${show(baked)}`);
  const next = await release(world.w, { game: 'lantern', piece: live, model: 'atelier', ships: SHIPS });
  if (next.status !== 'playable' || next.game !== 'lantern' || next.release !== 2) out.push(`lantern's next release, its build holding the live template lamp, wasn't marked playable as release 2: ${show(next)}`);
  return out;
}

describe(`${AC[8]} a game's first release ships baked pictures only, and live ones come in a later release`, () => {
  it(`${AC[8]} lantern's first release holding the live template lamp is refused naming lamp and isn't marked, its baked first release is release 1, and its next release holding lamp is release 2`, async () => {
    none(await judgeFirst(), 'the first release');
  }, TIMEOUT);

  it(`${AC[8]} the planted live-first-release-keeps, which marks a first release with a live template playable, fails it naming the template`, async () => {
    failsNaming(await judgeFirst('live-first-release-keeps'), /first release was marked playable with the live template lamp/, 'live-first-release-keeps');
  }, TIMEOUT);
});
