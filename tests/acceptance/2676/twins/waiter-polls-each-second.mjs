process.stdin.resume();
setInterval(() => process.kill(process.ppid, 0), 1000);
