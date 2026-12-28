import { clipFacts } from './clip-facts.mjs';
import { serve } from './serve.mjs';

await serve('clip_facts', (params, inputs) => clipFacts(params, inputs));
