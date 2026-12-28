import { describe, it } from 'vitest';
import { failsNaming, khronos, none, requireMetal, sha256, useDir, useGpu } from '../../428/helpers.ts';
import {
  ID, MADE_HERE, ROLES_VIEW, THICKNESS_FROM_SRGB, THICKNESS_INPUT, attenuationProblems, draw, roleProblems, rolesDoc, writeRoleFixture,
} from './helpers.ts';
import { imageBytes, list } from '../../428/reference.ts';

const bin = useGpu();
const dir = useDir();

describe(`${ID} lobe textures decode by role`, () => {
  it(`${ID} iridescence thickness, roughness, anisotropy and specular strength textures decode as linear data and sheen color and specular color textures from sRGB: each draws as the factor its texel decodes to and is held in a format of its role's space`, () => {
    requireMetal();
    const out = dir();
    const fx = writeRoleFixture(out);
    const d = draw(bin(), out, 'lobe-textures-by-role', rolesDoc(fx.sha), ROLES_VIEW, { assets: { [fx.sha]: fx.path }, licenses: { [fx.sha]: MADE_HERE } });
    none(roleProblems(d, fx), 'each lobe texture against its factor twins');
  }, 1_800_000);

  it(`${ID} AttenuationTest's thickness texture decodes as linear data, each block drawing as the R2 block whose thickness factor its texel encodes; the planted thickness_from_srgb fails, naming the texture`, async () => {
    requireMetal();
    const out = dir();
    const f = await khronos('AttenuationTest', out);
    none(attenuationProblems(bin(), out, f), 'AttenuationTest');
    const thickness = list(f.gltf, 'images').findIndex((im) => im['name'] === 'ThicknessTexture');
    const sha = sha256(imageBytes(f.gltf, thickness));
    failsNaming(attenuationProblems(bin(), out, f, THICKNESS_FROM_SRGB), [THICKNESS_INPUT, sha], `--planted ${THICKNESS_FROM_SRGB}`);
  }, 3_600_000);
});
