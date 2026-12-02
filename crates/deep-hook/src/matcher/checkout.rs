use std::fs;
use std::path::{Path, PathBuf};

use crate::shell::real;

pub(super) struct Checkout {
    pub(super) root: PathBuf,
    pub(super) gitdir: PathBuf,
    pub(super) common: PathBuf,
}

pub(super) fn checkout(dir: &Path) -> Option<Checkout> {
    let mut at = real(dir);
    loop {
        let dot = at.join(".git");
        if let Ok(meta) = fs::metadata(&dot) {
            return Some(if meta.is_dir() {
                let git = real(&dot);
                Checkout {
                    root: at.clone(),
                    gitdir: git.clone(),
                    common: git,
                }
            } else {
                let gitdir = gitdir_of(&dot, &at)?;
                Checkout {
                    root: at.clone(),
                    common: common_of(&gitdir),
                    gitdir,
                }
            });
        }
        if !at.pop() {
            return None;
        }
    }
}

fn gitdir_of(file: &Path, from: &Path) -> Option<PathBuf> {
    let text = fs::read_to_string(file).ok()?;
    let dir = text.lines().find_map(|l| l.strip_prefix("gitdir:"))?.trim();
    Some(real(&from.join(dir)))
}

fn common_of(gitdir: &Path) -> PathBuf {
    match fs::read_to_string(gitdir.join("commondir")) {
        Ok(text) => real(&gitdir.join(text.trim())),
        Err(_) => real(gitdir),
    }
}

pub(super) fn checkout_of_gitdir(gitdir: &Path) -> Option<Checkout> {
    let gitdir = real(gitdir);
    let common = common_of(&gitdir);
    let root = match fs::read_to_string(gitdir.join("gitdir")) {
        Ok(text) => real(Path::new(text.trim())).parent()?.to_path_buf(),
        Err(_) => gitdir.parent()?.to_path_buf(),
    };
    Some(Checkout {
        root,
        gitdir,
        common,
    })
}
