// DeepBuild's paseo plugin (#55), loaded by paseo's daemon in a subprocess of its own.
import { contribute, type Server } from './server/plugin.ts';
import { needsYou, type Handles } from './server/needs-you.ts';

export default function deepbuild(server: Server & Handles): () => void {
  const stop = contribute(server);
  const stopNeedsYou = needsYou(server);
  return () => {
    stop();
    stopNeedsYou();
  };
}
