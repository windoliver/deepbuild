pub fn without_tags(text: &str, tags: &[String]) -> String {
    let listed: Vec<String> = tags
        .iter()
        .map(|t| t.trim().to_lowercase())
        .filter(|t| !t.is_empty())
        .collect();
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(open) = rest.find('[') {
        out.push_str(&rest[..open]);
        let inside = &rest[open + 1..];
        let tag = inside
            .find(']')
            .filter(|close| listed.contains(&inside[..*close].trim().to_lowercase()));
        match tag {
            Some(close) => {
                out.push(' ');
                rest = &inside[close + 1..];
            }
            None => {
                out.push('[');
                rest = inside;
            }
        }
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn listed(tags: &[&str]) -> Vec<String> {
        tags.iter().map(|t| t.to_string()).collect()
    }

    #[test]
    fn a_listed_tag_in_square_brackets_is_taken_out_whatever_its_case() {
        let tags = listed(&["whispers"]);
        assert_eq!(
            without_tags("[whispers] It is a secret.", &tags),
            "  It is a secret."
        );
        assert_eq!(
            without_tags("It is [WHISPERS] a secret [ Whispers ]", &tags),
            "It is   a secret  "
        );
    }

    #[test]
    fn a_bracketed_word_the_line_does_not_list_and_a_listed_word_with_no_brackets_stay() {
        let tags = listed(&["whispers"]);
        assert_eq!(
            without_tags("[shouts] she whispers [laughs", &tags),
            "[shouts] she whispers [laughs"
        );
        assert_eq!(without_tags("[whispers] hello", &[]), "[whispers] hello");
        assert_eq!(without_tags("[a [whispers] b]", &tags), "[a   b]");
    }
}
