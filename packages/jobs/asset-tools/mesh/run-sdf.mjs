import { sdf } from './sdf.mjs';
import { serve } from './serve.mjs';

await serve('mesh.sdf', (params, inputs) => sdf(params, inputs.mesh));
