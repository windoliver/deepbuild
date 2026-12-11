#[path = "../2661/app/hub.rs"]
mod scripted;
mod hub;
#[path = "../2661-redraft-4382/window.rs"]
mod window;
mod idle;
mod ac1_agents;
mod ac2_terminal;
mod ac3_plants;

pub fn quiet_home() {
    static HOME: std::sync::Once = std::sync::Once::new();
    HOME.call_once(|| {
        let home = std::path::PathBuf::from(format!("/tmp/da5014-home-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(&home).expect("the test's home");
        std::env::set_var("HOME", &home);
    });
}
