use std::path::{Path, PathBuf};

use deep_codecs::{run, Caps, Planted};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const ID: &str = "#1996.19035686";

fn lock_version() -> String {
    let lock = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../Cargo.lock");
    let text = std::fs::read_to_string(&lock).unwrap_or_default();
    let mut lines = text.lines();
    while let Some(line) = lines.next() {
        if line == "name = \"basisu\"" {
            let next = lines.next().unwrap_or_default();
            return next
                .trim_start_matches("version = \"")
                .trim_end_matches('"')
                .to_string();
        }
    }
    String::new()
}

fn uastc_solid(rgba: [u8; 4]) -> [u8; 16] {
    let mut block = [0u8; 16];
    let mut bit = 0usize;
    let mut put = |value: u32, bits: usize| {
        for i in 0..bits {
            if (value >> i) & 1 == 1 {
                block[bit >> 3] |= 1 << (bit & 7);
            }
            bit += 1;
        }
    };
    put(0x17, 5);
    for c in rgba {
        put(u32::from(c), 8);
    }
    block
}

fn ktx2(size: u32, rgba: [u8; 4]) -> Vec<u8> {
    let levels = 32 - size.leading_zeros();
    let block = uastc_solid(rgba);
    let data: Vec<Vec<u8>> = (0..levels)
        .map(|l| {
            let s = (size >> l).max(1);
            block.repeat((s.div_ceil(4) * s.div_ceil(4)) as usize)
        })
        .collect();
    let mut dfd = vec![0u8; 44];
    dfd[0..4].copy_from_slice(&44u32.to_le_bytes());
    dfd[8..10].copy_from_slice(&2u16.to_le_bytes());
    dfd[10..12].copy_from_slice(&40u16.to_le_bytes());
    dfd[12] = 166;
    dfd[13] = 1;
    dfd[14] = 2;
    dfd[16] = 3;
    dfd[17] = 3;
    dfd[20] = 16;
    dfd[30] = 127;
    dfd[31] = 3;
    dfd[40..44].copy_from_slice(&u32::MAX.to_le_bytes());
    let up = |n: usize| n.div_ceil(16) * 16;
    let dfd_at = 80 + 24 * levels as usize;
    let mut at = up(dfd_at + dfd.len());
    let mut offsets = vec![0usize; levels as usize];
    for l in (0..levels as usize).rev() {
        offsets[l] = at;
        at = up(at + data[l].len());
    }
    let mut out = vec![0u8; at];
    out[0..12].copy_from_slice(&[
        0xAB, b'K', b'T', b'X', b' ', b'2', b'0', 0xBB, b'\r', b'\n', 0x1A, b'\n',
    ]);
    for (i, v) in [0u32, 1, size, size, 0, 0, 1, levels, 0].iter().enumerate() {
        out[12 + 4 * i..16 + 4 * i].copy_from_slice(&v.to_le_bytes());
    }
    out[48..52].copy_from_slice(&(dfd_at as u32).to_le_bytes());
    out[52..56].copy_from_slice(&(dfd.len() as u32).to_le_bytes());
    for l in 0..levels as usize {
        let row = 80 + 24 * l;
        let len = data[l].len() as u64;
        out[row..row + 8].copy_from_slice(&(offsets[l] as u64).to_le_bytes());
        out[row + 8..row + 16].copy_from_slice(&len.to_le_bytes());
        out[row + 16..row + 24].copy_from_slice(&len.to_le_bytes());
        out[offsets[l]..offsets[l] + data[l].len()].copy_from_slice(&data[l]);
    }
    out[dfd_at..dfd_at + dfd.len()].copy_from_slice(&dfd);
    out
}

fn load(path: &Path, out: &Path) -> Value {
    let job = json!({"op": "transcode", "path": path, "role": "base_color", "bc": true, "out": out});
    run(job.as_object().expect("a job object"), &Caps::default(), &Planted::default()).0
}

#[test]
fn a_second_load_of_a_ktx2_map_is_kept_under_the_first_loads_key_naming_the_lock_files_transcoder() {
    let pinned = format!("basisu {}", lock_version());
    let dir = std::env::temp_dir().join(format!("acceptance-1996-ktx2-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("a scratch folder");
    let map = ktx2(16, [200, 120, 40, 255]);
    let sha = format!("{:x}", Sha256::digest(&map));
    let path = dir.join("map.ktx2");
    std::fs::write(&path, &map).expect("the KTX2 map written");
    let first = load(&path, &dir.join("first.bin"));
    let second = load(&path, &dir.join("second.bin"));
    let _ = std::fs::remove_dir_all(&dir);
    println!("{ID}: lock pins {pinned}; first load {first}; second load {second}");
    assert_eq!(
        first["transcoder"],
        json!(pinned),
        "{ID}: the transcode names the transcoder the lock file pins"
    );
    let key = first["key"].as_str().unwrap_or_default();
    assert!(
        key.contains(&pinned) && key.contains(&sha),
        "{ID}: the first load's key {key:?} names the map's sha256 {sha} and {pinned}"
    );
    assert_eq!(
        second["key"], first["key"],
        "{ID}: a second load of the same map is kept under the first load's key"
    );
}
