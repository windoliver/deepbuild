export const WRONG = {
  'own-folder': ['join(this.slot ?? this.treesFolder, ', 'join(this.treesFolder, '],
  'shared-slot': ['mkdirSync(slot);', 'mkdirSync(slot, { recursive: true });'],
  'by-commit': ['place < 0 ? at : `at-${place + 1}`', 'at.slice(0, 10)'],
  'git-not-told': [" && !this.git(['worktree', 'repair', ...trees]).ok", ' && false'],
  'over-a-step': ['if (this.child) return', 'if (false) return'],
  'stays-in-slot': ['renameSync(slot, this.treesFolder);', "throw Error('not moved');"],
};
