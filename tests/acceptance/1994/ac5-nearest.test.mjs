import { after, test } from 'node:test';
import {
  CHECKER_TEXELS, ITEM, TEST_MS, blocked, checkerGlb, checkerProblems, checkerTexel, distinctColors, frameOf, glbJson, holds, judgeFails, judgePasses, mapProblems,
  none, replies, sceneCall, tidy,
} from './helpers.mjs';

const AC5 = 'AC5 #1994.cf487e59';

after(tidy);

const TEXELS = CHECKER_TEXELS;
const FRAME = 256;
const CELL = FRAME / TEXELS;
const texel = checkerTexel;
const NEAREST = 9728;
const LINEAR = 9729;

function saysItsCriterion(glb, magFilter) {
  const { samplers, textures, materials } = glbJson(glb);
  holds(materials[0].pbrMetallicRoughness.baseColorTexture.index === 0 && textures[0].sampler === 0 && samplers[0].magFilter === magFilter, `the file's base color samples with magFilter ${magFilter}`);
  holds(materials[0].extensions?.KHR_materials_unlit !== undefined, 'its quad is unlit');
}

function drawnChecker(blends) {
  const rgb = new Uint8Array(FRAME * FRAME * 3);
  const wrapped = (at) => ((at % TEXELS) + TEXELS) % TEXELS;
  for (let y = 0; y < FRAME; y++) {
    for (let x = 0; x < FRAME; x++) {
      const [u, v] = [(x + 0.5) / CELL - 0.5, (y + 0.5) / CELL - 0.5];
      const [left, top] = [Math.floor(u), Math.floor(v)];
      const [across, down] = [u - left, v - top];
      const mixed = [0, 1, 2].map((channel) => {
        const at = (dx, dy) => texel(wrapped(left + dx), wrapped(top + dy))[channel];
        return Math.round((at(0, 0) * (1 - across) + at(1, 0) * across) * (1 - down) + (at(0, 1) * (1 - across) + at(1, 1) * across) * down);
      });
      rgb.set(blends ? mixed : texel(Math.floor(x / CELL), Math.floor(y / CELL)), (y * FRAME + x) * 3);
    }
  }
  return { width: FRAME, height: FRAME, rgb };
}

const flatFrame = { width: FRAME, height: FRAME, rgb: new Uint8Array(FRAME * FRAME * 3) };

const moreThanTwo = (image, who) => {
  const colors = distinctColors(image);
  return colors > 2 ? [] : [`${who} holds ${colors} distinct colors, not more than 2`];
};

const imports = (map) => ({ frames: [{ frame: 0 }], imports: [{ item: ITEM, sha256: '', materials: [{ index: 0, name: null, params: { unlit: true, maps: { base_color: map } } }], textures: [], dropped: [] }] });
const MAP = { sha256: '', uv: 'uv0', transform: { offset: [0, 0], scale: [1, 1], rotation: 0 }, wrap: 'repeat' };

test(`${AC5} a .glb whose base color is a 4 by 4 two-color checker with magFilter 9728 imports with filter: nearest on that map`, { timeout: TEST_MS }, () => {
  const glb = checkerGlb({ magFilter: NEAREST });
  saysItsCriterion(glb, NEAREST);

  const who = 'the checker with magFilter 9728';
  judgePasses(mapProblems(imports({ ...MAP, filter: 'nearest' }), true, who), 'an import that keeps filter: nearest on the map');
  judgeFails(mapProblems(imports(MAP), true, who), 'imports with filter undefined on its base color map, not nearest', 'an import that ignores the filter');
  judgeFails(mapProblems(imports({ ...MAP, filter: 'linear' }), true, who), 'imports with filter "linear" on its base color map, not nearest', 'an import that reads the filter as linear');
  judgeFails(mapProblems({ frames: [{ frame: 0 }], imports: [{ item: ITEM, materials: [{ index: 0, params: { maps: {} } }] }] }, true, who), 'keeps no base color map', 'an import that drops the map');

  const { replies: [reply] } = replies([sceneCall(glb, 'checker-nearest')]);
  none(mapProblems(reply, true, who), who);
});

test(`${AC5} on an unlit quad that fills a 256 by 256 frame seen straight on, the frame of the file with magFilter 9728 holds exactly 2 distinct colors, each cell 64 by 64 px, and the same file with magFilter 9729 holds more than 2`, { timeout: TEST_MS }, () => {
  const [nearest, linear] = [checkerGlb({ magFilter: NEAREST }), checkerGlb({ magFilter: LINEAR })];
  saysItsCriterion(nearest, NEAREST);
  saysItsCriterion(linear, LINEAR);

  const [first, second] = ['the frame of the file with magFilter 9728', 'the frame of the same file with magFilter 9729'];
  judgePasses(checkerProblems(drawnChecker(false), TEXELS, CELL, first), 'a frame that draws each texel as one 64 by 64 px cell');
  judgeFails(checkerProblems(drawnChecker(true), TEXELS, CELL, first), 'distinct colors, not exactly 2', 'an import that ignores the filter, whose frame blends the texels');
  judgeFails(checkerProblems(flatFrame, TEXELS, CELL, first), 'holds 1 distinct colors, not exactly 2', 'a frame that drew nothing');
  judgePasses(moreThanTwo(drawnChecker(true), second), 'a frame that blends the texels');
  judgeFails(moreThanTwo(drawnChecker(false), second), 'holds 2 distinct colors, not more than 2', 'a frame that draws every map nearest');
  judgeFails(moreThanTwo(flatFrame, second), 'holds 1 distinct colors, not more than 2', 'a frame that drew nothing');

  if (process.platform !== 'darwin') blocked(`the frame is drawn on a Mac's Metal device, and this machine is ${process.platform}; run this test on the Mac`);
  const view = { size: [FRAME, FRAME], viewWidth: 2, targets: ['final'] };
  const { out, replies: [drawnNearest, drawnLinear] } = replies([sceneCall(nearest, 'checker-nearest', view), sceneCall(linear, 'checker-linear', view)], 'gpu');
  none([...checkerProblems(frameOf(out, drawnNearest, first), TEXELS, CELL, first), ...moreThanTwo(frameOf(out, drawnLinear, second), second)], 'the frames of the two checkers');
});
