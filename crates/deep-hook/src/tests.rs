use super::spool_file::append;
use crate::tool_paths::pi_path;
use deep_hook::shell::glob;
use std::fs::{self, DirBuilder};
use std::os::unix::fs::DirBuilderExt;

#[test]
fn a_pi_path_is_the_file_pi_opens() {
    for (given, opened) in [
        ("@a/b", "a/b"),
        ("@@a", "@a"),
        ("a\u{00A0}b\u{3000}c", "a b c"),
        ("~", "~/"),
        ("@~", "~/"),
        ("~/a", "~/a"),
        ("file:///h/.d/t", "/h/.d/t"),
        ("@file:///h/t", "/h/t"),
        ("file://localhost/h/t", "/h/t"),
        ("file://LOCALHOST/h/t", "/h/t"),
        ("file://%6Cocalhost/h/t", "/h/t"),
        ("file://local\u{00AD}host/h/t", "/h/t"),
        ("file:///h/%2Ed/t%20u", "/h/.d/t u"),
        ("file:///h/t?x#y", "/h/t"),
        ("file:///h/t#y?x", "/h/t"),
        ("file:///h/\tt\n", "/h/t"),
        ("file:///h\\t", "/h/t"),
        ("file:///h/t%zz%2", "/h/t%zz%2"),
        ("file:///h/é%C3%A9", "/h/éé"),
    ] {
        assert_eq!(pi_path(given), opened, "{given}");
    }
}

#[test]
fn a_line_written_to_a_spool_moved_aside_is_written_again_to_the_new_one() {
    let folder = std::env::temp_dir().join(format!("dh315-append-{}", std::process::id()));
    let _ = fs::remove_dir_all(&folder);
    // Yours alone, as deep-hook makes it: a umask of 002, Ubuntu's, would leave it group-writable, which it refuses.
    DirBuilder::new().mode(0o700).create(&folder).unwrap();
    let live = folder.join("spool.jsonl");
    let moved = folder.join("replay-1.jsonl");
    // The hub moves the file aside, reads it and removes it while this write holds it open.
    let mut first = true;
    append(&folder, "{\"id\":\"A\"}\n", &mut || {
        if first {
            first = false;
            fs::rename(&live, &moved).unwrap();
            fs::remove_file(&moved).unwrap();
        }
    })
    .unwrap();
    assert_eq!(fs::read_to_string(&live).unwrap(), "{\"id\":\"A\"}\n");
    fs::remove_dir_all(&folder).unwrap();
}

#[test]
fn a_call_reads_whole_once_its_object_closes_lone_halves_and_all() {
    assert!(super::reads_as_an_object(r#"{"a":1}"#));
    assert!(super::reads_as_an_object(
        r#"{"tool_input":{"command":"echo \ud800"}}"#
    ));
    assert!(!super::reads_as_an_object(r#"{"a":{"b":"}"}"#));
    assert!(!super::reads_as_an_object(r#"{"a":{"b":1}"#));
    assert!(!super::reads_as_an_object(r#"{"a":1} {}"#));
    assert!(!super::reads_as_an_object(r#""{}""#));
}

#[test]
fn a_star_matches_any_run_and_the_rest_matches_whole() {
    assert!(glob(b"pkill *", b"pkill -f node"));
    assert!(glob(b"ls*", b"ls"));
    assert!(glob(b"ls*", b"ls -la"));
    assert!(!glob(b"pkill *", b"git push origin main"));
    assert!(!glob(b"pkill *", b"pkill"));
    assert!(!glob(b"ls*", b"echo ls"));
    assert!(glob(b"a*b*c", b"a xx b yy c"));
    assert!(!glob(b"a*b*c", b"a xx b yy"));
}

#[test]
fn set_cwd_updates_worktree_hub_across_calls() {
    let uses =
        super::parse(r#"{"/tmp/wt-a":"unix:/tmp/hub-a.sock","/tmp/wt-b":"unix:/tmp/hub-b.sock"}"#)
            .unwrap();
    super::set_cwd(std::path::PathBuf::from("/tmp/wt-a/sub"));
    assert_eq!(
        super::worktree_hub(Some(&uses)),
        Some(std::path::PathBuf::from("/tmp/hub-a.sock"))
    );
    super::set_cwd(std::path::PathBuf::from("/tmp/wt-b/sub"));
    assert_eq!(
        super::worktree_hub(Some(&uses)),
        Some(std::path::PathBuf::from("/tmp/hub-b.sock"))
    );
}

fn shuffled(seed: &mut u64, below: usize) -> usize {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 7;
    *seed ^= *seed << 17;
    (*seed % below as u64) as usize
}

#[test]
fn a_file_url_opens_the_same_path_under_any_host_and_with_any_of_its_bytes_percent_encoded() {
    let hosts = [
        "",
        "localhost",
        "LOCALHOST",
        "%6Cocalhost",
        "local\u{00AD}host",
        "example.com",
        "h:8080",
        "%2E%2E",
        "user@h",
    ];
    let names = ["a", "B", "é", ".d", "x-y", "t_u", "~", "..", "ß"];
    let mut seed = 0x9E37_79B9_7F4A_7C15_u64;
    for _ in 0..500 {
        let depth = 1 + shuffled(&mut seed, 4);
        let path: String = (0..depth)
            .map(|_| format!("/{}", names[shuffled(&mut seed, names.len())]))
            .collect();
        let encoded: String = path
            .chars()
            .map(|c| {
                let mut bytes = [0; 4];
                let bytes = c.encode_utf8(&mut bytes).as_bytes();
                match (c, shuffled(&mut seed, 3)) {
                    ('/', _) | (_, 0) => c.to_string(),
                    (_, 1) => bytes.iter().map(|b| format!("%{b:02X}")).collect(),
                    _ => bytes.iter().map(|b| format!("%{b:02x}")).collect(),
                }
            })
            .collect();
        let host = hosts[shuffled(&mut seed, hosts.len())];
        let url = format!("file://{host}{encoded}");
        assert_eq!(pi_path(&url), path, "{url}");
    }
}
