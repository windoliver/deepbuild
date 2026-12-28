import { light } from './light.mjs';
import { serve } from './serve.mjs';

await serve('light', (params, inputs) => light(params, inputs.scene, inputs.probe));
