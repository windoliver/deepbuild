use std::path::Path;

use deep_hook::matcher::{aws_account, Call, Names};

fn bash(line: &str) -> Call {
    Call::new(
        Some(line),
        (&[], &[], Names::Writes),
        Some(Path::new("/w")),
        Path::new("/h"),
        Path::new("/h/.deepbuild/hub.sock"),
    )
}

#[test]
fn a_config_with_a_quote_or_backslash_anywhere_names_no_account() {
    let sections = [
        ("dev", "111"),
        ("prod", "222"),
        ("dev", "333"),
        ("old", "444"),
    ];
    for count in 1..=sections.len() {
        for start in 0..sections.len() {
            let picked: Vec<_> = (0..count)
                .map(|k| sections[(start + k) % sections.len()])
                .collect();
            let config: String = picked
                .iter()
                .map(|(name, id)| format!("[profile {name}]\nregion = x\nsso_account_id = {id}\n"))
                .collect();
            for profile in ["dev", "prod", "old"] {
                let last = picked.iter().rev().find(|(n, _)| *n == profile);
                assert_eq!(
                    aws_account(&config, "", profile),
                    last.map(|(_, id)| *id),
                    "{config:?} {profile}"
                );
                for at in 0..=config.len() {
                    for mark in ['\'', '"', '\\'] {
                        let mut marked = config.clone();
                        marked.insert(at, mark);
                        assert_eq!(
                            aws_account(&marked, "", profile),
                            None,
                            "{marked:?} {profile}"
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn a_wrapper_however_quoted_never_covers_a_cloud_create() {
    let quotings: [fn(&str) -> String; 4] = [
        |w| w.to_string(),
        |w| format!("'{w}'"),
        |w| format!("\"{w}\""),
        |w| format!("'{}'{}", &w[..1], &w[1..]),
    ];
    let profile = |line: &str| bash(line).aws_profile();
    for (create, wanted) in [
        ("AWS_PROFILE=dev aws kms create-key", "dev"),
        ("aws kms create-key --profile prod", "prod"),
        ("aws s3 mb s3://b --profile shop", "shop"),
    ] {
        assert_eq!(profile(create), Some(wanted.to_string()), "{create}");
        let (prefix, run) = match create.split_once(' ') {
            Some((p, r)) if p.contains('=') => (format!("{p} "), r),
            _ => (String::new(), create),
        };
        for wrapper in [
            &["exec", "-c"][..],
            &["arch", "-c"],
            &["command", "-p"],
            &["nice"],
            &["nohup"],
            &["time"],
            &["exec"],
        ] {
            for quote in quotings {
                for quote_flag in [true, false] {
                    let words: Vec<String> = wrapper
                        .iter()
                        .enumerate()
                        .map(|(k, w)| {
                            if k == 0 || quote_flag {
                                quote(w)
                            } else {
                                w.to_string()
                            }
                        })
                        .collect();
                    let line = format!("{prefix}{} {run}", words.join(" "));
                    assert_eq!(profile(&line), None, "{line}");
                }
            }
        }
    }
}

#[test]
fn a_dash_c_is_a_flag_to_yarn_and_takes_a_folder_elsewhere() {
    let added = |line: &str| bash(line).matches("effect:dependency").map(|h| h.detail);
    for (program, sub) in [
        ("yarn", "add"),
        ("npm", "install"),
        ("pnpm", "add"),
        ("bun", "add"),
    ] {
        for packages in [&["left-pad"][..], &["left-pad", "is-odd"]] {
            let words: Vec<&str> = [sub].iter().chain(packages).copied().collect();
            let plain = added(&format!("{program} {}", words.join(" ")));
            assert!(plain.is_some(), "{program} {}", words.join(" "));
            for at in 0..=words.len() {
                let mut with = words.clone();
                if program == "yarn" {
                    with.insert(at, "-C");
                } else {
                    with.splice(at..at, ["-C", "web"]);
                }
                let line = format!("{program} {}", with.join(" "));
                assert_eq!(added(&line), plain, "{line}");
            }
        }
    }
}

#[test]
fn a_declared_name_that_starts_with_a_digit_leaves_it_unknown() {
    let unknown = |line: &str| bash(line).matches("effect:unknown-reach-delete").is_some();
    for builtin in ["export", "declare", "local", "readonly", "typeset"] {
        for n in 1..=9 {
            for value in ["build", "/w/build", "dist/out"] {
                for read in [
                    format!("\"${n}\""),
                    format!("${{{n}}}"),
                    format!("\"${{{n}}}/x\""),
                ] {
                    let line = format!("{builtin} {n}={value}; rm -rf {read}");
                    assert!(unknown(&line), "{line}");
                    let named = line
                        .replace(&format!("{n}="), "d=")
                        .replace(&n.to_string(), "d");
                    assert!(!unknown(&named), "{named}");
                }
            }
        }
    }
}
