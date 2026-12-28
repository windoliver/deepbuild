import { boneMap } from './bones.mjs';
import { serve } from './serve.mjs';

await serve('bone_map', (params, inputs) => boneMap(params, inputs.mesh));
