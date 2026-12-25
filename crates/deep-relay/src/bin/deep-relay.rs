//! `deep-relay --listen <addr> --cert <pem> --key <pem> [--frames-per-s <n>] [--frame-bytes <n>]
//! [--connections <n>] [--planted <name>]`: the relay DeepBuild ships, serving relay@1 over https
//! until it is stopped. Once listening it prints one line, `{"listening": "<addr>", "profile": "<its build's>", "datagram": <whether it holds the UDP port of that number too>}`.

use std::net::{TcpListener, UdpSocket};
use std::sync::Arc;

use deep_relay::host;
use deep_relay::relay::{serve, Planted, Settings};
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, PrivateKeyDer};
use rustls::server::NoServerSessionStorage;
use rustls::ServerConfig;

#[cfg(unix)]
#[global_allocator]
static MEMORY: deep_relay::memory::Pages = deep_relay::memory::Pages;

const MOST_CONNECTIONS: u64 = 65_536;
const OWN_FILES: u64 = 8;

fn main() {
    if let Err(e) = start() {
        eprintln!("deep-relay: {e}");
        std::process::exit(2);
    }
}

fn start() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
    };
    let usage = "usage: deep-relay --listen <addr> --cert <pem> --key <pem> [--frames-per-s <n>] [--frame-bytes <n>] [--connections <n>]";
    let (Some(listen), Some(cert), Some(key)) = (flag("--listen"), flag("--cert"), flag("--key"))
    else {
        return Err(usage.into());
    };
    let mut settings = Settings::default();
    let count = |name: &str, most: u64| match flag(name) {
        None => Ok(None),
        Some(n) => match n.parse::<u64>() {
            Ok(n) if (1..=most).contains(&n) => Ok(Some(n)),
            _ => Err(format!("{name} takes a count from 1 to {most}, not {n}")),
        },
    };
    if let Some(n) = count("--frames-per-s", u16::MAX.into())? {
        settings.limits.frames_per_s = n;
    }
    if let Some(n) = count("--frame-bytes", u32::MAX.into())? {
        settings.limits.frame_bytes = n;
    }
    if let Some(n) = count("--connections", MOST_CONNECTIONS)? {
        settings.connections = n as usize;
    }
    if let Some(most) = host::open_files() {
        let connections = settings.connections as u64;
        if connections + OWN_FILES > most {
            return Err(format!("--connections {connections} is past what this process may open: its open-file limit is {most}, {OWN_FILES} of them the relay's own"));
        }
    }
    let planted = match flag("--planted") {
        None => None,
        Some(name) => Some(Planted::named(name).ok_or(format!("no planted relay {name}"))?),
    };
    let chain = CertificateDer::pem_file_iter(cert)
        .and_then(|certs| certs.collect::<Result<Vec<_>, _>>())
        .map_err(|e| format!("{cert}: {e}"))?;
    let key = PrivateKeyDer::from_pem_file(key).map_err(|e| format!("{key}: {e}"))?;
    let mut tls =
        ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
            .with_safe_default_protocol_versions()
            .map_err(|e| e.to_string())?
            .with_no_client_auth()
            .with_single_cert(chain, key)
            .map_err(|e| e.to_string())?;
    tls.session_storage = Arc::new(NoServerSessionStorage {});
    let listener = TcpListener::bind(listen).map_err(|e| format!("{listen}: {e}"))?;
    let addr = listener.local_addr().map_err(|e| e.to_string())?;
    settings.datagrams = UdpSocket::bind(addr).ok();
    let profile = if cfg!(debug_assertions) {
        "debug"
    } else {
        "release"
    };
    println!(
        "{}",
        serde_json::json!({"listening": addr.to_string(), "profile": profile, "datagram": settings.datagrams.is_some()})
    );
    serve(listener, tls, planted, settings);
    Ok(())
}
