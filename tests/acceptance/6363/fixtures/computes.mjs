const agent = process.ppid;
let x = 1;
while (process.ppid === agent) for (let i = 0; i < 5_000_000; i++) x = (x * 48271) % 2147483647;
process.exit(x > 0 ? 0 : 1);
