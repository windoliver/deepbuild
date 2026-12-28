export interface Dropped { text: string; dropped: string[] }

export const tellsToClaim = (sentence: string): boolean => /\b(?:declare|claim) your (?:task|claim)\b/i.test(sentence);
const sentencesOfLine = (line: string): string[] => line.split(/(?<=[.!?])\s+/);
const onlyNamesATool = (line: string): boolean => /^- deep_[a-z_]+\.$/.test(line.trim());

export function lineWithoutClaimSentences(line: string): Dropped {
  const all = sentencesOfLine(line);
  const kept = all.filter((sentence) => !tellsToClaim(sentence));
  return { text: kept.join(' '), dropped: all.filter(tellsToClaim) };
}

export function skillWithoutClaimSentences(skill: string): Dropped {
  const dropped: string[] = [];
  const lines: string[] = [];
  for (const line of skill.split('\n')) {
    const edited = lineWithoutClaimSentences(line);
    dropped.push(...edited.dropped);
    if (edited.dropped.length === 0) lines.push(line);
    else if (edited.text.trim() && !onlyNamesATool(edited.text)) lines.push(edited.text);
  }
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n'), dropped };
}

export function toolsWithoutClaimSentences(toolsJson: string): Dropped {
  const dropped: string[] = [];
  const tools = Object.entries(JSON.parse(toolsJson) as Record<string, string>).map(([name, description]) => {
    const edited = lineWithoutClaimSentences(description);
    dropped.push(...edited.dropped.map((sentence) => `${name}: ${sentence}`));
    return [name, edited.text];
  });
  return { text: `${JSON.stringify(Object.fromEntries(tools), null, 2)}\n`, dropped };
}

export const timesItSays = (text: string, sentence: string): number => text.split(sentence).length - 1;

export function withoutCaseNames(out: string, names: string[]): string {
  return [...names].sort((a, b) => b.length - a.length).reduce((rest, name) => rest.split(name).join(''), out);
}
