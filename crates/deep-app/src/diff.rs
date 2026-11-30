use crate::copy;

pub(crate) const SHOWN_LINES: usize = 8;
pub(crate) const CUT_AT: usize = 120;

pub(crate) fn changed(diff: &str) -> Vec<String> {
    diff.lines()
        .skip(2)
        .filter(|line| !line.starts_with("@@"))
        .map(str::to_owned)
        .collect()
}

pub(crate) fn left_out(lines: &[String], open: bool) -> usize {
    if open {
        0
    } else {
        lines.len().saturating_sub(SHOWN_LINES)
    }
}

pub(crate) fn shown(lines: &[String], open: bool, at: usize) -> impl Iterator<Item = String> + '_ {
    lines
        .iter()
        .take(lines.len() - left_out(lines, open))
        .map(move |line| cut(line, at))
}

pub(crate) fn cut(line: &str, at: usize) -> String {
    let length = line.chars().count();
    if length <= at {
        return line.to_owned();
    }
    let kept: String = line.chars().take(at).collect();
    copy::count("diff.line_cut", length as u64, &[&kept])
}

pub(crate) fn more(hidden: usize) -> String {
    copy::count("diff.more_lines", hidden as u64, &[])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn diff(changed: usize, long: usize) -> String {
        let mut lines = vec![
            "--- ~/.claude.json".to_owned(),
            "+++ ~/.claude.json".to_owned(),
            "@@ -3 +3 @@".to_owned(),
        ];
        lines.extend((0..changed).map(|n| format!("+line {n}")));
        lines.push(format!("+{}", "x".repeat(long)));
        lines.join("\n")
    }

    #[test]
    fn a_long_file_folds_past_eight_lines_and_counts_the_rest() {
        let lines = changed(&diff(39, 10));
        assert_eq!(lines.len(), 40);
        assert_eq!(shown(&lines, false, CUT_AT).count(), 8);
        assert_eq!(left_out(&lines, false), 32);
        assert_eq!(more(32), "32 more lines");
        assert_eq!(shown(&lines, true, CUT_AT).count(), 40);
        assert_eq!(left_out(&lines, true), 0);
    }

    #[test]
    fn a_cut_line_says_so_with_its_length() {
        let lines = changed(&diff(0, 2_999));
        let drawn = cut(&lines[0], CUT_AT);
        assert!(drawn.starts_with(&format!("+{}", "x".repeat(CUT_AT - 1))));
        assert!(drawn.ends_with("cut · 3000 characters"), "{drawn}");
        assert_eq!(cut("+short", CUT_AT), "+short");
    }
}
