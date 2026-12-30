process.env.WRONG_KIT = 'blocked-before-an-error';
await import('./reads.test.mjs');
