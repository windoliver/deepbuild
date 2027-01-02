export interface HeldChange { name: string; head: string; main: string; verdict: string }
export interface Unblockable { reason: string; unblocks: string[]; claim: string }

export const taskChange = (head: string): HeldChange => ({ name: 'the change', head, main: "the workspace's main", verdict: 'the verdict' });
export const pullChange = (pr: { pr: number; head: string }): HeldChange => ({ name: `PR #${pr.pr}`, head: pr.head, main: 'main', verdict: "the landing's verdict" });
