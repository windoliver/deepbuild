//! `deep-relay-suite --relay https://<host> [--ca <pem>] [--transport datagram|websocket]`: the relay suite against that relay, trusting `<pem>`'s
//! authorities or the platform's. Its last stdout line is the report; it exits 0 on PASS and 1 on FAIL.

use deep_relay::macos::Over;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
    };
    let Some(relay) = flag("--relay") else {
        eprintln!("usage: deep-relay-suite --relay https://<host> [--ca <pem>] [--transport datagram|websocket]");
        std::process::exit(2);
    };
    let ca = flag("--ca").map(|ca| {
        std::fs::read(ca).unwrap_or_else(|e| {
            eprintln!("deep-relay-suite: {ca}: {e}");
            std::process::exit(2);
        })
    });
    let over = flag("--transport").map_or("websocket", String::as_str);
    let Some(over) = Over::named(over) else {
        eprintln!("deep-relay-suite: --transport takes datagram or websocket, not {over}");
        std::process::exit(2);
    };
    let report = deep_relay::suite::run(relay, ca.as_deref(), over);
    println!("{report}");
    std::process::exit(if report["status"] == "PASS" { 0 } else { 1 });
}
