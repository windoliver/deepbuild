process.env.WRONG_KIT = 'writes-any-path';
await import('./builds.test.mjs');
