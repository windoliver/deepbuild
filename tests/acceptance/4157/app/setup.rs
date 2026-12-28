use std::{
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::Command,
};

use deep_app::setup;
use serde_json::{json, Value};

const ONE: &str = "ACCEPTANCE_4157_READ";
const RESULT: &str = "acceptance-4157-reading: ";
const FACTS: &str = "DEEP_APP_TEST_INSTALL_FACTS";
const PLATFORM: &str = "DEEP_APP_TEST_PLATFORM";
const AGENT: &str = "claude-code";
const INSTALL: &str = "install:claude-code";
const KEYS: [&str; 5] = ["darwin", "macos", "linux", "win32", "windows"];

struct Test {
    name: &'static str,
    run: fn() -> Result<(), String>,
}

const TESTS: &[Test] = &[
    Test {
        name: "ac1_85b4da8d_on_a_mac_the_setup_screen_finds_the_shipped_darwin_installer_row",
        run: mac_shipped,
    },
    Test {
        name: "ac1_85b4da8d_on_a_mac_a_planted_row_keyed_by_another_platforms_name_isnt_read",
        run: mac_planted,
    },
    Test {
        name: "ac1_85b4da8d_on_windows_the_setup_screen_finds_the_win32_row_and_a_planted_row_keyed_by_another_platforms_name_isnt_read",
        run: windows_planted,
    },
];

struct Reading {
    steps: Vec<String>,
    adds: String,
}

impl Reading {
    fn offers_install(&self) -> bool {
        self.steps.iter().any(|step| step == INSTALL)
    }

    fn said(&self) -> String {
        format!("steps {:?}, adds line {:?}", self.steps, self.adds)
    }
}

struct World {
    root: PathBuf,
}

impl World {
    fn new(name: &str) -> Result<World, String> {
        let root = std::env::temp_dir().join(format!("acc4157-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("bin"))
            .map_err(|e| format!("BLOCKED: no world folder ({e})"))?;
        let shell = root.join("login-shell");
        std::fs::write(&shell, "#!/bin/sh\nprintf %s \"$PATH\"\n")
            .map_err(|e| format!("BLOCKED: no stand-in login shell ({e})"))?;
        std::fs::set_permissions(&shell, std::fs::Permissions::from_mode(0o755))
            .map_err(|e| format!("BLOCKED: stand-in login shell not executable ({e})"))?;
        Ok(World { root })
    }

    fn plant(&self, facts: &Value) -> Result<PathBuf, String> {
        let path = self.root.join("install.json");
        std::fs::write(&path, serde_json::to_string_pretty(facts).expect("facts"))
            .map_err(|e| format!("BLOCKED: planted install.json not written ({e})"))?;
        Ok(path)
    }

    fn read(
        &self,
        facts: Option<&Path>,
        platform: Option<&str>,
        programs: &[&str],
    ) -> Result<Reading, String> {
        let home = self.root.join("h");
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(&home).map_err(|e| format!("BLOCKED: no home ({e})"))?;
        for lands in programs {
            let file = home.join(lands);
            std::fs::create_dir_all(file.parent().expect("a folder"))
                .map_err(|e| format!("BLOCKED: no folder for ~/{lands} ({e})"))?;
            std::fs::write(&file, "#!/bin/sh\nexit 0\n")
                .map_err(|e| format!("BLOCKED: ~/{lands} not written ({e})"))?;
            std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755))
                .map_err(|e| format!("BLOCKED: ~/{lands} not executable ({e})"))?;
        }
        let exe = std::env::current_exe()
            .map_err(|e| format!("BLOCKED: the test binary can't find itself ({e})"))?;
        let mut command = Command::new(exe);
        command
            .env_clear()
            .env(ONE, "1")
            .env("HOME", &home)
            .env("PATH", self.root.join("bin"))
            .env("SHELL", self.root.join("login-shell"));
        if let Some(facts) = facts {
            command.env(FACTS, facts);
        }
        if let Some(platform) = platform {
            command.env(PLATFORM, platform);
        }
        let out = command
            .output()
            .map_err(|e| format!("BLOCKED: the setup screen's reader didn't start ({e})"))?;
        let line = String::from_utf8_lossy(&out.stdout)
            .lines()
            .find_map(|line| line.strip_prefix(RESULT).map(str::to_owned))
            .ok_or_else(|| {
                format!(
                    "BLOCKED: the setup screen's reader ended ({}) with no reading: {}",
                    out.status,
                    String::from_utf8_lossy(&out.stderr)
                        .replace(&self.root.display().to_string(), "<world>")
                )
            })?;
        let reading: Value = serde_json::from_str(&line)
            .map_err(|e| format!("BLOCKED: the reading isn't JSON ({e}): {line}"))?;
        Ok(Reading {
            steps: serde_json::from_value(reading["steps"].clone()).unwrap_or_default(),
            adds: reading["adds"].as_str().unwrap_or_default().to_owned(),
        })
    }
}

impl Drop for World {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn shipped() -> Result<Value, String> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../adapters/install.json");
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("BLOCKED: adapters/install.json not read ({e})"))?;
    serde_json::from_str(&text).map_err(|e| format!("BLOCKED: adapters/install.json isn't JSON ({e})"))
}

fn planted_facts() -> Result<Value, String> {
    let mut facts = shipped()?;
    let agent = facts["agents"][AGENT]
        .as_object_mut()
        .ok_or_else(|| format!("BLOCKED: adapters/install.json has no {AGENT} agent"))?;
    for key in KEYS {
        let exe = if key == "win32" || key == "windows" { ".exe" } else { "" };
        agent.insert(
            key.to_owned(),
            json!({
                "installer": "https://example.invalid/install",
                "shell": "/bin/sh",
                "lands": format!("planted/{key}/claude{exe}"),
            }),
        );
    }
    Ok(facts)
}

fn lands(facts: &Value, key: &str) -> String {
    facts["agents"][AGENT][key]["lands"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

fn on_a_mac() -> Result<(), String> {
    if std::env::consts::OS == "macos" {
        Ok(())
    } else {
        Err(format!(
            "INCONCLUSIVE: this half runs on a Mac and this is {}; this is not a pass",
            std::env::consts::OS
        ))
    }
}

fn nothing_found(world: &World, facts: Option<&Path>, platform: Option<&str>) -> Result<(), String> {
    let reading = world.read(facts, platform, &[])?;
    if reading.offers_install() {
        Ok(())
    } else {
        Err(format!(
            "BLOCKED: with no agent on PATH and nothing in the home, the setup screen shows no `{INSTALL}` row ({})",
            reading.said()
        ))
    }
}

fn judge(
    world: &World,
    facts: &Value,
    path: &Path,
    platform: Option<&str>,
    reads: &str,
    on: &str,
) -> Result<(), String> {
    nothing_found(world, Some(path), platform)?;
    let mut failures = Vec::new();
    let found = lands(facts, reads);
    let reading = world.read(Some(path), platform, &[&found])?;
    println!("{on}, only ~/{found} (the `{reads}` row's) there: {}", reading.said());
    if reading.offers_install() {
        failures.push(format!(
            "FAIL: on {on}, ~/{found} holds the agent's program where the planted install.json's `{reads}` row says its installer puts it, and the setup screen still offers to install it: the app didn't find its installer row by `{reads}` ({})",
            reading.said()
        ));
    }
    for other in KEYS.iter().filter(|key| **key != reads) {
        let elsewhere = lands(facts, other);
        let reading = world.read(Some(path), platform, &[&elsewhere])?;
        println!("{on}, only ~/{elsewhere} (the `{other}` row's) there: {}", reading.said());
        if !reading.offers_install() {
            failures.push(format!(
                "FAIL: on {on}, only ~/{elsewhere} is there, where the planted row keyed `{other}` says the program lands, and the setup screen took it as installed: a row keyed by another platform's name was read ({})",
                reading.said()
            ));
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(failures.join("\n"))
    }
}

fn mac_shipped() -> Result<(), String> {
    on_a_mac()?;
    let facts = shipped()?;
    let found = lands(&facts, "darwin");
    if found.is_empty() {
        return Err(format!(
            "BLOCKED: adapters/install.json has no `darwin` row with `lands` for {AGENT}"
        ));
    }
    let world = World::new("shipped")?;
    nothing_found(&world, None, None)?;
    let reading = world.read(None, None, &[&found])?;
    println!("this Mac, shipped install.json, only ~/{found} there: {}", reading.said());
    if reading.offers_install() {
        return Err(format!(
            "FAIL: on this Mac, ~/{found} holds Claude Code's program where adapters/install.json's `darwin` row says its installer puts it, and the setup screen still offers to install it: the app didn't find the agent's installer row ({})",
            reading.said()
        ));
    }
    Ok(())
}

fn mac_planted() -> Result<(), String> {
    on_a_mac()?;
    let facts = planted_facts()?;
    let world = World::new("mac")?;
    let path = world.plant(&facts)?;
    judge(&world, &facts, &path, None, "darwin", "this Mac")
}

fn windows_planted() -> Result<(), String> {
    let facts = planted_facts()?;
    let world = World::new("windows")?;
    let path = world.plant(&facts)?;
    judge(
        &world,
        &facts,
        &path,
        Some("windows"),
        "win32",
        "Windows (DEEP_APP_TEST_PLATFORM=windows)",
    )
}

fn read_screen() {
    setup::assume_unfinished();
    let screen = setup::screen();
    let steps: Vec<String> = screen
        .agents
        .iter()
        .flat_map(|(_, _, steps)| steps.iter().map(|(key, _)| key.clone()))
        .collect();
    let adds = screen
        .lines
        .iter()
        .find(|(id, _)| *id == "adds")
        .map(|(_, line)| line.clone())
        .unwrap_or_default();
    println!("{RESULT}{}", json!({ "steps": steps, "adds": adds }));
}

fn main() {
    if std::env::var_os(ONE).is_some() {
        read_screen();
        return;
    }
    let filters: Vec<String> = std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .collect();
    let chosen: Vec<&Test> = TESTS
        .iter()
        .filter(|test| filters.is_empty() || filters.iter().any(|f| test.name.contains(f.as_str())))
        .collect();
    println!("\nrunning {} tests", chosen.len());
    let (mut passed, mut failed) = (0, 0);
    for test in chosen {
        match (test.run)() {
            Ok(()) => {
                println!("test {} ... ok", test.name);
                passed += 1;
            }
            Err(why) => {
                println!("test {} ... FAILED\n\n---- {} ----\n{why}\n", test.name, test.name);
                failed += 1;
            }
        }
    }
    let word = if failed == 0 { "ok" } else { "FAILED" };
    println!("test result: {word}. {passed} passed; {failed} failed; 0 ignored\n");
    std::process::exit(i32::from(failed > 0));
}
