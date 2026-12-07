fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(suite::run());
    #[cfg(not(target_os = "macos"))]
    {
        println!("acceptance_1425_redraft_4375: INCONCLUSIVE; the app's window opens on macOS only, so nothing ran");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod suite {
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::time::Instant;

    use deep_shell::ui::*;
    use serde_json::{json, Value};

    const AC2_PACK: &str = "#1425.782e7a69 a panel importing \"gpui-kit\" is refused at pack check, naming the module and line";
    const AC2_LOAD: &str = "#1425.782e7a69 a panel importing \"gpui-kit\" is refused at load, naming the module and line";
    const AC2_PLANT: &str = "#1425.782e7a69 planted: a host that skips the load check loads the gpui-kit panel, and the load judge fails it naming the panel";
    const AC3_OFF: &str = "#1425.229fbfbb a panel using a name off the catalog is refused at pack check and at load, naming it and the closest catalog name";
    const AC5_LOAD: &str = "#1425.30ab78a9 the load path timed with the module check and without it, for each of the 12 panels";
    const AC7_PACK: &str = "#1425.711d0cb9 a panel whose list runs script per frame is refused at pack check, naming the component";
    const AC7_PLANT: &str = "#1425.711d0cb9 planted: a pack check that skips the per-frame check passes the panel, and the judge fails it naming the panel";

    const MODULE: &str = "@deepbuild/panel";
    const PLANT: &str = "DEEP_HUB_PLANT";
    const LOAD_UNCHECKED: &str = "panel-load-unchecked";
    const PER_FRAME_UNCHECKED: &str = "panel-per-frame-unchecked";
    const TOOLKIT: &str = "imports-gpui-kit";
    const TOOLKIT_LINE: usize = 3;
    const PER_FRAME: [(&str, &str); 2] = [("scripted-cells", "DataTable"), ("scripted-rows", "list")];
    const PANELS: [&str; 12] = [
        "338-canvas",
        "338-cap20",
        "338-drop-folded",
        "338-hide-newest",
        "338-home",
        "338-line",
        "338-list-superseded",
        "338-needs-you",
        "338-sidebar",
        "338-tab",
        "claude-code",
        "codex",
    ];
    const RUNS: usize = 5;
    const LOADS: usize = 15;

    type Check = fn() -> Result<(), String>;

    pub fn run() -> i32 {
        let args: Vec<String> = std::env::args().skip(1).collect();
        if args.first().map(String::as_str) == Some("--child") {
            return child(&args[1..]);
        }
        let tests: [(&str, Check); 7] = [
            (AC2_PACK, ac2_pack),
            (AC2_LOAD, ac2_load),
            (AC2_PLANT, ac2_plant),
            (AC3_OFF, ac3_off_catalog),
            (AC5_LOAD, ac5_load_path),
            (AC7_PACK, ac7_pack),
            (AC7_PLANT, ac7_plant),
        ];
        let filters: Vec<&String> = args.iter().filter(|a| !a.starts_with('-')).collect();
        let chosen: Vec<_> = tests
            .iter()
            .filter(|(name, _)| filters.is_empty() || filters.iter().any(|f| name.contains(f.as_str())))
            .collect();
        if chosen.is_empty() {
            println!("\ntest result: INCONCLUSIVE. the filter names no test; nothing ran");
            return 1;
        }
        println!("\nrunning {} tests", chosen.len());
        let mut failed = 0;
        for (name, check) in &chosen {
            match check() {
                Ok(()) => println!("test {name} ... ok"),
                Err(message) => {
                    failed += 1;
                    println!("test {name} ... FAILED\n\n---- {name} ----\n{message}\n");
                }
            }
        }
        let word = if failed == 0 { "ok" } else { "FAILED" };
        println!("test result: {word}. {} passed; {failed} failed\n", chosen.len() - failed);
        i32::from(failed > 0)
    }

    fn fixture(name: &str) -> PathBuf {
        deep_replica::repo_root().join("tests/acceptance/1425/fixtures").join(name)
    }

    fn panel(name: &str) -> PathBuf {
        deep_replica::repo_root().join("crates/deep-app/panels").join(name)
    }

    struct Blank;
    impl Render for Blank {
        fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
            div()
        }
    }

    fn child(args: &[String]) -> i32 {
        let dir = Path::new(args.get(1).map(String::as_str).unwrap_or_default());
        let answer = match args.first().map(String::as_str) {
            Some("pack") => deep_replica::kit::panel(dir).to_json(),
            Some("load") => match mount_in_window(dir, 1) {
                Ok(_) => json!({ "loaded": true }),
                Err(why) => json!({ "loaded": false, "refusal": why }),
            },
            Some("time") => match mount_in_window(dir, RUNS * LOADS + 1) {
                Ok(ms) => json!({ "medians": ms[1..].chunks(LOADS).map(|run| median(run.to_vec())).collect::<Vec<_>>() }),
                Err(why) => json!({ "error": why }),
            },
            other => json!({ "error": format!("no child mode {other:?}") }),
        };
        println!("{}", json!({ "child": answer }));
        0
    }

    fn mount_in_window(dir: &Path, times: usize) -> Result<Vec<f64>, String> {
        let mut cx = deep_replica::headless_context();
        let runtime = deep_app::new_runtime().map_err(|error| format!("no panel runtime: {error:#}"))?;
        let handle: AnyWindowHandle = cx
            .update(|cx| cx.open_window(deep_replica::shell::window_options(), |_, cx| cx.new(|_| Blank)))
            .map_err(|error| format!("no window: {error:#}"))?
            .into();
        let mut ms = Vec::new();
        for _ in 0..times {
            let started = Instant::now();
            cx.update_window(handle, |_, window, cx| {
                deep_app::mount_panel(&runtime, dir, window, cx)
                    .map(drop)
                    .map_err(|error| format!("{error:#}"))
            })
            .map_err(|error| error.to_string())??;
            ms.push(started.elapsed().as_secs_f64() * 1000.);
            cx.run_until_parked();
        }
        Ok(ms)
    }

    fn in_child(mode: &str, dir: &Path, plant: Option<&str>) -> Result<Value, String> {
        let mut command = Command::new(std::env::current_exe().map_err(|e| e.to_string())?);
        command.args(["--child", mode]).arg(dir).env_remove(PLANT);
        if let Some(plant) = plant {
            command.env(PLANT, plant);
        }
        let out = command.output().map_err(|e| e.to_string())?;
        let stdout = String::from_utf8_lossy(&out.stdout);
        stdout
            .lines()
            .rev()
            .find_map(|line| serde_json::from_str::<Value>(line).ok().filter(|v| v.get("child").is_some()))
            .map(|v| v["child"].clone())
            .ok_or_else(|| {
                format!(
                    "the {mode} of {} answered nothing (exit {:?}):\n{stdout}\n{}",
                    dir.display(),
                    out.status.code(),
                    String::from_utf8_lossy(&out.stderr)
                )
            })
    }

    fn pack(dir: &Path, plant: Option<&str>) -> Result<(), String> {
        let verdict = in_child("pack", dir, plant)?;
        match verdict["result"].as_str() {
            Some("pass") => Ok(()),
            Some("fail") => Err(verdict["names"].as_str().unwrap_or("(a refusal that names nothing)").to_owned()),
            _ => Err(format!("BLOCKED: the pack check answered {verdict}")),
        }
    }

    fn load(dir: &Path, plant: Option<&str>) -> Result<(), String> {
        let answer = in_child("load", dir, plant)?;
        match answer["loaded"].as_bool() {
            Some(true) => Ok(()),
            Some(false) => Err(answer["refusal"].as_str().unwrap_or_default().to_owned()),
            None => Err(format!("BLOCKED: the load answered {answer}")),
        }
    }

    fn names(text: &str, word: &str) -> bool {
        let part = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_');
        text.match_indices(word)
            .any(|(at, _)| !part(text[..at].chars().next_back()) && !part(text[at + word.len()..].chars().next()))
    }

    fn names_line(text: &str, line: usize) -> bool {
        [format!("main.js:{line}"), format!("line {line}")].iter().any(|form| {
            text.match_indices(form.as_str())
                .any(|(at, _)| !text[at + form.len()..].starts_with(|c: char| c.is_ascii_digit()))
        })
    }

    fn judge_toolkit(panel: &str, at: &str, result: Result<(), String>) -> Result<(), String> {
        match result {
            Ok(()) => Err(format!("{panel}: {at} took a panel that imports \"gpui-kit\" on line {TOOLKIT_LINE}")),
            Err(why) if names(&why, "gpui-kit") && names_line(&why, TOOLKIT_LINE) => Ok(()),
            Err(why) => Err(format!(
                "{panel}: {at} refused it without naming the module \"gpui-kit\" and line {TOOLKIT_LINE}: {why}"
            )),
        }
    }

    fn ac2_pack() -> Result<(), String> {
        judge_toolkit(TOOLKIT, "the pack check", pack(&fixture(TOOLKIT), None))
    }

    fn ac2_load() -> Result<(), String> {
        judge_toolkit(TOOLKIT, "the load", load(&fixture(TOOLKIT), None))
    }

    fn ac2_plant() -> Result<(), String> {
        let dir = fixture(TOOLKIT);
        judge_toolkit(TOOLKIT, "the load", load(&dir, None))
            .map_err(|why| format!("the real loader must refuse the panel before its plant means anything: {why}"))?;
        let planted = load(&dir, Some(LOAD_UNCHECKED));
        if let Err(why) = &planted {
            return Err(format!("BLOCKED: {PLANT}={LOAD_UNCHECKED} didn't load the panel, so it isn't a loader that skips the load check: {why}"));
        }
        match judge_toolkit(TOOLKIT, "the planted load", planted) {
            Err(failure) if failure.contains(TOOLKIT) => Ok(()),
            other => Err(format!("the judge didn't fail the planted loader naming the panel: {other:?}")),
        }
    }

    fn catalog_components() -> Result<Vec<(String, String)>, String> {
        let path = deep_replica::repo_root().join("crates/deep-app/panel-catalog.json");
        let value: Value = serde_json::from_str(&std::fs::read_to_string(&path).map_err(|e| e.to_string())?)
            .map_err(|e| format!("the catalog isn't JSON: {e}"))?;
        let entries = value["components"].as_array().filter(|a| !a.is_empty()).ok_or("the catalog has no components")?;
        entries
            .iter()
            .map(|entry| match (entry["name"].as_str(), entry["example"].as_str()) {
                (Some(name), Some(example)) if !name.is_empty() && !example.trim().is_empty() => {
                    Ok((name.to_owned(), example.to_owned()))
                }
                _ => Err(format!("a catalog component with no name or example: {entry}")),
            })
            .collect()
    }

    fn distance(a: &str, b: &str) -> usize {
        let b: Vec<char> = b.chars().collect();
        let mut row: Vec<usize> = (0..=b.len()).collect();
        for (i, ca) in a.chars().enumerate() {
            let mut diagonal = row[0];
            row[0] = i + 1;
            for (j, cb) in b.iter().enumerate() {
                let next = (row[j + 1] + 1).min(row[j] + 1).min(diagonal + usize::from(ca != *cb));
                diagonal = row[j + 1];
                row[j + 1] = next;
            }
        }
        row[b.len()]
    }

    fn typo(components: &[(String, String)]) -> Option<(String, String, String)> {
        components.iter().find_map(|(name, example)| {
            let off = format!("{name}{}", name.chars().last()?);
            let nearest = components
                .iter()
                .filter(|(other, _)| other != name)
                .all(|(other, _)| distance(&off, other) > distance(&off, name) + 1);
            (nearest && !components.iter().any(|(other, _)| *other == off)).then(|| (name.clone(), off, example.clone()))
        })
    }

    fn example_panel(dir: &Path, name: &str, expression: &str) -> Result<(), String> {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        std::fs::write(
            dir.join("main.js"),
            format!(
                "import {{ View, div, {name} }} from \"{MODULE}\";\n\nexport default class Example extends View {{\n  render() {{\n    return div().size_full().child({expression});\n  }}\n}}\n"
            ),
        )
        .map_err(|e| e.to_string())
    }

    fn ac3_off_catalog() -> Result<(), String> {
        let components = catalog_components()?;
        let (name, off, example) = typo(&components).ok_or("no catalog name has a typo nearer to it than to every other")?;
        let scratch = std::env::temp_dir().join(format!("deep-1425-4375-{}", std::process::id()));
        let control = scratch.join("control");
        let planted = scratch.join("planted");
        example_panel(&control, &name, &example)?;
        example_panel(&planted, &off, &example.replacen(name.as_str(), &off, 1))?;
        let mut problems = Vec::new();
        for (at, result) in [("pack check", pack(&control, None)), ("load", load(&control, None))] {
            if let Err(why) = result {
                problems.push(format!("the {at} refused the control panel, which uses the catalog's {name}: {why}"));
            }
        }
        for (at, result) in [("pack check", pack(&planted, None)), ("load", load(&planted, None))] {
            match result {
                Ok(()) => problems.push(format!("the {at} took a panel using {off}, a name off the catalog")),
                Err(why) if names(&why, &off) && names(&why, &name) => {}
                Err(why) => problems.push(format!("the {at} refused {off} without naming both it and the closest catalog name {name}: {why}")),
            }
        }
        let _ = std::fs::remove_dir_all(&scratch);
        if problems.is_empty() {
            Ok(())
        } else {
            Err(problems.join("\n"))
        }
    }

    fn median(mut samples: Vec<f64>) -> f64 {
        samples.sort_by(f64::total_cmp);
        samples[samples.len() / 2]
    }

    fn medians(dir: &Path, plant: Option<&str>) -> Result<Vec<f64>, String> {
        let answer = in_child("time", dir, plant)?;
        answer["medians"]
            .as_array()
            .filter(|runs| runs.len() == RUNS)
            .map(|runs| runs.iter().filter_map(Value::as_f64).collect::<Vec<_>>())
            .filter(|runs| runs.len() == RUNS)
            .ok_or_else(|| format!("{} didn't load {} times: {answer}", dir.display(), RUNS * LOADS + 1))
    }

    fn ac5_load_path() -> Result<(), String> {
        let toolkit = fixture(TOOLKIT);
        if load(&toolkit, None).is_ok() {
            return Err("the load path has no module check to time: the panel importing \"gpui-kit\" loads".into());
        }
        load(&toolkit, Some(LOAD_UNCHECKED))
            .map_err(|why| format!("BLOCKED: {PLANT}={LOAD_UNCHECKED} isn't a loader without the check: {why}"))?;
        let mut readings = serde_json::Map::new();
        for name in PANELS {
            let dir = panel(name);
            let checked = medians(&dir, None).map_err(|why| format!("{name}: {why}"))?;
            let unchecked = medians(&dir, Some(LOAD_UNCHECKED)).map_err(|why| format!("{name}: {why}"))?;
            readings.insert(name.into(), json!({ "checkedMs": checked, "uncheckedMs": unchecked }));
        }
        if let Some(out) = std::env::var_os("DEEP_1425_OUT") {
            let out = PathBuf::from(out);
            std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            std::fs::write(out.join("load.json"), Value::Object(readings).to_string()).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    fn names_component(text: &str, component: &str) -> bool {
        if component.starts_with(|c: char| c.is_ascii_uppercase()) {
            return names(text, component);
        }
        let call = format!("{component}(");
        ['`', '"', '\''].iter().any(|q| text.contains(&format!("{q}{component}{q}")))
            || text.match_indices(call.as_str()).any(|(at, _)| {
                !text[..at].chars().next_back().is_some_and(|c| c.is_alphanumeric() || c == '_')
            })
    }

    fn judge_per_frame(panel: &str, component: &str, result: Result<(), String>) -> Result<(), String> {
        match result {
            Ok(()) => Err(format!("{panel}: the pack check passed a panel whose {component} runs script per frame")),
            Err(why) if names_component(&why, component) => Ok(()),
            Err(why) => Err(format!("{panel}: the pack check refused it without naming {component}: {why}")),
        }
    }

    fn ac7_pack() -> Result<(), String> {
        let problems: Vec<String> = PER_FRAME
            .iter()
            .filter_map(|(panel, component)| judge_per_frame(panel, component, pack(&fixture(panel), None)).err())
            .collect();
        if problems.is_empty() {
            Ok(())
        } else {
            Err(problems.join("\n"))
        }
    }

    fn ac7_plant() -> Result<(), String> {
        let mut problems = Vec::new();
        for (panel, component) in PER_FRAME {
            let dir = fixture(panel);
            if let Err(why) = judge_per_frame(panel, component, pack(&dir, None)) {
                problems.push(format!("the real pack check must refuse it before its plant means anything: {why}"));
                continue;
            }
            match judge_per_frame(panel, component, pack(&dir, Some(PER_FRAME_UNCHECKED))) {
                Err(failure) if failure.contains(panel) && failure.contains("passed") => {}
                Err(failure) => problems.push(format!(
                    "BLOCKED: under {PLANT}={PER_FRAME_UNCHECKED} the pack check still refused {panel}, so the plant skips nothing: {failure}"
                )),
                Ok(()) => problems.push(format!("the judge passed the planted pack check on {panel}")),
            }
        }
        if problems.is_empty() {
            Ok(())
        } else {
            Err(problems.join("\n"))
        }
    }
}
