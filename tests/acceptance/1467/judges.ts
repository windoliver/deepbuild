const listed = (names: readonly string[]): string => (names.length ? names.join(' | ') : '(nothing)');

export function typoProblems(got: readonly string[]): string[] {
  const problems: string[] = [];
  if (!got.length) problems.push('"sesions" lists nothing');
  else if (got[0] !== 'Open Sessions') problems.push(`"sesions" lists ${got[0]} first, not Open Sessions: ${listed(got)}`);
  if (got.includes('Open Settings')) problems.push(`"sesions" lists Open Settings: ${listed(got)}`);
  return problems;
}

export function initialsProblems(rn: readonly string[], chaSho: readonly string[]): string[] {
  const problems: string[] = [];
  if (!rn.includes('Read Now')) problems.push(`"rn" doesn't list Read Now: ${listed(rn)}`);
  const shown = chaSho.indexOf('Changes Shown');
  const show = chaSho.indexOf('Show Changes');
  if (shown < 0) problems.push(`"cha sho" doesn't list Changes Shown: ${listed(chaSho)}`);
  if (show < 0) problems.push(`"cha sho" doesn't list Show Changes: ${listed(chaSho)}`);
  if (shown >= 0 && show >= 0 && shown > show) problems.push(`"cha sho" lists Show Changes ahead of Changes Shown: ${listed(chaSho)}`);
  return problems;
}

export function limitProblems(sasionz: readonly string[], z: readonly string[]): string[] {
  const problems: string[] = [];
  if (sasionz.length) problems.push(`"sasionz", three edits away, lists ${listed(sasionz)}`);
  for (const name of z) if (!name.toLocaleLowerCase('und').includes('z')) problems.push(`"z" lists ${name}, a name without a z`);
  return problems;
}

export function exactProblems(got: Readonly<Record<string, readonly string[]>>): string[] {
  return Object.entries(got)
    .filter(([name, names]) => names[0] !== name)
    .map(([name, names]) => `${name} isn't first for its exact name: ${listed(names)}`);
}

export function recencyProblems(r: readonly string[], rea: readonly string[]): string[] {
  const problems: string[] = [];
  if (r[0] !== 'Read Now') problems.push(`"r" lists ${r[0] ?? 'nothing'} first, not Read Now, the recently used one: ${listed(r)}`);
  if (rea[0] !== 'Read') problems.push(`"rea" lists ${rea[0] ?? 'nothing'} first, not Read: ${listed(rea)}`);
  return problems;
}
