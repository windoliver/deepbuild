use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};
use std::sync::Arc;
use std::time::{Duration, Instant};

use deep_relay::macos::{Connection, Event};
use deep_relay::relay::{serve, Planted, Settings};
use deep_relay::wire::{self, Frame, MatchId, FRAME_BYTES, HEADER};
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, PrivateKeyDer};
use rustls::ServerConfig;
use serde_json::{json, Value};

const ID: &str = "#2663.e0954011";
const FRAME: usize = FRAME_BYTES as usize;
const PLANT: &str = "forwards_to_other_match";
const WAIT: Duration = Duration::from_secs(10);
const LINGER: Duration = Duration::from_millis(500);

struct CountingFrames;
static COUNTING: AtomicBool = AtomicBool::new(false);
static FRAMES: AtomicUsize = AtomicUsize::new(0);
static SIZES: [AtomicUsize; 32] = [const { AtomicUsize::new(0) }; 32];

thread_local! {
    static ON_THE_RELAYS_THREAD: Cell<bool> = const { Cell::new(false) };
}

unsafe impl GlobalAlloc for CountingFrames {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        if l.size() >= FRAME
            && COUNTING.load(Relaxed)
            && ON_THE_RELAYS_THREAD.try_with(Cell::get).unwrap_or(false)
        {
            let n = FRAMES.fetch_add(1, Relaxed);
            if let Some(slot) = SIZES.get(n) {
                slot.store(l.size(), Relaxed);
            }
        }
        System.alloc(l)
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        System.dealloc(p, l)
    }
}

#[global_allocator]
static A: CountingFrames = CountingFrames;

struct Certs {
    folder: PathBuf,
}

impl Drop for Certs {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}

fn throwaway_certificates(tag: &str) -> Certs {
    let folder = std::env::temp_dir().join(format!(
        "deep-acceptance-2663-{tag}-{}",
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&folder);
    std::fs::create_dir_all(&folder).expect("a temporary folder");
    let at = |name: &str| folder.join(name).to_str().expect("a UTF-8 path").to_string();
    let files = [
        ("ca.cnf", "[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = deep-2663 throwaway test authority\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n"),
        ("relay.cnf", "[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = 127.0.0.1\n"),
        ("relay.ext", "subjectAltName = IP:127.0.0.1\nbasicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\n"),
    ];
    for (name, text) in files {
        std::fs::write(at(name), text).expect("an openssl config");
    }
    let [p256, ca_key, ca_pem, ca_cnf, relay_key, relay_csr, relay_cnf, relay_pem, relay_ext] = [
        "p256.pem", "ca.key", "ca.pem", "ca.cnf", "relay.key", "relay.csr", "relay.cnf",
        "relay.pem", "relay.ext",
    ]
    .map(at);
    let curve = format!("ec:{p256}");
    let steps: [&[&str]; 4] = [
        &["ecparam", "-name", "prime256v1", "-param_enc", "named_curve", "-out", &p256],
        &[
            "req", "-x509", "-new", "-newkey", &curve, "-nodes", "-keyout", &ca_key, "-out",
            &ca_pem, "-days", "2", "-config", &ca_cnf, "-extensions", "ca",
        ],
        &[
            "req", "-new", "-newkey", &curve, "-nodes", "-keyout", &relay_key, "-out", &relay_csr,
            "-config", &relay_cnf,
        ],
        &[
            "x509", "-req", "-in", &relay_csr, "-CA", &ca_pem, "-CAkey", &ca_key, "-set_serial",
            "2663", "-out", &relay_pem, "-days", "2", "-sha256", "-extfile", &relay_ext,
        ],
    ];
    for args in steps {
        let made = Command::new("openssl").args(args).current_dir(&folder).output();
        match made {
            Ok(o) if o.status.success() => {}
            Ok(o) => panic!("BLOCKED: openssl {} failed: {}", args[0], String::from_utf8_lossy(&o.stderr)),
            Err(e) => panic!("BLOCKED: openssl, which makes the relay's throwaway certificate, can't be started: {e}"),
        }
    }
    Certs { folder }
}

fn tls_of(certs: &Certs) -> ServerConfig {
    let chain = CertificateDer::pem_file_iter(certs.folder.join("relay.pem"))
        .and_then(|c| c.collect::<Result<Vec<_>, _>>())
        .expect("the relay's certificate");
    let key = PrivateKeyDer::from_pem_file(certs.folder.join("relay.key")).expect("its key");
    ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions()
        .expect("TLS versions")
        .with_no_client_auth()
        .with_single_cert(chain, key)
        .expect("a server config")
}

fn start_relay(certs: &Certs, planted: Option<Planted>, counted: bool) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").expect("a local port");
    let url = format!("https://{}", listener.local_addr().expect("its address"));
    let tls = tls_of(certs);
    std::thread::spawn(move || {
        ON_THE_RELAYS_THREAD.with(|on| on.set(counted));
        serve(listener, tls, planted, Settings::default());
    });
    url
}

struct Player {
    conn: Connection,
    seat: u8,
    frames: Vec<Vec<u8>>,
    controls: Vec<Value>,
}

impl Player {
    fn take(&mut self, wait: Duration) {
        while let Ok(Some(event)) = self.conn.next(wait) {
            match event {
                Event::Frame(f) => self.frames.push(f),
                Event::Control(c) => self.controls.push(c),
            }
        }
    }

    fn wait_for(&mut self, done: impl Fn(&Player) -> bool) -> bool {
        let until = Instant::now() + WAIT;
        while !done(self) && Instant::now() < until {
            if let Ok(Some(event)) = self.conn.next(Duration::from_millis(50)) {
                match event {
                    Event::Frame(f) => self.frames.push(f),
                    Event::Control(c) => self.controls.push(c),
                }
            }
        }
        done(self)
    }
}

fn seat_room(url: &str, ca: &[u8], game: MatchId, players: u8) -> Vec<Player> {
    let mut room: Vec<Player> = (0..players)
        .map(|_| {
            let (mut conn, _) = Connection::open(url, ca).expect("a connection to the relay");
            let join = json!({"join": {"match": wire::hex(&game), "players": players, "open": true}});
            conn.send_control(&join).expect("a join");
            let mut player = Player {
                conn,
                seat: u8::MAX,
                frames: Vec::new(),
                controls: Vec::new(),
            };
            let joined = |p: &Player| p.controls.iter().any(|c| c.get("joined").is_some());
            assert!(
                player.wait_for(joined),
                "{ID}: the relay seats a join of its room: {:?}",
                player.controls
            );
            let seat = player.controls.iter().find_map(|c| c["joined"]["player"].as_u64());
            player.seat = seat.expect("a seat") as u8;
            player
        })
        .collect();
    for player in &mut room {
        let started = |p: &Player| p.controls.iter().any(|c| c.get("start").is_some());
        assert!(player.wait_for(started), "{ID}: the room of {players} starts");
    }
    room
}

fn frame_of(game: MatchId, seat: u8, first: u32) -> Vec<u8> {
    let entries = (0..FRAME - HEADER - 2)
        .map(|i| (i as u32).wrapping_mul(2_654_435_761).wrapping_add(first) as u8 ^ (i >> 8) as u8)
        .collect();
    let bytes = Frame {
        game,
        player: seat,
        confirmed: 0,
        first,
        steps: vec![entries],
    }
    .encode();
    assert_eq!(bytes.len(), FRAME, "{ID}: the test's frame is 64 KB");
    bytes
}

struct Reading {
    problems: Vec<String>,
    frame_sized: Vec<usize>,
}

fn one_frame_to_a_room_of_eight(planted: Option<Planted>, counted: bool, tag: &str) -> Reading {
    let certs = throwaway_certificates(tag);
    let ca = std::fs::read(certs.folder.join("ca.pem")).expect("the authority");
    let url = start_relay(&certs, planted, counted);
    let (eight, other) = ([0x26; 16], [0x63; 16]);
    let mut room = seat_room(&url, &ca, eight, 8);
    let mut beside = seat_room(&url, &ca, other, 2);
    let sender = room.iter().position(|p| p.seat == 0).expect("a player in seat 0");
    let sent = [frame_of(eight, 0, 0), frame_of(eight, 0, 1)];
    let mut problems = Vec::new();
    let mut frame_sized = Vec::new();
    for (k, frame) in sent.iter().enumerate() {
        let counting = counted && k == 1;
        if counting {
            FRAMES.store(0, Relaxed);
            COUNTING.store(true, Relaxed);
        }
        room[sender].conn.send_frame(frame.clone()).expect("the frame is sent");
        for (i, player) in room.iter_mut().enumerate() {
            if i != sender && !player.wait_for(|p| p.frames.len() > k) {
                problems.push(format!(
                    "player {} of the room of eight never received frame {k}",
                    player.seat
                ));
            }
        }
        if counting {
            COUNTING.store(false, Relaxed);
            frame_sized = (0..FRAMES.load(Relaxed))
                .map(|i| SIZES.get(i).map_or(0, |s| s.load(Relaxed)))
                .collect();
        }
    }
    for player in room.iter_mut().chain(beside.iter_mut()) {
        player.take(LINGER);
    }
    for (i, player) in room.iter().enumerate() {
        let want: &[Vec<u8>] = if i == sender { &[] } else { &sent };
        if player.frames != want {
            let got: Vec<String> = player
                .frames
                .iter()
                .map(|f| match sent.iter().position(|s| s == f) {
                    Some(k) => format!("frame {k}"),
                    None => format!("{} bytes that aren't a frame it sent", f.len()),
                })
                .collect();
            problems.push(format!(
                "player {} of the room of eight received {:?}, not the {} frames sent to it",
                player.seat,
                got,
                want.len()
            ));
        }
    }
    for player in &beside {
        if !player.frames.is_empty() {
            let theirs = player.frames.iter().filter(|f| f[..16] == eight).count();
            problems.push(format!(
                "player {} of the other room received {} frames, {theirs} of them the room of eight's",
                player.seat,
                player.frames.len()
            ));
        }
    }
    Reading {
        problems,
        frame_sized,
    }
}

#[test]
fn ac4_one_64_kb_frame_forwarded_to_a_room_of_eight_allocates_one_frames_bytes_and_each_player_receives_the_bytes_sent(
) {
    let reading = one_frame_to_a_room_of_eight(None, true, "relay-frame");
    eprintln!(
        "{ID}: on the relay's thread, the second 64 KB frame to the room of eight made {} allocations of at least {FRAME} B: {:?}",
        reading.frame_sized.len(),
        reading.frame_sized
    );
    assert!(reading.problems.is_empty(), "{ID}: {}", reading.problems.join("; "));
    assert!(
        reading.frame_sized.len() <= 1,
        "{ID}: one 64 KB frame forwarded to the room of eight allocates {} blocks of at least one frame's {FRAME} B on the relay's thread ({:?} B), not at most one frame's bytes",
        reading.frame_sized.len(),
        reading.frame_sized
    );
}

#[test]
fn ac4_a_planted_relay_that_hands_one_player_another_rooms_frame_fails_naming_the_player() {
    let planted = Planted::named(PLANT).expect("the planted relay forwards_to_other_match");
    let reading = one_frame_to_a_room_of_eight(Some(planted), false, "relay-crossed");
    eprintln!("{ID}: planted {PLANT}: {}", reading.problems.join("; "));
    assert!(
        reading
            .problems
            .iter()
            .any(|p| p.starts_with("player ") && p.contains(" of the other room received ")),
        "{ID}: the planted relay {PLANT} passes: no player of the other room is named as receiving the room of eight's frame"
    );
}
