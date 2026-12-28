use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

use deep_images::{level_size, reduce, Images, Key, Plant, Store, BUDGET, ENTRIES};

fn blocked(why: String) -> ! {
    println!("{{\"blocked\": {:?}}}", why);
    std::process::exit(3)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn picture_files(list: &Path, store: &Path, from: usize, count: usize) -> Vec<Vec<u8>> {
    let names = std::fs::read_to_string(list)
        .unwrap_or_else(|e| blocked(format!("{} can't be read: {e}", list.display())));
    names
        .lines()
        .filter(|name| !name.is_empty())
        .skip(from)
        .take(count)
        .map(|name| {
            std::fs::read(store.join(name))
                .unwrap_or_else(|e| blocked(format!("picture {name} can't be read: {e}")))
        })
        .collect()
}

fn held(bytes: &[u8]) -> (Arc<Store>, [u8; 32]) {
    let store = Arc::new(Store::memory());
    let hash = store.hold(bytes.to_vec());
    (store, hash)
}

fn deepest(size: [u32; 2]) -> u8 {
    let mut k = 0;
    while level_size(size, k) != [1, 1] && k < 31 {
        k += 1;
    }
    k
}

fn whole(hash: [u8; 32], size: [u32; 2], level: u8) -> Key {
    Key {
        hash,
        crop: [0, 0, size[0], size[1]],
        flip: 0,
        level,
        frame: 0,
    }
}

fn pyramid(bytes: &[u8]) -> u64 {
    let (store, hash) = held(bytes);
    let (store, hash) = (&store, &hash);
    let images = Images::new(BUDGET, ENTRIES);
    let size = images
        .size(store, hash)
        .unwrap_or_else(|r| blocked(format!("size refused: {r:?}")));
    let picture = images
        .wait(store, whole(*hash, size, 0))
        .unwrap_or_else(|r| blocked(format!("level 0 refused: {r:?}")));
    for k in 1..=deepest(size) {
        let level = reduce(&picture.rgba, size, k);
        std::hint::black_box(&level.sha256);
    }
    u64::from(deepest(size)) + 1
}

fn bench(pictures: Vec<Vec<u8>>) -> String {
    let start = Instant::now();
    let levels: u64 = pictures.iter().map(|bytes| pyramid(bytes)).sum();
    let ms = start.elapsed().as_secs_f64() * 1000.0;
    format!(
        "{{\"ms\": {ms}, \"pictures\": {}, \"levels\": {levels}}}",
        pictures.len()
    )
}

fn every_level(
    pictures: Vec<Vec<u8>>,
    out: &Path,
    from: usize,
    plant: Plant,
) -> String {
    std::fs::create_dir_all(out)
        .unwrap_or_else(|e| blocked(format!("{} can't be made: {e}", out.display())));
    let mut rows = Vec::new();
    for (i, bytes) in pictures.iter().enumerate() {
        let n = from + i;
        let (store, hash) = held(bytes);
        let (store, hash) = (&store, &hash);
        let images = Images::new(BUDGET, ENTRIES);
        images.configure(BUDGET, ENTRIES, plant);
        let size = images
            .size(store, hash)
            .unwrap_or_else(|r| blocked(format!("picture {n}: size refused: {r:?}")));
        for k in 0..=deepest(size) {
            let level = images
                .wait(store, whole(*hash, size, k))
                .unwrap_or_else(|r| blocked(format!("picture {n} level {k} refused: {r:?}")));
            let file = out.join(format!("{n}-{k}.rgba"));
            std::fs::write(&file, &level.rgba)
                .unwrap_or_else(|e| blocked(format!("{} can't be written: {e}", file.display())));
            rows.push(format!(
                "{{\"picture\": {n}, \"level\": {k}, \"size\": [{}, {}], \"sha256\": \"{}\", \"file\": {:?}}}",
                level.size[0],
                level.size[1],
                hex(&level.sha256),
                file.display().to_string()
            ));
        }
    }
    format!("{{\"levels\": [{}]}}", rows.join(", "))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |i: usize| -> &str {
        args.get(i).map(String::as_str).unwrap_or_else(|| {
            blocked(format!(
                "usage: bench <list> <store> | levels <list> <store> <out> <from> <count> [plant], got {args:?}"
            ))
        })
    };
    let number = |i: usize| -> usize {
        arg(i)
            .parse()
            .unwrap_or_else(|_| blocked(format!("`{}` is no count", arg(i))))
    };
    let report = match arg(0) {
        "bench" => bench(picture_files(
            Path::new(arg(1)),
            Path::new(arg(2)),
            0,
            usize::MAX,
        )),
        "levels" => {
            let (from, count) = (number(4), number(5));
            let pictures = picture_files(Path::new(arg(1)), Path::new(arg(2)), from, count);
            let plant = match args.get(6) {
                None => Plant::None,
                Some(name) => Plant::named(name).unwrap_or_else(|| {
                    blocked(format!(
                        "deep_images::Plant::named knows no plant `{name}`"
                    ))
                }),
            };
            every_level(pictures, Path::new(arg(3)), from, plant)
        }
        other => blocked(format!("no mode `{other}`")),
    };
    println!("{report}");
}
