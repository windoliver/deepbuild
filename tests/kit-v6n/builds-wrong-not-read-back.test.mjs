process.env.WRONG_KIT = 'not-read-back';
await import('./builds.test.mjs');
