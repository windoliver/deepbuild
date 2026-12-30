process.env.WRONG_KIT = 'blocked-by-a-passed-test';
await import('./reads.test.mjs');
