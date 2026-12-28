export function outcomes(output) {
  const ended = {};
  const lines = output.split("\n");
  let message = null;
  for (let i = 0; i < lines.length; i++) {
    if (/\bpanicked at \S.*:\d+:\d+:$/.test(lines[i])) message = lines[i + 1] ?? "";
    const ran = lines[i].match(/^test (\S+) \.\.\. (ok|FAILED)$/);
    if (ran) {
      ended[ran[1]] = ran[2] === "ok" ? "ok" : `FAILED: ${message ?? "with no panic message"}`;
      message = null;
    }
  }
  return ended;
}

export function changedEndings(atBase, suite, ended) {
  return Object.entries(atBase[suite]).flatMap(([name, then]) => {
    const now = ended[name] ?? "not run";
    const unchanged = now === then || (now === "ok" && then.startsWith("FAILED"));
    return unchanged ? [] : [`#326 ${suite} > ${name} ended "${now}", not as at the merge base (${atBase.base}), "${then}"`];
  });
}
