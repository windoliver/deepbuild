import { retarget } from './retarget.mjs';
import { serve } from './serve.mjs';

await serve('retarget', (params, inputs) => retarget(params, inputs));
