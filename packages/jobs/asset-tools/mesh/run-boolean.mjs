import { boolean } from './boolean.mjs';
import { serve } from './serve.mjs';

await serve('boolean', (params, inputs) => boolean(params, inputs.base, inputs.with ?? []));
