#![cfg(target_os = "linux")]

use deep_gpu::device::{Backend, Device, Gpu};
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::sync::{mpsc, Arc, Barrier};
use std::thread;
use std::time::{Duration, Instant};

const STUCK: Duration = Duration::from_secs(20);
const THREADS: usize = 4;

fn open() -> Arc<Gpu> {
    Gpu::open(Backend::Gpu).unwrap_or_else(|e| panic!("BLOCKED: no GPU device opened: {e}"))
}

fn make_a_pipeline(device: &Device, n: usize) {
    let raw: &wgpu::Device = &device.device;
    let source = format!(
        "@group(0) @binding(0) var<storage, read_write> held: array<u32>;\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3<u32>) {{ held[id.x] = id.x * {n}u; }}"
    );
    let module = raw.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(source.into()),
    });
    drop(raw.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: None,
        compilation_options: Default::default(),
        cache: None,
    }));
}

fn stagger(round: usize, n: usize) {
    thread::sleep(Duration::from_micros(((round * 37 + n * 911) % 4000) as u64));
}

fn one_device(round: usize, joined: bool) {
    let gpu = open();
    let ready = Arc::new(Barrier::new(THREADS + 1));
    let users: Vec<_> = (0..THREADS)
        .map(|n| {
            let (device, ready) = (gpu.device(), ready.clone());
            thread::spawn(move || {
                make_a_pipeline(&device, round * THREADS + n + 2);
                drop(device);
                ready.wait();
                stagger(round, n);
            })
        })
        .collect();
    ready.wait();
    if joined {
        users.into_iter().for_each(|t| t.join().unwrap());
        drop(gpu);
    } else {
        drop(gpu);
        users.into_iter().for_each(|t| t.join().unwrap());
    }
}

fn five_devices(round: usize) {
    let ready = Arc::new(Barrier::new(5));
    let owners: Vec<_> = (0..5)
        .map(|n| {
            let ready = ready.clone();
            thread::spawn(move || {
                let gpu = open();
                make_a_pipeline(&gpu.device(), round * 5 + n + 2);
                ready.wait();
                stagger(round, n);
                drop(gpu);
            })
        })
        .collect();
    owners.into_iter().for_each(|t| t.join().unwrap());
}

fn five_closed_after(round: usize) {
    let users: Vec<_> = (0..5)
        .map(|n| {
            thread::spawn(move || {
                let gpu = open();
                make_a_pipeline(&gpu.device(), round * 5 + n + 2);
                gpu
            })
        })
        .collect();
    let gpus: Vec<_> = users.into_iter().map(|t| t.join().unwrap()).collect();
    drop(gpus);
}

const CHILD: &str = "DIAG_CLOSE_FROM";

fn watch(name: &str, processes: usize, rounds: usize, round: impl Fn(usize)) {
    if let Ok(from) = std::env::var(CHILD) {
        let from: usize = from.parse().unwrap();
        for n in from..from + rounds {
            round(n);
            println!("\nROUND {n}");
        }
        println!("\nROUNDS DONE");
        return;
    }
    let from = Instant::now();
    let (mut ended, mut stuck) = (0, 0);
    for p in 0..processes {
        let mut child = Command::new(std::env::current_exe().unwrap())
            .args([name, "--exact", "--nocapture"])
            .env(CHILD, (p * rounds).to_string())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let out = BufReader::new(child.stdout.take().unwrap());
        let (tx, lines) = mpsc::channel();
        thread::spawn(move || {
            for line in out.lines().map_while(Result::ok) {
                if line.starts_with("ROUND") && tx.send(line).is_err() {
                    break;
                }
            }
        });
        let mut here = 0;
        let end = loop {
            match lines.recv_timeout(STUCK) {
                Ok(line) if line == "ROUNDS DONE" => break "done",
                Ok(_) => here += 1,
                Err(mpsc::RecvTimeoutError::Timeout) => break "STUCK",
                Err(mpsc::RecvTimeoutError::Disconnected) => break "died",
            }
        };
        ended += here;
        if end == "STUCK" {
            stuck += 1;
            child.kill().unwrap();
        }
        let status = child.wait().unwrap();
        eprintln!("DIAG {name} process {}: {here} of {rounds} rounds ended, {end}, {status}, {:.1} s in", p + 1, from.elapsed().as_secs_f64());
        assert!(end != "died", "DIAG {name}: process {} died", p + 1);
        if stuck == 3 {
            break;
        }
    }
    eprintln!("DIAG {name}: {ended} rounds ended, {stuck} stuck, {:.1} s", from.elapsed().as_secs_f64());
    assert_eq!(stuck, 0, "DIAG {name}: {stuck} stuck beside {ended} rounds that ended");
}

#[test]
fn alone_ending() {
    watch("alone_ending", 20, 15, |n| one_device(n, false));
}

#[test]
fn alone_ended() {
    watch("alone_ended", 20, 15, |n| one_device(n, true));
}

#[test]
fn beside_an_idle_one_ending() {
    let idle = std::env::var(CHILD).ok().map(|_| open());
    watch("beside_an_idle_one_ending", 3, 100, |n| one_device(n, false));
    std::mem::forget(idle);
}

#[test]
fn beside_an_idle_one_ended() {
    let idle = std::env::var(CHILD).ok().map(|_| open());
    watch("beside_an_idle_one_ended", 3, 100, |n| one_device(n, true));
    std::mem::forget(idle);
}

#[test]
fn five_closing_on_ending_threads() {
    watch("five_closing_on_ending_threads", 8, 12, five_devices);
}

#[test]
fn five_closed_after_their_threads_ended() {
    watch("five_closed_after_their_threads_ended", 8, 12, five_closed_after);
}
