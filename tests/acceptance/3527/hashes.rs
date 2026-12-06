use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::gltf;
use serde_json::Value;

const CRITERION: &str = "#3527.8bb95c4d";

const MERGE_BASE: [(&str, &str, &str, &str); 8] = [
    (
        "packages/jobs/asset-tools/fixtures/block.glb",
        "fac367271821364a7ac3677698712db0995152fcfe8d773034486f1a70ed1277",
        "d999a9413c95282d2844e23e064675ff4ebf60dfc254d40a34565146fbeef169",
        "064f75704ba8a50056914aec6d298bb3d651ba6db08b5f9195411fc4b18b2ef1",
    ),
    (
        "packages/jobs/asset-tools/fixtures/l-shape.glb",
        "004697b6f5f9b7b255dea5e1a76fe887c236fefe655f83d29fcfabb5d8e06599",
        "476d336b82c3b86ed5c3cd90644e0b96d9265cb0419840534b4f491d24f80fb2",
        "01d212911c4baf377726084e08532c7a1203c6ca35436b813ad284c3d23fe835",
    ),
    (
        "packages/jobs/asset-tools/fixtures/slot.glb",
        "a2336b5fe8d05bf0063ec8548da18b8df76389b6093ac308511014be4e0c61d6",
        "ab50fa309f8c7fafdef3d93ea47e8c9213b8aa93fe80c4c9a439374f404494df",
        "6916a5c4b0c5b6a1d339adc54bd27e5419d448830b3ccb9eb7ee134aefa8e04a",
    ),
    (
        "packages/jobs/asset-tools/fixtures/small.glb",
        "a96515637639f0275ac2fd61a77185573656ab245ed32682f83f7f641441e54f",
        "a4fc6f34f41fb30e3930134aa98530541880833e8bebe374ca3424dd7bc81261",
        "290c80c719f713243fb4856b23fe132d6af61daecdbcc3a2bf84027f2cb604a7",
    ),
    (
        "packages/jobs/asset-tools/fixtures/walker.glb",
        "2487a6b20f2cc93cb9eb5ec5dec05d5c0003b34b5c1615399f6d1406b7329a63",
        "a4fc6f34f41fb30e3930134aa98530541880833e8bebe374ca3424dd7bc81261",
        "290c80c719f713243fb4856b23fe132d6af61daecdbcc3a2bf84027f2cb604a7",
    ),
    (
        "tests/acceptance/1729/fixtures/Box.glb",
        "a6a9e9f95d7e0067b87bf479b2930026b924dfabb15d9b49e56d070febca68cb",
        "7c6be9efb66ce39b753ab3269d829ff729c62d2a82fa3f117056c5169d3d439f",
        "8d9438e7c692241f35dad9b7da6c24aa82112d155013a700a7a0d303de9fa1a4",
    ),
    (
        "tests/acceptance/1729/fixtures/BoxTextured.glb",
        "a6a9e9f95d7e0067b87bf479b2930026b924dfabb15d9b49e56d070febca68cb",
        "fbd2eb2d22dc8aedfa1a1b6758e13af204308a5781616082e5a354db2ec19c5e",
        "7b685bedba596927867b658c1876d63baeaa576ee99910fae9795563b877ed15",
    ),
    (
        "tests/acceptance/1729/fixtures/Duck.glb",
        "ecfceeb592e227936b999264f242fd2ef101fb10036247e077bc919d1b2a0f7e",
        "bae8888411f0dd37286cea3d7160e3b8f4eafdd14039fb86f2d90c28123de032",
        "428607b0a57865a5e5d569654ec7f2e20fcae7e9c18170f531ed79486e4478af",
    ),
];

fn mesh_text(mesh: &Mesh) -> String {
    let mut bytes = Vec::new();
    let mut numbers = |values: Vec<f64>| {
        bytes.extend((values.len() as u64).to_le_bytes());
        bytes.extend(values.iter().flat_map(|v| v.to_bits().to_le_bytes()));
    };
    numbers(mesh.positions.iter().flatten().copied().collect());
    numbers(mesh.normals.iter().flatten().copied().collect());
    numbers(mesh.uv0.iter().flatten().copied().collect());
    numbers(mesh.uv1.iter().flatten().copied().collect());
    numbers(mesh.tangents.iter().flatten().copied().collect());
    numbers(mesh.indices.iter().map(|&i| f64::from(i)).collect());
    numbers(mesh.faces.iter().map(|&i| f64::from(i)).collect());
    for (name, triangles) in &mesh.parts {
        bytes.extend(name.as_bytes());
        bytes.extend(triangles.iter().flat_map(|t| t.to_le_bytes()));
    }
    sha256_hex(&bytes)
}

fn node_count(bytes: &[u8]) -> usize {
    let length = u32::from_le_bytes(bytes[12..16].try_into().unwrap()) as usize;
    let doc: Value = serde_json::from_slice(&bytes[20..20 + length]).unwrap();
    doc["nodes"].as_array().map_or(0, Vec::len)
}

fn readings(bytes: &[u8]) -> [String; 3] {
    let rig = match gltf::rig(bytes, 0) {
        Ok(rig) => format!("{rig:?}"),
        Err(fault) => format!("refused {fault}"),
    };
    let meshes: Vec<String> = (0..node_count(bytes))
        .map(|n| match gltf::mesh(bytes, &Value::from(n)) {
            Ok(mesh) => format!("{n} {}", mesh_text(&mesh)),
            Err(fault) => format!("{n} refused {fault}"),
        })
        .collect();
    let import = match gltf::import(bytes, "fixture", 0, &|_| None) {
        Ok(im) => {
            let mut text = String::new();
            for node in &im.nodes {
                text += &format!("node {} {} {:?}\n", node.index, node.name, node.world);
                for p in &node.primitives {
                    text += &format!("  {} {:?}\n", mesh_text(&p.mesh), p.material);
                }
            }
            for (world, light) in &im.lights {
                text += &format!("light {world:?} {light}\n");
            }
            for m in &im.materials {
                text += &format!("material {} {}\n", m.name, m.params);
            }
            for (sha, image) in &im.images {
                text += &format!("image {sha} {}\n", image.len());
            }
            text + &format!("dropped {:?} {:?}", im.dropped, im.dropped_primitives)
        }
        Err(fault) => format!("refused {fault}"),
    };
    [rig, meshes.join("\n"), import].map(|text| sha256_hex(text.as_bytes()))
}

#[test]
fn every_glb_fixture_gives_the_merge_bases_rig_meshes_and_import() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let mut failures = Vec::new();
    for (path, rig, meshes, import) in MERGE_BASE {
        let bytes = std::fs::read(root.join(path))
            .unwrap_or_else(|e| panic!("{CRITERION}: {path} can't be read: {e}"));
        let [r, m, i] = readings(&bytes);
        for (what, now, then) in [("rig", r, rig), ("meshes", m, meshes), ("import", i, import)] {
            if now != then {
                failures.push(format!("{path}: its {what} hashes to {now}, not the merge base's {then}"));
            }
        }
    }
    assert!(failures.is_empty(), "{CRITERION}:\n  {}", failures.join("\n  "));
}
