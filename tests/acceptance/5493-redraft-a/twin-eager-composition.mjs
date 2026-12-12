import { registerHooks } from 'node:module';

const eager = "import '@deepbuild/checks-command';\nimport '@deepbuild/checks-review';\n";
registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.endsWith('/packages/hub/dist/hub-runtime.js')) return loaded;
    return { ...loaded, source: eager + Buffer.from(loaded.source).toString(), shortCircuit: true };
  },
});
