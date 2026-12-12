use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};

use ring::signature::{UnparsedPublicKey, ED25519};
use serde_json::Value;
use sha2::{Digest, Sha256};

pub const APP: &str = "DeepBuild.app"; // copy-exception: the release's app archive's name, never drawn

#[derive(Debug, PartialEq, Eq)]
pub struct Archive {
    pub file: PathBuf,
    pub sha256: String,
}

pub fn from(release: &Path) -> Result<String, String> {
    let exe =
        std::env::current_exe().map_err(|error| format!("couldn't find this program: {error}"))?;
    let bundle = exe
        .ancestors()
        .nth(3)
        .filter(|bundle| bundle.extension().is_some_and(|ending| ending == "app"))
        .map(Path::to_path_buf)
        .ok_or_else(|| {
            format!(
                "{} isn't inside an app bundle (<name>.app/Contents/MacOS), so there's no installed app to update",
                exe.display()
            )
        })?;
    let key_file = bundle.join("Contents/Resources/release-key.pub"); // copy-exception: a path in the bundle
    let key = fs::read_to_string(&key_file).map_err(|error| {
        format!(
            "the running app carries no release key at {}: {error}",
            key_file.display()
        )
    })?;
    let archive = verified(release, key.trim())?;
    let staging = beside(&bundle, "update");
    let _ = fs::remove_dir_all(&staging);
    let installed = fs::create_dir_all(&staging)
        .map_err(|error| format!("couldn't make {}: {error}", staging.display()))
        .and_then(|()| install(&bundle, &release.join(&archive.file), &staging));
    let _ = fs::remove_dir_all(&staging);
    installed?;
    let from = release.display();
    // copy-exception: what --update-from prints, never drawn
    Ok(format!("updated {} from {from}", bundle.display()))
}

pub fn verified(release: &Path, key: &str) -> Result<Archive, String> {
    let key = bytes_of(key)
        .filter(|key| key.len() == 32)
        .ok_or_else(|| format!("the release key isn't 64 hex characters: {key:?}"))?;
    let listed = release.join("manifest.json");
    let manifest = fs::read(&listed)
        .map_err(|error| format!("couldn't read {}: {error}", listed.display()))?;
    let signed = release.join("manifest.json.sig");
    let signature = fs::read(&signed)
        .map_err(|error| format!("couldn't read {}: {error}", signed.display()))?;
    UnparsedPublicKey::new(&ED25519, &key)
        .verify(&manifest, &signature)
        .map_err(|_| {
            format!(
                "{} isn't the release key's signature of {}",
                signed.display(),
                listed.display()
            )
        })?;
    let manifest: Value = serde_json::from_slice(&manifest)
        .map_err(|error| format!("{} isn't JSON: {error}", listed.display()))?;
    let entry = manifest["archives"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|entry| entry["name"] == APP)
        .ok_or_else(|| format!("{} lists no {APP} archive", listed.display()))?;
    let (Some(file), Some(sha256)) = (entry["file"].as_str(), entry["sha256"].as_str()) else {
        return Err(format!(
            "{}'s {APP} entry names no file and sha256",
            listed.display()
        ));
    };
    let path = release.join(file);
    let mut hasher = Sha256::new();
    fs::File::open(&path)
        .and_then(|mut read| std::io::copy(&mut read, &mut hasher))
        .map_err(|error| format!("couldn't read {}: {error}", path.display()))?;
    let got: String = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    if got != sha256 {
        return Err(format!(
            "{} hashes to {got}, and the signed manifest lists {sha256}",
            path.display()
        ));
    }
    Ok(Archive {
        file: PathBuf::from(file),
        sha256: got,
    })
}

fn bytes_of(hex: &str) -> Option<Vec<u8>> {
    hex.len()
        .is_multiple_of(2)
        .then(|| {
            (0..hex.len())
                .step_by(2)
                .map(|at| u8::from_str_radix(hex.get(at..at + 2)?, 16).ok())
                .collect()
        })
        .flatten()
}

fn beside(bundle: &Path, what: &str) -> PathBuf {
    let name = bundle.file_name().unwrap_or_default().to_string_lossy();
    bundle.with_file_name(format!(".{name}.{what}-{}", std::process::id()))
}

fn install(bundle: &Path, zip: &Path, staging: &Path) -> Result<(), String> {
    run(Command::new("/usr/bin/ditto")
        .args(["-x", "-k"])
        .arg(zip)
        .arg(staging))
    .map_err(|why| format!("ditto couldn't unpack {}: {why}", zip.display()))?;
    let new = staging.join(APP);
    if !new.is_dir() {
        return Err(format!("{} holds no {APP}", zip.display()));
    }
    if resigns_ad_hoc() {
        run(Command::new("/usr/bin/codesign")
            .args(["--force", "--deep", "--sign", "-"])
            .arg(&new))
        .map_err(|why| format!("codesign couldn't sign {} ad hoc: {why}", new.display()))?;
    } else {
        let requirement = designated(bundle)?;
        run(Command::new("/usr/bin/codesign")
            .args(["--verify", "--deep", "--strict"])
            .arg(format!("-R={requirement}"))
            .arg(&new))
        .map_err(|why| {
            format!(
                "the new app doesn't keep the running app's signing identity, designated => {requirement}: {why}"
            )
        })?;
    }
    swap(bundle, &new)
}

#[cfg(feature = "plant-updater-resigns-ad-hoc")]
fn resigns_ad_hoc() -> bool {
    std::env::var("DEEP_APP_PLANT").is_ok_and(|plant| plant == "updater-resigns-ad-hoc")
}

#[cfg(not(feature = "plant-updater-resigns-ad-hoc"))]
fn resigns_ad_hoc() -> bool {
    false
}

fn designated(bundle: &Path) -> Result<String, String> {
    let said = run(Command::new("/usr/bin/codesign")
        .args(["-d", "-r-"])
        .arg(bundle))
    .map_err(|why| {
        format!(
            "codesign couldn't read {}'s requirement: {why}",
            bundle.display()
        )
    })?;
    said.lines()
        .find_map(|line| {
            line.trim()
                .trim_start_matches("# ")
                .strip_prefix("designated => ")
        })
        .map(|requirement| requirement.trim().to_owned())
        .ok_or_else(|| {
            format!(
                "codesign named no designated requirement for {}: {}",
                bundle.display(),
                said.trim()
            )
        })
}

fn run(command: &mut Command) -> Result<String, String> {
    // blocking call: --update-from runs with no window, and quits when the update is done
    let out = command.output();
    let out = out.map_err(|error| error.to_string())?;
    let said = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    if !out.status.success() {
        return Err(format!("{} ({})", said.trim(), out.status));
    }
    Ok(said)
}

fn swap(bundle: &Path, new: &Path) -> Result<(), String> {
    let aside = beside(bundle, "old");
    let _ = fs::remove_dir_all(&aside);
    fs::rename(bundle, &aside)
        .map_err(|error| format!("couldn't move {} aside: {error}", bundle.display()))?;
    if let Err(error) = fs::rename(new, bundle) {
        let back = fs::rename(&aside, bundle).err();
        return Err(format!(
            "couldn't put the new app at {}: {error}{}",
            bundle.display(),
            back.map(|back| format!("; putting the old one back failed too: {back}"))
                .unwrap_or_default()
        ));
    }
    if let Err(error) = fs::remove_dir_all(&aside) {
        eprintln!(
            "deep-app: the old app stays at {}: {error}",
            aside.display()
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::{
        rand::SystemRandom,
        signature::{Ed25519KeyPair, KeyPair as _},
    };

    fn key() -> Ed25519KeyPair {
        let made = Ed25519KeyPair::generate_pkcs8(&SystemRandom::new()).unwrap();
        Ed25519KeyPair::from_pkcs8(made.as_ref()).unwrap()
    }

    fn hex_of(key: &Ed25519KeyPair) -> String {
        key.public_key()
            .as_ref()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }

    fn release(name: &str, signer: &Ed25519KeyPair, listed: &str, archive: &[u8]) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("deep-app-update-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        let manifest = serde_json::to_vec(&serde_json::json!({
            "commit": "abc",
            "archives": [
                {"name": "deepbuild-darwin-arm64", "file": "deep.tgz", "sha256": "00"},
                {"name": APP, "file": "DeepBuild-mac.zip", "sha256": listed},
            ],
        }))
        .unwrap();
        fs::write(folder.join("manifest.json"), &manifest).unwrap();
        fs::write(folder.join("manifest.json.sig"), signer.sign(&manifest)).unwrap();
        fs::write(folder.join("DeepBuild-mac.zip"), archive).unwrap();
        folder
    }

    fn sha_of(bytes: &[u8]) -> String {
        Sha256::digest(bytes)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }

    #[test]
    fn a_release_checks_only_when_the_release_key_signed_its_manifest_and_the_app_archive_has_the_listed_hash(
    ) {
        let (ours, theirs) = (key(), key());
        let app = b"the new app's zip";
        let good = release("good", &ours, &sha_of(app), app);
        assert_eq!(
            verified(&good, &hex_of(&ours)),
            Ok(Archive {
                file: PathBuf::from("DeepBuild-mac.zip"),
                sha256: sha_of(app)
            })
        );
        let other_key = release("other-key", &theirs, &sha_of(app), app);
        let refused = verified(&other_key, &hex_of(&ours)).unwrap_err();
        assert!(
            refused.contains("isn't the release key's signature"),
            "{refused}"
        );
        let swapped = release("swapped", &ours, &sha_of(app), b"another zip");
        let refused = verified(&swapped, &hex_of(&ours)).unwrap_err();
        assert!(
            refused.contains(&format!("the signed manifest lists {}", sha_of(app))),
            "{refused}"
        );
        let edited = release("edited", &ours, &sha_of(app), app);
        let manifest = fs::read_to_string(edited.join("manifest.json")).unwrap();
        fs::write(edited.join("manifest.json"), manifest.replace("abc", "abd")).unwrap();
        let refused = verified(&edited, &hex_of(&ours)).unwrap_err();
        assert!(
            refused.contains("isn't the release key's signature"),
            "{refused}"
        );
        for folder in [good, other_key, swapped, edited] {
            let _ = fs::remove_dir_all(folder);
        }
    }
}
