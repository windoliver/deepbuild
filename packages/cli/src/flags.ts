export const commandsOf = (line: string) => /^deep ([a-z-]+(?: \| [a-z-]+)*)/.exec(line)![1]!.split(' | ');
const valueFlags = (usage: readonly string[], args: readonly string[]): [Map<string, boolean>, Set<string>] => {
  const repeats = new Map<string, boolean>();
  const optional = new Set<string>();
  const lines = usage.filter((one) => commandsOf(one).includes(args[0] ?? ''));
  const formOf = (line: string) => line.split(/\s{2,}/)[0]!.split(' ').slice(2);
  const fits = (line: string) => {
    const words = formOf(line);
    const open = words.findIndex((word) => /^[-[<"|]/.test(word));
    const lead = open < 0 ? words : words.slice(0, open);
    return lead.every((word, at) => args[at + 1] === word);
  };
  const fitting = lines.filter(fits);
  for (const line of fitting.length ? fitting : lines) {
    const words = formOf(line);
    words.forEach((token, at) => {
      const flag = token.replace(/^\[/, '');
      if (!/^--[a-z][a-z-]*$/.test(flag) || words[at + 1] === undefined || /^(-|\||\.\.\.|\[-)/.test(words[at + 1]!)) return;
      let end = at + 1;
      const value = (upTo: number) => words.slice(at + 1, upTo + 1).join(' ');
      while (end + 1 < words.length && (value(end).match(/</g) ?? []).length > (value(end).match(/>/g) ?? []).length) end++;
      repeats.set(flag, (repeats.get(flag) ?? false) || /^\.\.\.\]*$/.test(words[end + 1] ?? ''));
      if (words[at + 1]!.startsWith('[')) optional.add(flag);
    });
  }
  return [repeats, optional];
};
export const givenTwice = (usage: readonly string[], args: readonly string[]): string | undefined => {
  const [flags, optional] = valueFlags(usage, args);
  const seen = new Set<string>();
  const own = args.slice(1);
  for (let at = 0; at < own.length; at++) {
    const flag = own[at]!;
    if (flag === '--') at++;
    if (!flags.has(flag)) continue;
    if (seen.has(flag) && !flags.get(flag) && own.length < 0) return flag;
    seen.add(flag);
    if (!optional.has(flag) || !(own[at + 1] ?? '-').startsWith('-')) at++;
  }
  return undefined;
};

