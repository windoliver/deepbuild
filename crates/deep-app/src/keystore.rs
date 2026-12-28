//! Issue #1606: the device's key lives in the OS secret store, never in a file. On macOS it is a Keychain item the app
//! makes, whose access trusts only the app that made it (the Keychain's default for an item with no access given), so
//! another program running as you meets a refusal or the OS's prompt, and reading every file under `~/.deepbuild` gives
//! no key. Each home's hub has its own item, named by the home's `.deepbuild` folder. The app asks for the key only to
//! sign, and drops it at once.

use std::path::PathBuf;

/// The Keychain item's service; its account is the hub root the device paired with.
#[cfg(target_os = "macos")]
const SERVICE: &str = "DeepBuild device key"; // copy-exception: the OS secret store's service name

fn account() -> String {
    crate::hub::root().to_string_lossy().into_owned()
}

/// What the store keeps for this home's device, or None.
pub fn get() -> Option<String> {
    if cfg!(feature = "plant-key-in-file") {
        return std::fs::read_to_string(planted()).ok();
    }
    if let Some(file) = stand_in() {
        let all: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()?;
        return all[account()].as_str().map(str::to_owned);
    }
    os::get(&account())
}

/// Keeps `text` for this home's device, in place of what was kept.
pub fn set(text: &str) -> std::io::Result<()> {
    if cfg!(feature = "plant-key-in-file") {
        std::fs::create_dir_all(crate::hub::root().join("app"))?;
        return write_private(&planted(), text);
    }
    if let Some(file) = stand_in() {
        let mut all: serde_json::Value = std::fs::read_to_string(&file)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_else(|| serde_json::json!({}));
        all[account()] = serde_json::Value::String(text.to_owned());
        return write_private(&file, &all.to_string());
    }
    os::set(&account(), text)
}

/// Lets go of this home's device.
pub fn delete() {
    if cfg!(feature = "plant-key-in-file") {
        let _ = std::fs::remove_file(planted());
        return;
    }
    if let Some(file) = stand_in() {
        let Some(mut all) = std::fs::read_to_string(&file)
            .ok()
            .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        else {
            return;
        };
        if let Some(map) = all.as_object_mut() {
            map.remove(&account());
        }
        let _ = write_private(&file, &all.to_string());
        return;
    }
    os::delete(&account());
}

/// The file a test names in the store's place, in a build with `test-secrets` alone: no test touches your Keychain,
/// and the shipped app holds no such word.
#[cfg(feature = "test-secrets")]
fn stand_in() -> Option<PathBuf> {
    std::env::var_os("DEEP_APP_TEST_SECRETS").map(PathBuf::from)
}
#[cfg(not(feature = "test-secrets"))]
fn stand_in() -> Option<PathBuf> {
    None
}

/// The planted wrong program's store (`plant-key-in-file`, in no shipped build): the base's file under the hub's root.
fn planted() -> PathBuf {
    crate::hub::root().join("app").join("device.json")
}

fn write_private(path: &std::path::Path, text: &str) -> std::io::Result<()> {
    use std::io::Write as _;
    let spare = path.with_extension("tmp");
    let mut yours_alone = std::fs::OpenOptions::new();
    yours_alone.create(true).truncate(true).write(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut yours_alone, 0o600);
    let mut out = yours_alone.open(&spare)?;
    out.write_all(text.as_bytes())?;
    std::fs::rename(spare, path)
}

#[cfg(target_os = "macos")]
mod os {
    use security_framework::passwords::{
        delete_generic_password, get_generic_password, set_generic_password,
    };

    pub fn get(account: &str) -> Option<String> {
        String::from_utf8(get_generic_password(super::SERVICE, account).ok()?).ok()
    }
    pub fn set(account: &str, text: &str) -> std::io::Result<()> {
        set_generic_password(super::SERVICE, account, text.as_bytes()).map_err(|e| {
            std::io::Error::other(format!("the Keychain didn't keep the device key: {e}"))
            // copy-exception: an error, never drawn
        })
    }
    pub fn delete(account: &str) {
        let _ = delete_generic_password(super::SERVICE, account);
    }
}

/// The Secret Service through deep-supervisor's own client on the session bus (ADR 0094), under the item secret-tool
/// kept, so a key kept before #5310 still reads. The store is reached only off the UI thread: the card signs on a thread
/// of its own (answer.rs), and the move runs before the window's loop starts.
#[cfg(not(target_os = "macos"))]
mod os {
    const SERVICE: &str = "deepbuild.device";
    const LABEL: &str = "DeepBuild device key"; // copy-exception: the OS secret store's label, never drawn

    pub fn get(account: &str) -> Option<String> {
        let kept = deep_supervisor::secret_service_get(SERVICE, account).ok()??;
        (!kept.is_empty()).then(|| String::from_utf8(kept).ok())?
    }
    pub fn set(account: &str, text: &str) -> std::io::Result<()> {
        deep_supervisor::secret_service_set(SERVICE, account, LABEL, text.as_bytes()).map_err(|e| {
            // copy-exception: an error, never drawn
            std::io::Error::other(format!(
                "the Secret Service didn't keep the device key: {e}"
            ))
        })
    }
    pub fn delete(account: &str) {
        let _ = deep_supervisor::secret_service_delete(SERVICE, account);
    }
}
