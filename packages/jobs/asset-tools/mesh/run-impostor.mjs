import { impostor } from './impostor.mjs';
import { serve } from './serve.mjs';

await serve('impostor', (params, inputs) => impostor(params, inputs.mesh));
