use super::*;

#[test]
fn imports_are_read_with_their_lines_and_names() {
    let source = "// import { x } from \"gpui-kit\";\nimport { View, div as d } from \"@deepbuild/panel\";\n/* \"gpui-base\" */ import * as P from 'gpui-base';\nconst s = \"from 'gpui-shell'\";\nimport \"./side.js\";\nexport { a } from \"./a.js\";\nconst m = await import(\"gpui-fps\");\n";
    let found = imports(source);
    let seen: Vec<(&str, usize, Option<Vec<String>>)> = found
        .iter()
        .map(|i| {
            (
                i.specifier.as_deref().expect("plain"),
                i.line,
                i.names.clone(),
            )
        })
        .collect();
    assert_eq!(
        seen,
        vec![
            (
                "@deepbuild/panel",
                2,
                Some(vec!["View".to_owned(), "div".to_owned()])
            ),
            ("gpui-base", 3, None),
            ("./side.js", 5, Some(vec![])),
            ("./a.js", 6, Some(vec!["a".to_owned()])),
            ("gpui-fps", 7, None),
        ]
    );
}

fn read(source: &str) -> Vec<(String, usize)> {
    imports(source)
        .into_iter()
        .map(|i| (i.specifier.unwrap_or_else(|_| "?".to_owned()), i.line))
        .collect()
}

#[test]
fn a_module_named_any_way_but_one_plain_string_is_not_read() {
    let spelled = [
        "await import(`gpui-kit`);",
        "await import(`gpui-${\"kit\"}`);",
        "const m = \"gpui-\" + \"kit\"; await import(m);",
        "await import(\"gpui-\" + \"kit\");",
        "await import((\"gpui-kit\"));",
        "await import(/* a */ name);",
        "const m = \"gpui-kit\"; require(m);",
        "require(`gpui-kit`);",
        "require`gpui-kit`;",
        "import { Chart } from `gpui-kit`;",
        "export * from `gpui-kit`;",
    ];
    for line in spelled {
        let source = format!("import {{ View }} from \"@deepbuild/panel\";\n\n{line}\n");
        let found = read(&source);
        assert!(found.contains(&("?".to_owned(), 3)), "{line}: {found:?}");
    }
}

#[test]
fn regex_literals_and_templates_hide_no_import() {
    let cases = [
        (
            "const q = /\"/; import { Chart } from \"gpui-kit\";",
            "gpui-kit",
        ),
        (
            "const q = /['`]/g; import { Chart } from \"gpui-kit\";",
            "gpui-kit",
        ),
        ("if (ok) /'/.test(s); import \"gpui-base\";", "gpui-base"),
        (
            "const t = `${ `${\"x\"}` }`; import(\"gpui-fps\");",
            "gpui-fps",
        ),
        (
            "const t = `a ${ { b: 1 }.b } c`; import(\"gpui-fps\");",
            "gpui-fps",
        ),
        ("const r = a / b / \"x\".length; import(\"gpui\");", "gpui"),
        ("const t = `${ import(\"gpui-shell\") }`;", "gpui-shell"),
    ];
    for (source, specifier) in cases {
        assert!(
            read(source).contains(&(specifier.to_owned(), 1)),
            "{source}: {:?}",
            read(source)
        );
    }
    let quiet = "const a = `import(\"gpui-kit\")`; const b = /import(\"gpui-kit\")/; obj.import(m); obj.require(m); function require(m) {} this.import(\"en\"); loader.require('lodash');\n";
    assert_eq!(read(quiet), vec![]);
    assert_eq!(
        read("// a\r// b\rconst m = await import(n);"),
        vec![("?".to_owned(), 3)]
    );
}

#[test]
fn a_slash_after_a_brace_that_reads_two_ways_is_not_read() {
    let found = read("const o = {}\n/\"/; import { Chart } from \"gpui-kit\";\n");
    assert_eq!(found.first(), Some(&("?".to_owned(), 2)), "{found:?}");
    assert_eq!(
        read("const x = {}.a / 2;\nimport(\"./a.js\");\n"),
        vec![("./a.js".to_owned(), 2)]
    );
}

#[test]
fn what_the_review_found_is_not_read_or_is_read_as_the_toolkit() {
    let cases = [
        "import { Chart } from \"gpui\\x2dkit\";",
        "const m = await import(\"gpui\\u002Dkit\");",
        "// hi\rimport { Chart } from \"gpui-kit\";",
        "// hi\u{2028}import { Chart } from \"gpui-kit\";",
        "const s = \"a\\\r\nb\"; import { Chart } from \"gpui-kit\";",
        "const r = void\u{a0}/'/; import { Chart } from \"gpui-kit\";",
        "if\u{a0}(1) /'/.test(\"\"); import { Chart } from \"gpui-kit\";",
        "const m = await import\u{a0}(n);",
        "const m = await import\u{0b}(n);",
        "const m = await import\u{feff}(n);",
        "for await (const x of []) /'/.test(\"\"); import { Chart } from \"gpui-kit\";",
        "++/'/.lastIndex; import { Chart } from \"gpui-kit\";",
        "o.if(0) / import(n).then((m) => m) / 1;",
        "({ ...import(n).then((m) => m) });",
        "let x = 1.\nimport(n);",
        "a\n++/'/.lastIndex; import { Chart } from \"gpui-kit\";",
        "1..if(0) / import(n) / 1;",
        "const m = await \\u0069mport(n);",
        "try { class A extends import(n) {} } catch (e) {}",
        "class B extends require(n) {}",
        "import { View } from \"@deepbuild/panel\"\n/'/; import { Chart } from \"gpui-kit\"; //'",
        "let a\n/'/; import { Chart } from \"gpui-kit\"; //'",
        "debugger\n/'/; import { Chart } from \"gpui-kit\"; //'",
        "for (;;) { break\n/'/; import(n); //'\n}",
        "const r = 1. in /'/; import { Chart } from \"gpui-kit\"; //'",
        "const r = 1. instanceof /'/; import { Chart } from \"gpui-kit\"; //'",
        "let x = 1.\ntypeof /'/; import { Chart } from \"gpui-kit\"; //'",
        "let a = 1\nlet x = a\n/ [/*] / \"*/ + import('gpui-kit') + /\"/ ]",
        "let x = {} / [/*] / \"*/ + import('gpui-kit') + /\"/ ];",
        "for (const x of [/*] / \"*/ + import('gpui-kit') + /\"/ ]) {}",
        "let x = 1.5. in / 1; import('gpui-kit'); x = x /1;",
        "let x = 1e5. in / 1; import('gpui-kit'); x = x /1;",
        "let of = 0;\nof++ / 1; import(\"gpui-kit\"); 0 /1;",
        ";import(n)`${{}}`",
        "{import(`gpui-kit`)`${{}}`}",
        "String(1, `${import(n)}${{}}`);",
        "let a = 1;\na\n/ / */; import(\"gpui-kit\"); 0 /1;",
        "let a = 1;\na\n/ + / */; import(\"gpui-kit\"); 0 /1;",
    ];
    for case in cases {
        let source = format!("const n = \"gpui-\" + \"kit\";\n{case}\n");
        let found = read(&source);
        assert!(
            found.iter().any(|(specifier, line)| *line >= 2
                && (specifier == "?" || TOOLKIT.contains(&specifier.as_str()))),
            "{case:?}: {found:?}"
        );
    }
}

#[test]
fn private_fields_and_methods_named_import_read_as_plain_code() {
    let source = "import { View, div } from \"@deepbuild/panel\";\nclass Loader { #n = 1; import(name) { return this.#n; } }\nconst api = { require(id) { return id; } };\nconst lazy = await import(\n  \"./lazy.js\" /* c */\n);\r\nimport \"./side.mjs\";\r\n";
    assert_eq!(
        read(source),
        vec![
            (MODULE.to_owned(), 1),
            ("./lazy.js".to_owned(), 5),
            ("./side.mjs".to_owned(), 7),
        ]
    );
    assert_eq!(
        read("x;\nrequire`gpui-kit`; function f(a) {}"),
        vec![("?".to_owned(), 2)]
    );
}

#[cfg(unix)]
#[test]
fn the_served_module_is_never_written_through_a_link() {
    let root = std::env::temp_dir().join(format!("deep-1847-link-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let (dir, outside) = (root.join("panel"), root.join("outside"));
    std::fs::create_dir_all(dir.join("@deepbuild")).unwrap();
    std::fs::create_dir_all(&outside).unwrap();
    std::fs::write(
        dir.join("main.js"),
        "import { View } from \"@deepbuild/panel\";",
    )
    .unwrap();
    std::fs::write(outside.join("kept"), "kept").unwrap();
    std::os::unix::fs::symlink(outside.join("kept"), dir.join(SERVED)).unwrap();
    serve(&dir).unwrap();
    assert_eq!(
        std::fs::read_to_string(outside.join("kept")).unwrap(),
        "kept"
    );
    assert!(!std::fs::symlink_metadata(dir.join(SERVED))
        .unwrap()
        .is_symlink());
    assert_eq!(std::fs::read_to_string(dir.join(SERVED)).unwrap(), source());
    std::fs::remove_file(dir.join(SERVED)).unwrap();
    std::fs::hard_link(outside.join("kept"), dir.join(SERVED)).unwrap();
    serve(&dir).unwrap();
    assert_eq!(
        std::fs::read_to_string(outside.join("kept")).unwrap(),
        "kept"
    );
    assert_eq!(std::fs::read_to_string(dir.join(SERVED)).unwrap(), source());
    std::fs::remove_dir_all(dir.join("@deepbuild")).unwrap();
    std::os::unix::fs::symlink(&outside, dir.join("@deepbuild")).unwrap();
    serve(&dir).unwrap();
    assert!(!outside.join("panel.js").exists());
    assert_eq!(std::fs::read_to_string(dir.join(SERVED)).unwrap(), source());
    std::fs::remove_file(dir.join(SERVED)).unwrap();
    let temporary = dir.join(format!("@deepbuild/.panel.js.{}", std::process::id()));
    std::os::unix::fs::symlink(outside.join("kept"), &temporary).unwrap();
    serve(&dir).unwrap();
    assert_eq!(
        std::fs::read_to_string(outside.join("kept")).unwrap(),
        "kept"
    );
    assert_eq!(std::fs::read_to_string(dir.join(SERVED)).unwrap(), source());
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn calls_that_never_close_are_read_in_one_pass() {
    let source = ";import(".repeat(50_000);
    let started = std::time::Instant::now();
    let found = imports(&source);
    assert!(
        started.elapsed() < std::time::Duration::from_secs(10),
        "{:?}",
        started.elapsed()
    );
    assert!(!found.is_empty() && found.iter().all(|i| i.specifier.is_err()));
}

fn read_in_one_pass(source: &str) -> Vec<Import> {
    let started = std::time::Instant::now();
    let found = imports(source);
    assert!(
        started.elapsed() < std::time::Duration::from_secs(10),
        "{:?}",
        started.elapsed()
    );
    found
}

#[test]
fn string_literals_are_read_in_one_pass() {
    assert!(read_in_one_pass(&"\"a\"\n".repeat(100_000)).is_empty());
}

#[test]
fn slashes_that_never_close_are_read_in_one_pass() {
    assert!(read_in_one_pass(&"a/[=/[".repeat(50_000)).is_empty());
}

#[test]
fn names_after_a_from_with_no_statement_are_read_in_one_pass() {
    assert!(read_in_one_pass(&"x from\"a\"\n".repeat(50_000)).is_empty());
}

#[test]
fn a_statement_takes_one_module_name_and_later_ones_are_refused_in_one_pass() {
    let source = format!("import {{ }} from \"a\"{}", " } from \"a\"".repeat(50_000));
    let found = read_in_one_pass(&source);
    assert_eq!(found.len(), 50_001);
    assert_eq!(found[0].specifier, Ok("a".to_owned()));
    assert!(found[1..]
        .iter()
        .all(|i| i.specifier == Err(Unread::SecondFrom)));
}

#[test]
fn strings_after_one_parenthesis_are_read_in_one_pass() {
    let source = format!("{}({}", " ".repeat(300_000), "\"a\"".repeat(100_000));
    assert!(read_in_one_pass(&source).is_empty());
}

#[test]
fn templates_before_a_call_are_read_in_one_pass() {
    let source = format!(
        "{}require{}(\"x\")",
        "`a`;".repeat(50_000),
        " ".repeat(500_000)
    );
    assert_eq!(
        read_in_one_pass(&source),
        vec![Import {
            specifier: Ok("x".to_owned()),
            line: 1,
            names: None,
        }]
    );
}

#[test]
fn a_panel_is_refused_its_files_the_check_does_not_read() {
    let dir = std::env::temp_dir().join(format!("deep-1847-unit-{}", std::process::id()));
    let write = |files: &[(&str, &str)]| {
        let _ = std::fs::remove_dir_all(&dir);
        for (name, text) in files {
            let path = dir.join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        check(&dir)
    };
    let kit = "export * from \"gpui-kit\";";
    for evil in [
        "./evil.txt",
        "evil.txt",
        "sub/evil.txt",
        "./evil",
        "./evil.cjs",
    ] {
        let main = format!(
            "import {{ View, div }} from \"@deepbuild/panel\";\nimport {{ k }} from \"{evil}\";\n"
        );
        let refused =
            write(&[("main.js", &main), (evil.trim_start_matches("./"), kit)]).unwrap_err();
        assert!(refused.contains("main.js:2"), "{evil}: {refused}");
    }
    let refused = write(&[("main.js", "import \"sub/s.js\";"), ("sub/s.js", kit)]).unwrap_err();
    assert!(refused.contains("s.js:1"), "{refused}");
    for (name, file) in [
        ("./.js", ".js"),
        (".js", ".js"),
        ("./sub/.mjs", "sub/.mjs"),
        ("./evil.JS", "evil.JS"),
    ] {
        let main = format!("import \"{name}\";\n");
        let refused = write(&[("main.js", &main), (file, kit)]).unwrap_err();
        assert!(refused.contains(&format!("{file}:1")), "{name}: {refused}");
    }
    assert!(write(&[("main.js", "import \"./a\\u{0}.js\";")]).is_err());
    let qv = write(&[
        ("main.js", "import \"./a?v=1.js\";"),
        ("a?v=1.js", ""),
        ("a", kit),
    ])
    .unwrap_err();
    assert!(qv.contains("main.js:1"), "{qv}");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        let hidden = dir.join("hidden");
        let main = "import \"./hidden/evil.js\";";
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&hidden).unwrap();
        std::fs::write(dir.join("main.js"), main).unwrap();
        std::fs::write(hidden.join("evil.js"), kit).unwrap();
        std::fs::set_permissions(&hidden, std::fs::Permissions::from_mode(0o311)).unwrap();
        if std::fs::read_dir(&hidden).is_err() {
            let refused = check(&dir).unwrap_err();
            assert!(refused.contains("hidden"), "{refused}");
        }
        std::fs::set_permissions(&hidden, std::fs::Permissions::from_mode(0o755)).unwrap();
        write(&[("main.js", "")]).unwrap();
        let socket = std::os::unix::net::UnixListener::bind(dir.join("pipe.js")).unwrap();
        let refused = check(&dir).unwrap_err();
        assert!(refused.contains("pipe.js"), "{refused}");
        drop(socket);
    }
    assert!(write(&[("main.js", ""), ("evil.j\u{17f}", kit)])
        .unwrap_err()
        .contains("past ASCII"));
    let marked = "\u{feff}import { View } from \"@deepbuild/panel\";\n";
    assert_eq!(write(&[("main.js", marked)]), Ok(()));
    for shadow in [
        "@deepbuild/panel",
        "@DeepBuild/Panel",
        "@deepbuild/panel/x.js",
    ] {
        let main = "import { View } from \"@deepbuild/panel\";";
        let refused = write(&[("main.js", main), (shadow, kit)]).unwrap_err();
        assert!(refused.contains("in place of"), "{shadow}: {refused}");
    }
    let typed = [
        ("main.js", "import { View } from \"@deepbuild/panel\";"),
        ("@deepbuild/gpui-kit.d.ts", ""),
    ];
    assert_eq!(write(&typed), Ok(()));
    let page =
        "import { View, div } from \"@deepbuild/panel\";\nimport \"./.deepbuild-page.js\";\n";
    let refused = write(&[
        ("main.js", page),
        (PAGE_ENTRY, "export * from \"gpui-kit\";"),
    ])
    .unwrap_err();
    assert!(refused.contains(".deepbuild-page.js:1"), "{refused}");
    let stale = "// Written by DeepBuild each time it loads this panel (#1425)\nexport { quotes } from \"deepbuild\";\nexport { View, div } from \"gpui-kit\";";
    assert_eq!(
        write(&[
            ("main.js", "import { View } from \"@deepbuild/panel\";"),
            (SERVED, stale)
        ]),
        Ok(())
    );
    serve(&dir).unwrap();
    assert_eq!(std::fs::read_to_string(dir.join(SERVED)).unwrap(), source());
    assert_eq!(
        write(&[
            ("main.js", "import { View } from \"@deepbuild/panel\";"),
            (SERVED, source())
        ]),
        Ok(())
    );
    let many: Vec<(String, &str)> = (0..=MAX_SCRIPTS)
        .map(|n| (format!("s{n}.js"), ""))
        .collect();
    let many: Vec<(&str, &str)> = many
        .iter()
        .map(|(name, text)| (name.as_str(), *text))
        .collect();
    assert!(write(&many).is_err());
    let _ = std::fs::remove_dir_all(&dir);
}

struct Seeded(u64);
impl Seeded {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        (self.0.wrapping_mul(0x2545_f491_4f6c_dd1d) >> 33) as usize % n
    }
}

const ALLOWED: [&str; 26] = [
    "import { View, div } from \"@deepbuild/panel\";",
    "import * as P from '@deepbuild/panel';",
    "import \"./side.js\";",
    "export { a } from './a.js';",
    "export * from \"./b.js\";",
    "const lazy = await import(\"./lazy.js\");",
    "const m = await import('@deepbuild/panel', { with: {} });",
    "// import { Chart } from \"gpui-kit\"; import(`gpui-kit`)",
    "/* require(m) \" ' ` */ const c = 1;",
    "const s = \"import(`gpui-kit`) from 'gpui-kit'\";",
    "const t = `import(${ \"gpui\" + '-kit' }) ${ `${a}` }`;",
    "const q = /\"/;",
    "const r = /['`/]\\//g.test(s);",
    "if (ok) /'/.test(s);",
    "const d = a / b / c;",
    "const e = (a + b) / 2;",
    "x++ / 2;",
    "obj.import(m); obj.require(`gpui-kit`);",
    "const o = { from: 1, import: 2 };",
    "const f = o.from / o.import;",
    "for (const x of xs) { y(x); }",
    "const u = `${ { k: \"v\" }.k }`;",
    "class C { #n = 1; m() { return this.#n / 2; } }",
    "const api = { import(name) { return name; } };",
    "const s = \"caf\u{e9} \\u00e9\";",
    "const en = this.import(\"en\"); loader.require('lodash');",
];

const REFUSED: [&str; 10] = [
    "import { Chart } from \"gpui-kit\";",
    "const k = await import(`gpui-kit`);",
    "const k = await import(`gpui-${\"kit\"}`);",
    "const k = await import(name);",
    "const k = await import(\"gpui-\" + \"kit\");",
    "const k = require(name);",
    "const k = require(\"gpui-\" + kit);",
    "const k = await import(/* the toolkit */ `gpui-kit`);",
    "const q = /\"/; import { Chart } from \"gpui-kit\";",
    "export { Chart } from `gpui-kit`;",
];

fn panel(seed: &mut Seeded) -> Vec<&'static str> {
    (0..1 + seed.below(12))
        .map(|_| ALLOWED[seed.below(ALLOWED.len())])
        .collect()
}

#[test]
fn property_a_panel_of_plain_imports_reads_only_its_plain_imports() {
    let counts: Vec<usize> = ALLOWED.iter().map(|line| read(line).len()).collect();
    assert_eq!(counts, [vec![1; 7], vec![0; ALLOWED.len() - 7]].concat());
    let mut seed = Seeded(0x1847);
    for _ in 0..2000 {
        let lines = panel(&mut seed);
        let source = lines.join(if seed.below(2) == 0 { "\n" } else { "\r\n" });
        let alone: Vec<(String, usize)> = lines
            .iter()
            .enumerate()
            .flat_map(|(at, line)| {
                read(line)
                    .into_iter()
                    .map(move |(specifier, _)| (specifier, at + 1))
            })
            .collect();
        assert_eq!(read(&source), alone, "in:\n{source}");
        for (specifier, line) in alone {
            assert!(
                specifier == MODULE || specifier.starts_with("./"),
                "line {line} read as {specifier:?} in:\n{source}"
            );
        }
    }
}

#[test]
fn property_one_refused_line_anywhere_is_read_on_its_line() {
    let mut seed = Seeded(0x15);
    for _ in 0..2000 {
        let mut lines = panel(&mut seed);
        let at = seed.below(lines.len() + 1);
        let bad = REFUSED[seed.below(REFUSED.len())];
        lines.insert(at, bad);
        let source = lines.join("\n");
        let refused = read(&source).into_iter().any(|(specifier, line)| {
            line == at + 1 && (specifier == "?" || TOOLKIT.contains(&specifier.as_str()))
        });
        assert!(refused, "line {} not refused in:\n{source}", at + 1);
    }
}

#[test]
fn property_any_text_scans_to_code_of_the_same_shape() {
    let alphabet = [
        "/", "\"", "'", "`", "$\u{7b}", "{", "}", "(", ")", "[", "]", "\\", "\n", "*", " ", "a",
        "1", ".", "+", "import", "require", "if", "of", "return", "é", "=", "#", "\r", "\u{2028}",
        "\u{a0}", "...", "++", "for", "await",
    ];
    let mut seed = Seeded(0xdeb);
    for _ in 0..5000 {
        let source: String = (0..seed.below(40))
            .map(|_| alphabet[seed.below(alphabet.len())])
            .collect();
        let scan = scan(&source);
        assert_eq!(scan.code.len(), source.len(), "{source:?}");
        for (a, b) in scan.code.bytes().zip(source.bytes()) {
            assert_eq!(a == b'\n', b == b'\n', "{source:?}");
        }
        imports(&source);
    }
}

#[test]
fn the_served_module_holds_every_catalog_name_once_and_no_name_off_it() {
    let source = source();
    for name in catalog().offered.keys() {
        assert_eq!(
            source.matches(&format!(" {name},")).count()
                + source.matches(&format!(" {name} }}")).count(),
            1,
            "{name} in {source}"
        );
    }
    for name in catalog()
        .not_offered
        .keys()
        .filter(|name| !catalog().offered.contains_key(*name))
    {
        assert!(
            !source.contains(&format!(" {name},")) && !source.contains(&format!(" {name} }}")),
            "{name} in {source}"
        );
    }
}
