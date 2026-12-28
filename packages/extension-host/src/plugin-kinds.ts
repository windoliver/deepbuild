export const PLUGIN_KINDS: Readonly<Record<string, string>> = {
  playtest: 'deepbuild/playtest',
  'lipsync.video': 'deepbuild/lipsync',
  'circuit.drawn': 'deepbuild/circuit',
  'game.build': 'deepbuild/game-project',
  'asset.import': 'deepbuild/asset-tools',
  'asset.inventory': 'deepbuild/asset-tools',
  'material.plausible': 'deepbuild/asset-tools',
  'sprite.cast': 'deepbuild/asset-tools',
  ...Object.fromEntries(['geo.topology', 'geo.within', 'geo.labels'].map((k) => [k, 'deepbuild/import'])),
  ...Object.fromEntries(['catalog.refs', 'catalog.reach', 'catalog.economy', 'catalog.bounds', 'catalog.copy', 'scenario.reach', 'catalog.dominance'].map((k) => [k, 'deepbuild/catalog'])),
};
