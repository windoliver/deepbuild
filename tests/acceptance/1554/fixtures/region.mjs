const [reader, url, iterations] = process.argv.slice(2);
const cpuNs = () => {
  const { user, system } = process.cpuUsage();
  return (user + system) * 1000;
};
const read = reader === 'cpu' ? cpuNs : (await import(url)).threadInstructions;
function work(n) {
  let h = 2166136261;
  for (let i = 0; i < n; i++) h = Math.imul(h ^ i, 16777619);
  return h >>> 0;
}
let sink = work(Number(iterations));
const counts = [];
for (let run = 0; run < 200; run++) {
  const before = read();
  sink ^= work(Number(iterations));
  const after = read();
  counts.push(Number.isSafeInteger(before) && Number.isSafeInteger(after) && after > before ? after - before : null);
}
console.log(JSON.stringify({ counts, sink }));
