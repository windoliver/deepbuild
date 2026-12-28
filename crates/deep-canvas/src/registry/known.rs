use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::{BuildSet, Fixture};

pub(super) const KNOWN_MODULES: &[(&str, BuildSet)] = &[
    ("text", BuildSet::Core),
    ("look", BuildSet::Core),
    ("marks2d", BuildSet::R1),
    ("data", BuildSet::R1),
    ("graph", BuildSet::R1),
    ("record", BuildSet::R1),
    ("sheet", BuildSet::R1),
    ("motion", BuildSet::R1),
    ("vector", BuildSet::R2),
    ("cells", BuildSet::R2),
    ("scene3d", BuildSet::R2),
    ("effects", BuildSet::R2),
    ("input", BuildSet::Full),
    ("raytrace", BuildSet::Full),
    ("building", BuildSet::Full),
    ("voxels", BuildSet::Full),
    ("skin", BuildSet::Full),
    ("physics", BuildSet::Full),
    ("sandbox", BuildSet::Full),
    ("logic", BuildSet::Full),
    ("net", BuildSet::Full),
    ("media", BuildSet::Full),
    ("export", BuildSet::Full),
    ("loop", BuildSet::Full),
    ("popup", BuildSet::Full),
    ("geo", BuildSet::Full),
];

pub(super) fn fixtures_kept<'a>(
    name: &'a str,
    fixtures: &'a [Fixture],
    missing_optional: &'a BTreeMap<&str, BTreeSet<&str>>,
) -> impl Iterator<Item = (String, Fixture)> + 'a {
    let missing = missing_optional.get(name);
    let needs_missing = move |f: &&Fixture| {
        (f.document
            .pointer("/requires/modules")
            .and_then(Value::as_object))
        .is_some_and(|m| {
            m.keys()
                .any(|k| missing.is_some_and(|s| s.contains(k.as_str())))
        })
    };
    fixtures
        .iter()
        .filter(move |f| !needs_missing(f))
        .map(move |f| (name.to_string(), f.clone()))
}
