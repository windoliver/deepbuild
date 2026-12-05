export const shells = ['zsh', 'bash', 'fish'] as const;
type Shell = (typeof shells)[number];

interface Words { subcommands: string[]; flags: string[] }

const alternatives = (form: string): string[] => {
  const found = [''];
  let depth = 0;
  for (const word of form.split(' ')) {
    if (word === '|' && depth === 0) {
      found.push('');
      continue;
    }
    depth += (word.match(/</g) ?? []).length - (word.match(/>/g) ?? []).length;
    found[found.length - 1] += `${word} `;
  }
  return found;
};

const table = (usage: readonly string[]): Map<string, Words> => {
  const commands = new Map<string, Words>();
  for (const line of usage) {
    const names = /^deep ([a-z-]+(?: \| [a-z-]+)*)/.exec(line)![1]!;
    const form = line.split(/\s{2,}/)[0]!;
    const subcommands = alternatives(form.slice(`deep ${names}`.length).trim())
      .map((alternative) => /^\[?([a-z][a-z-]*)\]?(?= |$)/.exec(alternative.trim())?.[1])
      .filter((word): word is string => word !== undefined);
    const flags = form.match(/--[a-z][a-z-]*/g) ?? [];
    for (const name of names.split(' | ')) {
      const words = commands.get(name) ?? { subcommands: [], flags: [] };
      commands.set(name, { subcommands: [...new Set([...words.subcommands, ...subcommands])], flags: [...new Set([...words.flags, ...flags])] });
    }
  }
  return commands;
};

const cases = (commands: Map<string, Words>, indent: string, assign: (subcommands: string[], flags: string[]) => string): string =>
  [...commands].filter(([, words]) => words.subcommands.length + words.flags.length > 0)
    .map(([name, words]) => `${indent}${name}) ${assign(words.subcommands, words.flags)} ;;`).join('\n');

const bash = (commands: Map<string, Words>): string => `_deep() {
  local cur=\${COMP_WORDS[COMP_CWORD]} first='' rest=''
  if [ "$COMP_CWORD" -eq 1 ]; then
    first='${[...commands.keys()].join(' ')}'
  else
    case \${COMP_WORDS[1]} in
${cases(commands, '      ', (subcommands, flags) => `first='${subcommands.join(' ')}' rest='${flags.join(' ')}'`)}
    esac
  fi
  [ "$COMP_CWORD" -gt 2 ] && first=''
  [[ $cur == -* ]] || rest=''
  COMPREPLY=($(compgen -W "$first $rest" -- "$cur"))
}
complete -o default -F _deep deep
`;

const zsh = (commands: Map<string, Words>): string => `#compdef deep
_deep() {
  local -a first rest
  if (( CURRENT == 2 )); then
    first=(${[...commands.keys()].join(' ')})
  else
    case $words[2] in
${cases(commands, '      ', (subcommands, flags) => `first=(${subcommands.join(' ')}) rest=(${flags.join(' ')})`)}
    esac
  fi
  (( CURRENT > 3 )) && first=()
  [[ $PREFIX == -* ]] || rest=()
  if (( $#first + $#rest )); then
    compadd -- $first $rest
  else
    _files
  fi
}
if [ "$zsh_eval_context[-1]" = loadautofunc ]; then
  _deep "$@"
else
  compdef _deep deep
fi
`;

const fish = (commands: Map<string, Words>): string => `function __deep_typed
  set -l typed (commandline -opc)
  test (count $typed) -eq $argv[1]; or return 1
  test (count $argv) -eq 1; or test "$typed[2]" = "$argv[2]"
end
function __deep_under
  set -l typed (commandline -opc)
  test (count $typed) -ge 2; and test "$typed[2]" = "$argv[1]"
end
complete -c deep -n '__deep_typed 1' -f -a '${[...commands.keys()].join(' ')}'
${[...commands].flatMap(([name, words]) => [
    ...(words.subcommands.length ? [`complete -c deep -n '__deep_typed 2 ${name}' -f -a '${words.subcommands.join(' ')}'`] : []),
    ...(words.flags.length ? [`complete -c deep -n '__deep_under ${name}' -a '${words.flags.join(' ')}'`] : []),
  ]).join('\n')}
`;

export const completionScript = (shell: Shell, usage: readonly string[]): string => ({ zsh, bash, fish })[shell](table(usage));
