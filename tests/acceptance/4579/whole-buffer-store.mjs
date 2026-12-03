import { openEvidenceStore as openKept, scrubText } from '../../../packages/evidence/dist/index.js';

export * from '../../../packages/evidence/dist/index.js';

export async function openEvidenceStore(options) {
  const store = await openKept(options);
  return {
    ...store,
    connect(peer) {
      const writer = store.connect(peer);
      return {
        ...writer,
        text(request) {
          const chunks = [];
          return {
            async write(chunk) { chunks.push(Buffer.from(chunk)); },
            async close() {
              const { run, ...common } = request;
              return writer.put({ ...common, bytes: Buffer.from(scrubText(Buffer.concat(chunks).toString('utf8'), run)) });
            },
          };
        },
      };
    },
  };
}
