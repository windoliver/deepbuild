mod bundle;
mod conn;
mod seal;
mod serve;

use std::net::TcpListener;
use std::path::Path;

use deep_net::server::Host;
use serde_json::json;

const USAGE: &str = "usage: deep-net-host --bundle <dir> --listen <addr:port> --cert <pem> --key <pem> --tokens <file> [--planted <name>]";

fn main() {
    if let Err(e) = start() {
        eprintln!("deep-net-host: {e}");
        std::process::exit(2);
    }
}

fn tokens(file: &str) -> Result<Vec<String>, String> {
    let text = std::fs::read_to_string(file).map_err(|e| format!("{file}: {e}"))?;
    Ok(text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(str::to_string)
        .collect())
}

fn start() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
    };
    let (Some(dir), Some(listen), Some(cert), Some(key)) = (
        flag("--bundle"),
        flag("--listen"),
        flag("--cert"),
        flag("--key"),
    ) else {
        return Err(USAGE.into());
    };
    let planted = match flag("--planted") {
        None => None,
        Some(name) => Some(serve::Planted::named(name).ok_or(format!("no planted host {name}"))?),
    };
    let held = match flag("--tokens") {
        Some(file) => tokens(file)?,
        None => Vec::new(),
    };
    let bundle = bundle::load(Path::new(dir)).map_err(|e| format!("the bundle {dir}: {e}"))?;
    let sealed = seal::sealed()?;
    let piece = bundle
        .piece(&sealed)
        .map_err(|e| format!("the bundle {dir}: {e}"))?;
    if piece.server.token && held.is_empty() {
        return Err(format!(
            "the bundle's net.server@1 item takes tokens, and no --tokens file names one\n{USAGE}"
        ));
    }
    let tls = deep_relay::relay::tls(cert, key)?;
    let listener = TcpListener::bind(listen).map_err(|e| format!("{listen}: {e}"))?;
    let addr = listener.local_addr().map_err(|e| e.to_string())?;
    let mut host = Host::new(piece.server, piece.logic, held.clone(), piece.runtime);
    host.orders_by_arrival = planted == Some(serve::Planted::ArrivalOrder);
    host.strips_after_serializing = planted == Some(serve::Planted::StripsAfterSerializing);
    println!(
        "{}",
        json!({"listening": addr.to_string(), "bundle": bundle.hash})
    );
    let links: Vec<String> = match host.cfg.token {
        true => held
            .iter()
            .map(|t| format!("index.html#token={t}"))
            .collect(),
        false => vec!["index.html".to_string()],
    };
    for link in links {
        println!("{}", json!({ "link": link }));
    }
    let record = serve::serve(listener, tls, host, planted).map_err(|e| e.to_string())?;
    println!("{}", json!({ "record": record.to_json() }));
    Ok(())
}
