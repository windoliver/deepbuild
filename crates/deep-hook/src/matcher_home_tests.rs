use super::super::*;

fn file_tool(path: &str, names: Names) -> Call {
    Call::new(
        None,
        (&[path.to_string()], &[], names),
        Some(Path::new("/w")),
        Path::new("/h"),
        Path::new("/h/.deepbuild/hub.sock"),
    )
}

#[test]
fn a_file_tool_path_after_a_tilde_stays_in_home_however_many_slashes_follow_it() {
    let names = ["control.token", "state.json", "app", "config.json"];
    let mut seed = 0x2545_F491_4F6C_DD1D_u64;
    let mut next = |below: usize| {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        (seed % below as u64) as usize
    };
    for _ in 0..300 {
        let slashes = "/".repeat(next(5));
        let name = names[next(names.len())];
        let (kind, how) = [("read", Names::Reads), ("write", Names::Writes)][next(2)];
        let entry = format!("{kind}:~/.deepbuild/*");
        let home = format!("~/{slashes}.deepbuild/{name}");
        assert!(
            file_tool(&home, how).matches(&entry).is_some(),
            "{home} {entry}"
        );
        let root = format!("/{slashes}.deepbuild/{name}");
        assert!(
            file_tool(&root, how).matches(&entry).is_none(),
            "{root} {entry}"
        );
    }
}
