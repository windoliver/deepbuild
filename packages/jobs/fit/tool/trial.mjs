import { patched } from './path.mjs';
import { physics } from './physics.mjs';

const ask = physics();
let given;
process.on('message', (message) => {
  if (message.world) {
    given = message;
    return;
  }
  process.send(ask({ call: 'readings', world: patched(given.world, given.paths, message.at), assets: given.assets, probes: given.probes }));
});
