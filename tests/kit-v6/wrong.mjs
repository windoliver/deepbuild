export const WRONG = {
  'own-folder': ['join(this.slot ?? this.treesFolder, ', 'join(this.treesFolder, '],
  'shared-slot': ['mkdirSync(slot);', 'mkdirSync(slot, { recursive: true });'],
  'looks-then-makes': ['mkdirSync(slot);', 'if (existsSync(slot)) continue; mkdirSync(slot, { recursive: true });'],
  'by-commit': ['place < 0 ? at : `at-${place + 1}`', 'at.slice(0, 10)'],
  'one-for-all': ['place < 0 ? at : ', "place < 0 ? 'head' : "],
  'git-not-told': ["!this.git(['worktree', 'move', join(slot, tree), join(this.treesFolder, tree)]).ok", "spawnSync('mv', [join(slot, tree), join(this.treesFolder, tree)]).status !== 0"],
  'over-a-step': ['if (this.child) throw', 'if (false) throw'],
  'over-a-leftover': ['if (left) throw', 'if (false) throw'],
  'lost-slot': ['const moved = orElse(', 'this.slot = null; const moved = orElse('],
  'kept-when-stopped': ['if (this.child) throw', 'if (this.child || this.halted) throw'],
  'stays-in-slot': ['rmdirSync(slot);', "throw Error('not freed');"],
  'c-shortcut': [" SCCACHE_DIRECT: 'false',", ''],
};
