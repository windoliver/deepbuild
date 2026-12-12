#[path = "../2661/app/hub.rs"]
mod scripted;
#[path = "../5014/hub.rs"]
mod hub;
mod window;
mod idle;
#[path = "../5014/ac1_agents.rs"]
mod ac1_agents;
mod ac2_terminal;
#[path = "../5014/ac3_plants.rs"]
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
