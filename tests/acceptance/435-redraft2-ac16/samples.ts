import { SAMPLES as LISTED, type SampleSetup } from '../435/materials-redraft-ac16/samples.ts';

const BACKPLATE_TO_COLLAR: SampleSetup['view'] = { target: [-0.009, -0.0285, 0], viewWidth: 0.09, size: [1200, 1400] };

export const SAMPLES: SampleSetup[] = LISTED.map((s) => (s.name === 'AnisotropyBarnLamp' ? { ...s, view: BACKPLATE_TO_COLLAR } : s));
