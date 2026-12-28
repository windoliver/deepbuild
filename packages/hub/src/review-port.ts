export interface RubricRule { id: string; text: string; tokens: number }
export interface PostClosePass {
  id: string; name: string; prompt: string;
  scope?: string[];
  found: { pr: number; base: string; head: string; bugs: { file: string; line: number }[] }[];
}
