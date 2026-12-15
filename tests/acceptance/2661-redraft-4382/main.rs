#[path = "../1141/app/bulk.rs"]
mod bulk;

#[path = "../2661/app/ac1_fold.rs"]
mod ac1_fold;
mod ac2_agents;
mod ac3_terminal;
mod ac5_sidebar;
#[path = "../2661/app/alloc.rs"]
mod alloc;
#[path = "../2661/app/hub.rs"]
mod hub;
mod window;

#[global_allocator]
static COUNTING: alloc::Counting = alloc::Counting;

pub fn quiet_home() {
    static HOME: std::sync::Once = std::sync::Once::new();
    HOME.call_once(|| {
        let home = std::path::PathBuf::from(format!("/tmp/da2661-home-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(&home).expect("the test's home");
        std::env::set_var("HOME", &home);
    });
}
