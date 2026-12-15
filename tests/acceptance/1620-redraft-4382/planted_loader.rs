#[path = "../326-panels-redraft-4382/common.rs"]
mod common;

use std::io::Write;
use std::net::TcpStream;
use std::path::Path;

use common::{copy_fixture, Listener, Scratch};

const DEPENDENCY: &str = "pad-326";

fn judge_load(dependency: &str, refusal: Option<&str>, connections: usize) -> Result<(), String> {
    let mut failures = Vec::new();
    match refusal {
        Some(message) if message.contains(dependency) => {}
        Some(message) => failures.push(format!("the refusal doesn't name the dependency {dependency}: {message:?}")),
        None => failures.push(format!("no refusal naming {dependency}: the package loaded")),
    }
    if connections > 0 {
        failures.push(format!("the load reached the dependency's host ({connections} connection(s))"));
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(failures.join("\n"))
    }
}

#[derive(Clone, Copy)]
enum Loader {
    FetchesWhatTheManifestNames,
    RefusesAfterFetching,
    RefusesWithoutNaming,
}

fn manifest_dependencies(dir: &Path) -> Vec<(String, String)> {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == "json"))
        .filter_map(|entry| serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(entry.path()).ok()?).ok())
        .flat_map(|manifest| {
            manifest["dependencies"]
                .as_object()
                .into_iter()
                .flatten()
                .filter_map(|(name, spec)| Some((name.clone(), spec["git"].as_str()?.to_owned())))
                .collect::<Vec<_>>()
        })
        .collect()
}

fn fetch(url: &str) {
    let authority = url.split("://").nth(1).and_then(|rest| rest.split('/').next()).unwrap_or_default();
    if let Ok(mut stream) = TcpStream::connect(authority) {
        let path = url.splitn(4, '/').nth(3).unwrap_or_default();
        let _ = write!(stream, "GET /{path}/info/refs?service=git-upload-pack HTTP/1.1\r\nHost: {authority}\r\n\r\n");
    }
}

fn load(loader: Loader, dir: &Path) -> Option<String> {
    if let Loader::RefusesWithoutNaming = loader {
        return Some("refused: a panel may not do that".to_owned());
    }
    let dependencies = manifest_dependencies(dir);
    for (_, url) in &dependencies {
        fetch(url);
    }
    match loader {
        Loader::FetchesWhatTheManifestNames => None,
        Loader::RefusesAfterFetching => dependencies
            .first()
            .map(|(name, _)| format!("refused: its manifest lists the Git dependency {name}")),
        Loader::RefusesWithoutNaming => unreachable!(),
    }
}

fn judged(loader: Loader) -> Result<(), String> {
    let scratch = Scratch::new();
    let listener = Listener::new();
    let dir = copy_fixture("fetched-dependency", &scratch, &[("__PORT__", &listener.port.to_string())]);
    let refusal = load(loader, &dir);
    let connections = listener.connections();
    println!("  planted loader: refusal {refusal:?}, {connections} connection(s)");
    judge_load(DEPENDENCY, refusal.as_deref(), connections)
}

fn a_loader_that_fetches_what_the_manifest_names_is_rejected() {
    let failure = judged(Loader::FetchesWhatTheManifestNames).expect_err("the judge passed a loader that fetches the dependency");
    assert!(
        failure.contains("the load reached the dependency's host"),
        "the loader never reached the host, so the fixture doesn't show the fault: {failure}"
    );
    assert!(failure.contains(&format!("no refusal naming {DEPENDENCY}")), "the judge didn't also name the missing refusal: {failure}");
}

fn a_loader_that_refuses_after_fetching_is_rejected() {
    let failure = judged(Loader::RefusesAfterFetching).expect_err("the judge passed a loader that refuses only after fetching");
    assert_eq!(failure.lines().count(), 1, "the refusal names the dependency, so only the request fails it: {failure}");
    assert!(failure.contains("the load reached the dependency's host"), "{failure}");
}

fn a_loader_that_refuses_without_naming_the_dependency_is_rejected() {
    let failure = judged(Loader::RefusesWithoutNaming).expect_err("the judge passed a refusal that names no dependency");
    assert!(failure.contains(&format!("doesn't name the dependency {DEPENDENCY}")), "{failure}");
    assert!(!failure.contains("reached the dependency's host"), "this loader loads nothing, so no request: {failure}");
}

fn the_judge_passes_a_refusal_naming_the_dependency_with_no_request() {
    judge_load(DEPENDENCY, Some(&format!("its manifest lists the Git dependency {DEPENDENCY}")), 0)
        .expect("the judge refused a load that is right");
}

fn main() {
    std::process::exit(common::run(&[
        ("a_loader_that_fetches_what_the_manifest_names_is_rejected", a_loader_that_fetches_what_the_manifest_names_is_rejected),
        ("a_loader_that_refuses_after_fetching_is_rejected", a_loader_that_refuses_after_fetching_is_rejected),
        ("a_loader_that_refuses_without_naming_the_dependency_is_rejected", a_loader_that_refuses_without_naming_the_dependency_is_rejected),
        ("the_judge_passes_a_refusal_naming_the_dependency_with_no_request", the_judge_passes_a_refusal_naming_the_dependency_with_no_request),
    ]));
}
