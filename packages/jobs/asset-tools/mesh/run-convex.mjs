import { convex } from './convex.mjs';
import { serve } from './serve.mjs';

await serve('convex', (params, inputs) => convex(params, inputs.mesh));
