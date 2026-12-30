use std::collections::BTreeSet;

use deep_canvas_scene3d::gltf;
use deep_canvas_scene3d::scene::Assets;
use deep_canvas_scene3d::skinning;
use serde_json::Value;

pub const SKIN: &str = "skin";
const FEATURES: [&str; 11] = [
    "skin.clip",
    "skin.mask",
    "skin.root",
    "skin.plants",
    "skin.bone_channel",
    "skin.look_at",
    "skin.reach2",
    "skin.limit",
    "skin.pose",
    "skin.weights",
    "skin.vertices",
];

pub fn features() -> Vec<&'static str> {
    let mut out = FEATURES.to_vec();
    if cfg!(feature = "test-skin-ladder-kind") {
        out.push("skin.unused");
    }
    out
}

struct Skins<'a> {
    document: &'a Value,
    read: Assets<'a>,
}

fn names(list: &Value) -> impl Iterator<Item = &str> {
    list.as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
}

fn acts(row: &Value) -> bool {
    row["influence"].as_f64() != Some(0.0)
}

fn plants_feet(plants: &Value) -> bool {
    plants.is_object() && (plants["bones"].is_null() || names(&plants["bones"]).next().is_some())
}

impl Skins<'_> {
    fn table(&self, section: &str) -> impl Iterator<Item = &Value> {
        let rows = self.document[section].as_object().into_iter().flatten();
        rows.map(|(_, row)| row)
    }

    fn item(&self, id: &str) -> &Value {
        &self.document["items"][id]
    }

    fn skinned(&self, id: &str) -> bool {
        let item = self.item(id);
        let sha = item["params"]["sha256"].as_str().unwrap_or_default();
        let placed = |node: usize| {
            let scene = item["params"]["node"]["scene"].as_u64().unwrap_or(0);
            let file = (self.read)(sha)
                .and_then(|bytes| gltf::import(&bytes, sha, scene as usize, self.read).ok());
            file.is_some_and(|file| file.nodes.iter().any(|n| n.index == node))
        };
        let model = skinning::skeleton(self.read, sha).ok();
        let rigged = model.is_some_and(|model| {
            let mut nodes = model.skinned.iter().filter(|s| {
                let skin = &model.skins[s.skin];
                !skin.rigid && !skin.joints.is_empty()
            });
            nodes.any(|s| match &item["params"]["node"] {
                Value::Number(node) => node.as_u64() == Some(s.node as u64),
                Value::String(name) => model.bones[s.node].name.as_ref() == Some(name),
                _ => placed(s.node),
            })
        });
        item["kind"] == "mesh.asset@1" && rigged && skinning::deforms(self.read, item)
    }

    fn on_a_bone(&self, address: &str) -> bool {
        address
            .split_once('#')
            .is_some_and(|(id, bone)| !bone.is_empty() && self.skinned(id))
    }

    fn shown(&self, id: &str) -> bool {
        let mut passed = BTreeSet::new();
        let mut at = Some(id);
        while let Some(id) = at.filter(|id| passed.insert(*id)) {
            if self.item(id)["visible"] == false {
                return false;
            }
            at = self.item(id)["parent"]
                .as_str()
                .and_then(|p| p.split('#').next());
        }
        true
    }

    fn targets(&self, id: &str) -> BTreeSet<String> {
        let sha = self.item(id)["params"]["sha256"].as_str();
        let model = sha.and_then(|sha| skinning::skeleton(self.read, sha).ok());
        let nodes = model.iter().flat_map(|m| &m.skinned);
        nodes.flat_map(|n| n.names.iter().cloned()).collect()
    }

    fn moves_a_joint(&self, clip: &str) -> bool {
        let from = &self.document["clips"][clip]["from_asset"];
        let asset = from["asset"].as_str().unwrap_or_default();
        let sha = self.document["assets"][asset]["sha256"].as_str();
        let model = sha.and_then(|sha| skinning::skeleton(self.read, sha).ok());
        let played = from["animation"].as_str();
        model.zip(played).is_some_and(|(model, name)| {
            let clip = model.clip_named(name).map(|k| &model.clips[k]);
            let mut channels = clip.into_iter().flat_map(|c| &c.channels);
            channels.any(|c| {
                model
                    .skins
                    .iter()
                    .any(|s| !s.rigid && s.joints.contains(&c.node))
            })
        })
    }

    fn plays(&self, placement: &Value) -> bool {
        let item = placement["slots"]["item"].as_str().unwrap_or_default();
        self.skinned(item)
            && acts(placement)
            && self.item(item)["params"]["skin"]["pose"] != "bind"
            && self.moves_a_joint(placement["clip"].as_str().unwrap_or_default())
    }

    fn limited_to_bones(&self, placement: &Value) -> bool {
        let item = placement["slots"]["item"].as_str().unwrap_or_default();
        let faces = self.targets(item);
        let mut limits = names(&placement["only"]).chain(names(&placement["except"]));
        limits.any(|name| {
            let part = name.rsplit('#').next().unwrap_or(name);
            part != "mouth" && !faces.contains(part)
        })
    }

    fn posed_from_logic(&self, id: &str) -> bool {
        let fields = [
            ("pose", "quat"),
            ("pose_positions", "vec3"),
            ("pose_scales", "vec3"),
        ];
        fields.iter().any(|(field, ty)| {
            let pose = &self.item(id)["params"][*field];
            let array = pose["array"].as_str().and_then(|a| a.split_once('.'));
            let bones = pose["bones"] == "all" || names(&pose["bones"]).next().is_some();
            bones
                && array.is_some_and(|(logic, name)| {
                    let logic = self.item(logic);
                    logic["kind"] == "logic@1" && logic["params"]["writes"][name]["type"] == *ty
                })
        })
    }

    fn weighs_a_target(&self, id: &str) -> bool {
        let targets = self.targets(id);
        let given = self.item(id)["params"]["weights"].as_object();
        let set = given.into_iter().flatten().any(|(name, weight)| {
            targets.contains(name) && !weight.is_null() && weight.as_f64() != Some(0.0)
        });
        let prefix = format!("items/{id}/params/weights/");
        let mut writers = self.table("channels").chain(self.table("drivers"));
        set || writers.any(|w| {
            let target = w["target"].as_str().and_then(|t| t.strip_prefix(&prefix));
            target.is_some_and(|t| targets.contains(t))
        })
    }

    fn turns_a_bone(&self, writer: &Value) -> bool {
        let target = writer["target"].as_str().unwrap_or_default();
        let at = target
            .strip_prefix("items/")
            .and_then(|t| t.split_once("/at/"));
        at.is_some_and(|(address, field)| {
            let field = field.split('/').next().unwrap_or(field);
            ["rot", "pos", "scale"].contains(&field) && self.on_a_bone(address)
        })
    }

    fn holds(&self, kind: &str) -> bool {
        self.table("constraints").any(|c| {
            c["kind"] == kind && acts(c) && c["owner"].as_str().is_some_and(|o| self.on_a_bone(o))
        })
    }

    fn follows_a_curve(&self, placement: &Value) -> bool {
        let curve = placement["root"]["along"]["curve"].as_str();
        curve.is_some_and(|id| self.item(id)["kind"] == "curve@1")
    }

    fn points_at_a_skin(&self, id: &str) -> bool {
        let of = self.item(id)["params"]["vertices"]["of"].as_str();
        let of = of.and_then(|of| of.split('#').next());
        self.item(id)["kind"] == "mark.point@1"
            && self.shown(id)
            && of.is_some_and(|of| self.skinned(of))
    }
}

pub fn uses(document: &Value, read: Assets<'_>) -> BTreeSet<String> {
    let skins = Skins { document, read };
    let played: Vec<&Value> = skins
        .table("placements")
        .filter(|p| skins.plays(p))
        .collect();
    let mut writers = skins.table("channels").chain(skins.table("drivers"));
    let ids = document["items"].as_object().into_iter().flatten();
    let ids: Vec<&String> = ids.map(|(id, _)| id).collect();
    let used = [
        ("clip", !played.is_empty()),
        ("mask", played.iter().any(|p| skins.limited_to_bones(p))),
        ("root", played.iter().any(|p| skins.follows_a_curve(p))),
        ("plants", played.iter().any(|p| plants_feet(&p["plants"]))),
        ("bone_channel", writers.any(|w| skins.turns_a_bone(w))),
        ("look_at", skins.holds("look_at")),
        ("reach2", skins.holds("reach2")),
        ("limit", skins.holds("limit")),
        (
            "pose",
            ids.iter()
                .any(|id| skins.skinned(id) && skins.posed_from_logic(id)),
        ),
        ("weights", ids.iter().any(|id| skins.weighs_a_target(id))),
        ("vertices", ids.iter().any(|id| skins.points_at_a_skin(id))),
    ];
    let used = used.iter().filter(|(_, uses)| *uses);
    used.map(|(feature, _)| format!("{SKIN}.{feature}"))
        .collect()
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use deep_canvas::schedule::sha256_hex;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::memo::Files;
    use deep_canvas_scene3d::scene::{evaluate_with, Labels};
    use deep_canvas_scene3d::skinning::tracks;
    use serde_json::json;

    use super::super::ladder_files;
    use super::*;

    const MODELS: [&str; 5] = [
        "skin_01_lamp.glb",
        "skin_02_arm.glb",
        "skin_03_tortoise.glb",
        "skin_04_eel.glb",
        "scene3d_06_mill.glb",
    ];

    fn used(document: &Value) -> BTreeSet<String> {
        used_with(document, None)
    }

    fn used_with(document: &Value, model: Option<Vec<u8>>) -> BTreeSet<String> {
        let stored = MODELS.iter().filter_map(|m| ladder_files::bytes(m));
        let models: Vec<Vec<u8>> = stored.chain(model).collect();
        let read = |sha: &str| models.iter().find(|m| sha256_hex(m) == sha).cloned();
        uses(document, &read)
    }

    fn example(name: &str) -> Value {
        let text = ladder_files::bytes(&format!("{name}.json")).unwrap();
        serde_json::from_slice(&text).unwrap()
    }

    fn unskinned() -> Value {
        json!(sha256_hex(
            &ladder_files::bytes("scene3d_06_mill.glb").unwrap()
        ))
    }

    fn remodelled(
        name: &str,
        at: &str,
        value: Value,
        edit: impl Fn(&mut Value),
    ) -> BTreeSet<String> {
        let file = ladder_files::bytes(&format!("{name}.glb")).unwrap();
        let end = 20 + u32::from_le_bytes(file[12..16].try_into().unwrap()) as usize;
        let mut gltf: Value = serde_json::from_slice(&file[20..end]).unwrap();
        edit(&mut gltf);
        let mut text = gltf.to_string().into_bytes();
        text.resize(text.len().next_multiple_of(4), b' ');
        let size = |n: usize| (n as u32).to_le_bytes();
        let model = [
            &file[..8],
            &size(20 + text.len() + file.len() - end),
            &size(text.len()),
            &file[16..20],
            &text,
            &file[end..],
        ]
        .concat();
        let document = example(name).to_string();
        let document = document.replace(&sha256_hex(&file), &sha256_hex(&model));
        let mut document: Value = serde_json::from_str(&document).unwrap();
        *document.pointer_mut(at).unwrap() = value;
        used_with(&document, Some(model))
    }

    fn changed(name: &str, at: &str, value: Value) -> BTreeSet<String> {
        let mut document = example(name);
        let (parent, key) = at.rsplit_once('/').unwrap();
        document.pointer_mut(parent).unwrap()[key] = value;
        used(&document)
    }

    #[test]
    fn each_skin_example_uses_its_own_features() {
        let features = |names: &[&str]| names.iter().map(|n| format!("skin.{n}")).collect();
        let expected: [(&str, BTreeSet<String>); 4] = [
            ("skin_01_lamp", features(&["bone_channel", "look_at"])),
            ("skin_02_arm", features(&["look_at", "reach2", "limit"])),
            (
                "skin_03_tortoise",
                features(&["clip", "mask", "root", "plants"]),
            ),
            ("skin_04_eel", features(&["pose", "weights", "vertices"])),
        ];
        for (name, features) in expected {
            assert_eq!(used(&example(name)), features, "{name}");
        }
    }

    #[test]
    fn a_feature_a_document_names_but_does_not_use_is_not_counted() {
        let lost = [
            (
                "skin_01_lamp",
                "/items/lamp/params/sha256",
                unskinned(),
                "bone_channel",
            ),
            (
                "skin_01_lamp",
                "/constraints/watch/influence",
                json!(0),
                "look_at",
            ),
            (
                "skin_02_arm",
                "/items/arm/params/sha256",
                unskinned(),
                "reach2",
            ),
            (
                "skin_03_tortoise",
                "/items/tortoise/params/skin",
                json!({"pose": "bind"}),
                "clip",
            ),
            (
                "skin_03_tortoise",
                "/clips/bite/from_asset/animation",
                json!("yawn"),
                "mask",
            ),
            (
                "skin_03_tortoise",
                "/placements/biting/only",
                json!([]),
                "mask",
            ),
            (
                "skin_03_tortoise",
                "/placements/biting/only",
                json!(["mouth"]),
                "mask",
            ),
            (
                "skin_03_tortoise",
                "/placements/walking/root/along/curve",
                json!("field"),
                "root",
            ),
            (
                "skin_03_tortoise",
                "/placements/walking/plants/bones",
                json!([]),
                "plants",
            ),
            (
                "skin_03_tortoise",
                "/placements/walking/influence",
                json!(0),
                "plants",
            ),
            (
                "skin_04_eel",
                "/items/eel/params/pose/array",
                json!("lab.doll.pose"),
                "pose",
            ),
            (
                "skin_04_eel",
                "/items/game/params/writes/turns/type",
                json!("vec3"),
                "pose",
            ),
            (
                "skin_04_eel",
                "/items/eel/params/pose/bones",
                json!([]),
                "pose",
            ),
            (
                "skin_04_eel",
                "/drivers/open/target",
                json!("items/eel/params/weights/grin"),
                "weights",
            ),
            (
                "skin_04_eel",
                "/items/glow/visible",
                json!(false),
                "vertices",
            ),
            (
                "skin_04_eel",
                "/items/eel/params/sha256",
                unskinned(),
                "vertices",
            ),
        ];
        for (name, at, value, feature) in lost {
            let feature = format!("skin.{feature}");
            assert!(used(&example(name)).contains(&feature), "{name}: {feature}");
            let used = changed(name, at, value.clone());
            assert!(!used.contains(&feature), "{name}: {at} = {value}: {used:?}");
        }
    }

    #[test]
    fn a_model_that_morphs_with_no_skin_is_not_skinned() {
        let used = remodelled("skin_04_eel", "/items/eel/name", json!("Eel"), |gltf| {
            gltf["nodes"][8]
                .as_object_mut()
                .unwrap()
                .remove("skin")
                .unwrap();
        });
        assert_eq!(used, BTreeSet::from(["skin.weights".to_string()]));
    }

    #[test]
    fn a_model_whose_drawn_scene_only_morphs_is_not_skinned() {
        let used = remodelled("skin_04_eel", "/items/eel/name", json!("Eel"), |gltf| {
            let morphing = gltf["meshes"][0].clone();
            gltf["meshes"].as_array_mut().unwrap().push(morphing);
            let node = json!({"name": "cube", "mesh": 1});
            gltf["nodes"].as_array_mut().unwrap().push(node);
            gltf["scenes"] = json!([{"nodes": [9]}, {"nodes": [0, 8]}]);
        });
        assert_eq!(used, BTreeSet::from(["skin.weights".to_string()]));
    }

    #[test]
    fn a_limit_to_a_face_target_is_no_mask_of_bones() {
        let only = json!(["tortoise#blink"]);
        let used = remodelled(
            "skin_03_tortoise",
            "/placements/biting/only",
            only,
            |gltf| {
                gltf["meshes"][0]["primitives"][0]["targets"] = json!([{"POSITION": 0}]);
                gltf["meshes"][0]["extras"] = json!({"targetNames": ["blink"]});
            },
        );
        assert!(
            used.contains("skin.clip") && !used.contains("skin.mask"),
            "{used:?}"
        );
    }

    #[test]
    fn an_animation_that_moves_no_joint_plays_no_skin_clip() {
        let only = json!(["tortoise#neck"]);
        let used = remodelled(
            "skin_03_tortoise",
            "/placements/biting/only",
            only,
            |gltf| {
                let bite = gltf["animations"].as_array_mut().unwrap();
                let bite = bite.iter_mut().find(|a| a["name"] == "bite").unwrap();
                bite["channels"].as_array_mut().unwrap().truncate(1);
                bite["channels"][0]["target"]["node"] = json!(13);
            },
        );
        assert!(
            used.contains("skin.clip") && !used.contains("skin.mask"),
            "{used:?}"
        );
    }

    #[test]
    fn points_under_a_hidden_parent_are_not_counted() {
        let mut document = example("skin_04_eel");
        document["items"]["shoal"] = json!({"kind": "group@1", "visible": true});
        document["items"]["glow"]["parent"] = json!("shoal");
        assert!(used(&document).contains("skin.vertices"));
        document["items"]["shoal"]["visible"] = json!(false);
        assert!(!used(&document).contains("skin.vertices"));
    }

    #[test]
    fn a_weight_the_document_sets_itself_is_a_use() {
        let mut document = example("skin_04_eel");
        document["drivers"].as_object_mut().unwrap().remove("open");
        assert!(!used(&document).contains("skin.weights"));
        document["items"]["eel"]["params"]["weights"]["gape"] = json!(0.6);
        assert!(used(&document).contains("skin.weights"));
    }

    #[test]
    fn the_tortoise_plants_each_foot_once_a_stride() {
        let mut document = example("skin_03_tortoise");
        document["drivers"] = json!({});
        document["spawns"] = json!({});
        let model = ladder_files::bytes("skin_03_tortoise.glb").unwrap();
        let read = |sha: &str| (sha256_hex(&model) == sha).then(|| model.clone());
        let look = Look3::read(&json!({"roles": {"ink": "#202020"}})).unwrap();
        let files = Arc::<Files>::default();
        let mut evaluate = |t: i64| {
            let labels = &mut Labels::reading(files.clone());
            evaluate_with(&document, t, &look, labels, &read)
        };
        let lists = tracks::plant_lists(&document, &read, &mut evaluate)
            .ok()
            .unwrap();
        let planted = lists["tortoise.plants"].as_array().unwrap();
        for foot in ["foot_fl", "foot_fr", "foot_bl", "foot_br"] {
            let steps = planted.iter().filter(|p| p["bone"] == foot).count();
            assert!((10..=11).contains(&steps), "{foot}: {steps} of {planted:?}");
        }
    }
}
