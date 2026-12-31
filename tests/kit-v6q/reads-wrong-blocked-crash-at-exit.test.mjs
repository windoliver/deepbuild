process.env.WRONG_KIT = 'blocked-crash-at-exit';
await import('./reads.test.mjs');
