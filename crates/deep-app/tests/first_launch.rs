use std::path::Path;

use deep_app::setup;

fn keep(root: &Path, file: &str) {
    let file = root.join(file);
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(file, "{}").unwrap();
}

#[test]
fn a_new_home_offers_set_up_after_the_window_keeps_itself_and_not_once_the_hub_has_a_ledger() {
    let home = std::env::temp_dir().join(format!("dh4152-first-launch-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::env::set_var("HOME", &home);
    std::env::set_var("USERPROFILE", &home);
    std::env::set_var("LOCALAPPDATA", home.join("Local"));
    let root = deep_local_socket::installed_root();
    keep(&root, "app.lock");
    keep(&root, "app/window.json");
    setup::refresh();
    let offered_with_the_window_kept = setup::needed();
    keep(&root, "ledger.db");
    setup::refresh();
    let offered_with_a_ledger = setup::needed();
    std::fs::remove_dir_all(&home).unwrap();
    assert!(
        offered_with_the_window_kept,
        "app/window.json alone reads as a finished setup"
    );
    assert!(
        !offered_with_a_ledger,
        "a home holding the hub's ledger still offers Set up"
    );
}
