use super::*;

#[test]
fn each_set_builds_on_a_set_named_before_it() {
    for (at, s) in SETS.iter().enumerate() {
        if let Some(on) = s.on {
            assert!(
                SETS[..at].iter().any(|b| b.name == on),
                "{} builds on {on}",
                s.name
            );
        }
    }
}

#[test]
fn each_set_names_a_module_once_and_says_why() {
    for s in SETS {
        let names = names(s.name).unwrap();
        let mut sorted = names.clone();
        sorted.sort_unstable();
        sorted.dedup();
        assert_eq!(sorted.len(), names.len(), "{} repeats a module", s.name);
        assert!(!s.why.is_empty(), "{} says no why", s.name);
    }
}

#[test]
fn each_name_builds_the_module_of_that_name_in_the_full_build() {
    for s in SETS {
        for name in names(s.name).unwrap() {
            let m = module(name).unwrap_or_else(|| panic!("{} holds {name}, unbuilt", s.name));
            assert_eq!(m.manifest.name, name);
        }
    }
}

#[test]
fn a_set_the_catalog_does_not_name_is_refused() {
    let refused = modules("player.tiny").err().unwrap();
    assert_eq!(refused, "the module catalog names no set player.tiny");
}
