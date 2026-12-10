use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::gltf;
use serde_json::Value;

const CRITERION: &str = "#3527.8bb95c4d";

const MERGE_BASE: [(&str, &str, &str, &str); 8] = [
    (
        "packages/jobs/asset-tools/fixtures/block.glb",
        "918982baaaa67d0ffb4c0500ef4a0556ba31935912ce57ceb72e7d9c1e8ffefe",
        "b5bd01582b1c7bc18ecfd1018c794062764a49c4a8f877c44750819644427158",
        "1f32daabbd5ab9c22044f65cb60006e99a9f66f935b8a3de93adbd896ec3bfb0",
    ),
    (
        "packages/jobs/asset-tools/fixtures/l-shape.glb",
        "04b8264e87966ce905c6ba422bfea96a2c8451bb6262b093ee2e2efcd4e077fb",
        "12ec700f881cba939766e85216cf54e5c0f2a9d046438bd5bcefc52e49a8eafc",
        "811f0ac136f12ebd3b2e2df7886777309e510cf248c7e42ba5c6fe368f1dc30d",
    ),
    (
        "packages/jobs/asset-tools/fixtures/slot.glb",
        "1c45ea89adba3702cc1d657f72e9fb1af4f1a48406e437dbf508851a9900f70c",
        "0661fdd81502cbbab51382fa1575faa80317c8b9427f13bfa2318ba1e409c624",
        "5cd926a852edef6eec7229aa3f180f1085c361e16e635043b56944f33743aba7",
    ),
    (
        "packages/jobs/asset-tools/fixtures/small.glb",
        "acc9292c2dd59cb484801a1cbf6ab7f9a45871d3a8b1336ebc43ea4b69e7e858",
        "b21713b7aa182117c22b5b021048a08caa2932e277b8a0b7a72826aa87fb77d8",
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    ),
    (
        "packages/jobs/asset-tools/fixtures/walker.glb",
        "49cafcc05bd446710d218542463f701374a2982fe448ad151b072766f1b9cbcd",
        "b21713b7aa182117c22b5b021048a08caa2932e277b8a0b7a72826aa87fb77d8",
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    ),
    (
        "tests/acceptance/1729/fixtures/Box.glb",
        "0d40cb5197ff19ae916378f41eb30d624de49ad20e20fcc392710bb58837a42f",
        "be93789d7a0a9ad53438d7b5cbda84419c16241c7d8d70e48ed8e0c2e649168f",
        "5bbd84d4cb92aa711ccdbd8ac5535492c25c9dd2ba3afe457466e584e8047aa8",
    ),
    (
        "tests/acceptance/1729/fixtures/BoxTextured.glb",
        "0d40cb5197ff19ae916378f41eb30d624de49ad20e20fcc392710bb58837a42f",
        "7f638ee82a7144206e0bb00aa071b92b8fe9c44a7a64f28b33144b03dfb8a3aa",
        "333c595c77b91637f8a28c605044e8ffaaba4967e0c88f06e4eabddb22ef4f11",
    ),
    (
        "tests/acceptance/1729/fixtures/Duck.glb",
        "bd9860894885e217894da87132a42b4ba5a21ee762b271cb2b1a7181dc95f627",
        "050e168dc0dc958ddbb6567e93a0374b13fbbced4ed3a5cb3bcab59d52d7f14d",
        "b4018954192d2b4e8b6cf6250bd286036896ceabe5959e3b884c6a534ab90f13",
    ),
];

#[derive(Default)]
struct Hasher(Vec<u8>);

impl Hasher {
    fn text(&mut self, s: &str) {
        self.0.extend((s.len() as u64).to_le_bytes());
        self.0.extend(s.as_bytes());
    }
    fn numbers(&mut self, values: impl IntoIterator<Item = f64>) {
        let values: Vec<f64> = values.into_iter().collect();
        self.0.extend((values.len() as u64).to_le_bytes());
        self.0.extend(values.iter().flat_map(|v| v.to_bits().to_le_bytes()));
    }
    fn matrix(&mut self, m: &[[f64; 4]; 3]) {
        self.numbers(m.iter().flatten().copied());
    }
    fn mesh(&mut self, mesh: &Mesh) {
        self.numbers(mesh.positions.iter().flatten().copied());
        self.numbers(mesh.normals.iter().flatten().copied());
        self.numbers(mesh.uv0.iter().flatten().copied());
        self.numbers(mesh.uv1.iter().flatten().copied());
        self.numbers(mesh.tangents.iter().flatten().copied());
        self.numbers(mesh.indices.iter().map(|&i| f64::from(i)));
        self.numbers(mesh.faces.iter().map(|&i| f64::from(i)));
        for (name, triangles) in &mesh.parts {
            self.text(name);
            self.numbers(triangles.iter().map(|&t| f64::from(t)));
        }
    }
    fn fault(&mut self, fault: &str) {
        self.text("refused");
        self.text(fault);
    }
    fn hex(self) -> String {
        sha256_hex(&self.0)
    }
}

fn node_count(bytes: &[u8]) -> usize {
    let len = u32::from_le_bytes(bytes[12..16].try_into().unwrap()) as usize;
    let doc: Value = serde_json::from_slice(&bytes[20..20 + len]).unwrap();
    doc["nodes"].as_array().map_or(0, Vec::len)
}

fn rig_hash(bytes: &[u8]) -> String {
    let mut h = Hasher::default();
    match gltf::rig(bytes, 0) {
        Ok(rig) => {
            for (name, (parent, local)) in &rig {
                h.text(name);
                h.text(parent.as_deref().unwrap_or("<root>"));
                h.matrix(local);
            }
        }
        Err(fault) => h.fault(&fault),
    }
    h.hex()
}

fn meshes_hash(bytes: &[u8]) -> String {
    let mut h = Hasher::default();
    for node in 0..node_count(bytes) {
        match gltf::mesh(bytes, &Value::from(node)) {
            Ok(mesh) => h.mesh(&mesh),
            Err(fault) => h.fault(&fault),
        }
    }
    h.hex()
}

fn import_hash(bytes: &[u8]) -> String {
    let mut h = Hasher::default();
    match gltf::import(bytes, "fixture", 0, &|_| None) {
        Ok(im) => {
            for node in &im.nodes {
                h.numbers([node.index as f64]);
                h.text(&node.name);
                h.matrix(&node.world);
                for p in &node.primitives {
                    h.mesh(&p.mesh);
                    h.numbers(p.material.map(|m| m as f64));
                }
            }
            for (world, light) in &im.lights {
                h.matrix(world);
                h.text(&light.to_string());
            }
            for m in &im.materials {
                h.text(&m.name.to_string());
                h.text(&m.params.to_string());
            }
            for (sha, image) in &im.images {
                h.text(sha);
                h.numbers([image.len() as f64]);
            }
            for (material, what) in &im.dropped {
                h.numbers([*material as f64]);
                h.text(what);
            }
            for (primitive, input) in &im.dropped_primitives {
                h.text(primitive);
                h.text(input);
            }
        }
        Err(fault) => h.fault(&fault),
    }
    h.hex()
}

#[test]
fn every_glb_fixture_gives_the_merge_bases_rig_meshes_and_import_by_hash() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let mut failures = Vec::new();
    for (fixture, rig, meshes, import) in MERGE_BASE {
        let bytes = std::fs::read(root.join(fixture))
            .unwrap_or_else(|e| panic!("{CRITERION}: {fixture} can't be read: {e}"));
        for (what, got, want) in [
            ("gltf::rig", rig_hash(&bytes), rig),
            ("gltf::mesh of each node", meshes_hash(&bytes), meshes),
            ("gltf::import", import_hash(&bytes), import),
        ] {
            if got != want {
                failures.push(format!("{fixture}: {what} hashes to {got}, not the merge base's {want}"));
            }
        }
    }
    assert!(failures.is_empty(), "{CRITERION}:\n  {}", failures.join("\n  "));
}
