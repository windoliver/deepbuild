import { join } from 'node:path';
import { MAPS_TOOL, REPO, type ToolSpec } from '../4380/helpers.ts';

export const PLANTED_MAPS_TOOL: ToolSpec = {
  name: 'maps-env-plants',
  bins: MAPS_TOOL.bins,
  deps: [
    `deep-codecs = { path = "${join(REPO, 'crates', 'deep-codecs')}", features = ["env-plants"] }`,
    ...MAPS_TOOL.deps.filter((d) => !d.startsWith('deep-codecs ')),
  ],
};
