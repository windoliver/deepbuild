import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as of422 from '../422/helpers.ts';
import * as of424 from '../424/helpers.ts';
import * as of425 from '../425/helpers.ts';
import { bandDoc, levelDoc } from '../425/redraft/helpers.ts';

type Hashes = Record<string, string>;

export function fingerprintOfThisMachine(bin: string, out: string): of422.JsonObject {
  const [reply] = of422.runGpu(bin, out, [of422.goldenCall('castle-t0', join(of422.GOLDEN_STORE, 'castle-t0.png'))]);
  return of422.obj(reply!['fingerprint'], "the golden call's fingerprint");
}

function castleHashes(bin: string, out: string): Hashes {
  const castle = of422.castle();
  const view = { doc: castle.doc, look: castle.look, targets: ['final' as const], packs: of422.CASTLE_PACKS };
  const quarterTurns = castle.samples.map((s) => s.frame);
  const [shots, orbit] = of422.runGpu(bin, out, [
    of422.view3dCall({ ...view, size: castle.size, frames: Math.max(...quarterTurns) + 1, fps: of422.CASTLE_FPS, capture: quarterTurns }),
    of422.view3dCall({ ...view, size: [640, 400], frames: castle.seconds * 10, fps: 10, capture: 'every' }),
  ]);
  const drawn: Hashes = {};
  const frames = of422.framesOf(shots!, 'the castle');
  for (const { k, frame, t } of castle.samples) {
    const hash = of422.sha256(of422.readNamed(out, of422.frameAt(frames, frame, `the castle at ${t}`).final, 'png', `the castle at ${t}`));
    drawn[`422/golden/castle-t${k}`] = hash;
    drawn[`422/taste/castle-t${k}.png`] = hash;
  }
  const turn = of422.framesOf(orbit!, "the castle's orbit").map((f) => of422.readPng(out, f.final, `the orbit's frame ${f.frame}`));
  drawn['422/taste/castle-orbit.apng'] = of422.sha256(of422.encodeApng(turn, 10));
  return drawn;
}

function metalBallHashes(bin: string, out: string): Hashes {
  const side = (shot: string, sky: of422.JsonObject, light: of422.JsonObject | null): string => {
    const docs = [0, 0.5, 1].map((roughness) => {
      const id = `metal_r${String(Math.round(roughness * 100)).padStart(3, '0')}`;
      return of422.sphereDoc(`shot-${shot}-${id}`, id, { base_color: [1, 1, 1, 1], metallic: 1, roughness }, sky, light);
    });
    return of422.sha256(of422.encodePng(of422.sideBySide(of422.drawSpheres(bin, out, docs).map((d) => d.final))));
  };
  return {
    '422/taste/furnace-metal.png': side('furnace', of422.FURNACE_SKY, null),
    '422/taste/sunlit-metal.png': side('sun', of422.DARK_SKY, of422.sun(1, [0, 0, 0])),
  };
}

function cutawayHashes(bin: string, out: string): Hashes {
  const calls = {
    'engine-block.png': of424.view3dCall({ doc: of424.writeJson(out, 'engine', of424.engineDoc('shown', 0.3)), size: of424.ENGINE_SIZE, targets: ['final'] }),
    'cutaway-shells.png': of424.view3dCall({ doc: of424.writeJson(out, 'shells', of424.shellsDoc(0)), size: of424.SHELLS_SIZE, targets: ['final'], cutaway: of424.SHELLS_CUT }),
    'cutaway-section.png': of424.view3dCall({ doc: of424.writeJson(out, 'section', of424.sectionDoc()), size: of424.SECTION_SIZE, targets: ['final'], cutaway: of424.sectionCut(0) }),
    'additive-beams.png': of424.view3dCall({ doc: of424.writeJson(out, 'beams', of424.beamsDoc(0, { beams: 'add', wall: false })), size: of424.BEAMS_SIZE, targets: ['final'] }),
  };
  const replies = of424.runGpu(bin, out, Object.values(calls));
  return Object.fromEntries(Object.keys(calls).map((name, i) => [`424/taste/${name}`, of424.sha256(of424.readNamed(out, of424.only(replies[i]!, name).final, 'png', name))]));
}

function levelOfDetailHashes(shipped: string, metered: string, out: string): Hashes {
  const image = (hash: string | null, what: string): of425.Image => of425.decodePng(of425.readNamed(out, hash, 'png', what));
  const sideBySide = (images: of425.Image[]): string => of425.sha256(of425.encodePng(of425.sideBySide(images)));
  const view = { look: of425.LOOK, size: of425.BAND_SIZE, capture: 'every' as const, targets: ['final' as const] };

  const asset = join(out, 'rock.gltf');
  writeFileSync(asset, of425.rockGltf());
  const [simplified] = of425.runGpu(shipped, out, [{ call: 'simplify', asset, node: 0, levels: 'auto' }]);
  const rock = of425.simplifiedOf(simplified!, out, 'the simplify job');
  const levels = of425.writeJson(out, 'levels', levelDoc(rock.sha));
  const bands = of425.writeJson(out, 'bands', bandDoc());
  const zoomed = of425.bandItems();
  zoomed['cam'] = { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 0, elevation: 14, distance: 6 }, fov: 40, near: 0.1, far: 200 } };
  const orbit = of425.writeJson(out, 'orbit', of425.sessionDoc('orbit-425', of425.BAND_SIZE, zoomed, { channels: {
    turn: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '4s', value: 180, interp: 'linear' } } },
    zoom: { target: 'items/cam/params/orbit/distance', type: 'f32', keys: { k0: { t: '0s', value: 6, interp: 'linear' }, k1: { t: '2s', value: 30, interp: 'linear' }, k2: { t: '4s', value: 6, interp: 'linear' } } },
  } }));
  const draw = (call: of425.JsonObject, what: string): of425.Frame3[] => of425.framesOf(of425.runGpu(shipped, out, [call])[0]!, what);

  const firstAtLevel = new Map<number, of425.Frame3>();
  for (const f of draw(of425.view3dCall({ ...view, doc: levels, frames: of425.LEVEL_SWEEP.leg + 1, lod: true, assets: { [rock.sha]: rock.path } }), 'the level sweep')) {
    const level = f.lod?.find((row) => row.item === 'rock')?.level;
    if (typeof level === 'number' && !firstAtLevel.has(level)) firstAtLevel.set(level, f);
  }
  const rocks = [...firstAtLevel].sort(([a], [b]) => a - b).map(([level, f]) => image(f.final, `level ${level}`));

  const sweep = draw(of425.view3dCall({ ...view, doc: bands, frames: of425.BAND_SWEEP.leg + 1, lod: true }), 'the band sweep');
  const blendOf = (f: of425.Frame3): of425.Blend | null => f.lod?.find((row) => row.item === 'ball')?.blend ?? null;
  const offEven = (f: of425.Frame3): number => { const blend = blendOf(f)!; return Math.abs(blend.level / blend.of - 0.5); };
  const margin = sweep.filter((f) => blendOf(f) !== null);
  const evenest = margin.reduce((best, f) => (offEven(f) < offEven(best) ? f : best));
  const before = of425.frameAt(sweep, Math.max(0, margin[0]!.frame - 1), 'the band sweep');
  const after = of425.frameAt(sweep, Math.min(of425.BAND_SWEEP.leg, margin.at(-1)!.frame + 1), 'the band sweep');

  const [live] = of425.runGpu(metered, out, [of425.liveCall({ doc: of425.writeJson(out, 'showpiece', of425.showpiece(true)), frames: 140, charges: [{ from: 1, gpu_ms: 5 }], capture: [100, 140] })]);
  const views = of425.liveOf(live!, 'the climbing live view').views;
  const climbed = [100, 140].map((n) => image(views.find((v) => v.frame === n)?.final ?? null, `the live view at frame ${n}`));

  const turn = draw({ ...of425.view3dCall({ ...view, doc: orbit, frames: 4 * 24 + 1 }), fps: 24 }, 'the orbit and zoom');
  return {
    '425/taste/mesh-levels.png': sideBySide(rocks),
    '425/taste/band-blend.png': sideBySide([before, evenest, after].map((f) => image(f.final, `band sweep frame ${f.frame}`))),
    '425/taste/ladder-climb.png': sideBySide(climbed),
    '425/taste/orbit-zoom.apng': of425.sha256(of425.encodeApng(turn.map((f) => image(f.final, `the orbit's frame ${f.frame}`)), 24)),
  };
}

export const drawnHashes = (shipped: string, metered: string, out: string): Hashes => ({
  ...castleHashes(shipped, out),
  ...metalBallHashes(shipped, out),
  ...cutawayHashes(shipped, out),
  ...levelOfDetailHashes(shipped, metered, out),
});
