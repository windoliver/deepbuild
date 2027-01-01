#![cfg(target_os = "linux")]

use deep_gpu::device::{Backend, Device, Gpu};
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

fn watch(name: &str, rounds: usize, round: impl Fn(usize) + Send + 'static) {
    let from = Instant::now();
    let (tx, done) = mpsc::channel();
    thread::spawn(move || (0..rounds).for_each(|n| {
        round(n);
        tx.send(()).unwrap();
    }));
    for n in 0..rounds {
        match done.recv_timeout(STUCK) {
            Ok(()) => {}
            Err(mpsc::RecvTimeoutError::Timeout) => {
                eprintln!("DIAG {name}: STUCK in round {} of {rounds}, {:.1} s in", n + 1, from.elapsed().as_secs_f64());
                std::process::abort();
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => panic!("DIAG {name}: round {} panicked", n + 1),
        }
    }
    eprintln!("DIAG {name}: {rounds} rounds ended in {:.1} s, none stuck", from.elapsed().as_secs_f64());
}

#[test]
fn one_device_closes_while_threads_that_used_it_end() {
    watch("ending", 300, |n| one_device(n, false));
}

#[test]
fn one_device_closes_after_threads_that_used_it_ended() {
    watch("ended", 300, |n| one_device(n, true));
}

#[test]
fn five_devices_close_on_five_threads_that_end() {
    watch("five", 100, five_devices);
}
