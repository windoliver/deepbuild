#![cfg(target_os = "linux")]

#[allow(dead_code)]
#[path = "../../../crates/deep-supervisor/src/secret_service.rs"]
mod reader;

use std::io::Read as _;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;

use deep_app::device::Device;

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

const SERVICE: &str = "deepbuild.device";
const LABEL: &str = "DeepBuild device key";
const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

fn on_the_private_bus() -> std::sync::MutexGuard<'static, ()> {
    let held = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
    assert_eq!(
        std::env::var("DEEP_5310_PRIVATE_BUS").as_deref(),
        Ok("1"),
        "run through tests/acceptance/5310/acceptance.test.mjs, which gives this binary a private session bus and a temporary HOME"
    );
    held
}

fn account() -> String {
    deep_app::hub::root().to_string_lossy().into_owned()
}

fn attributes(account: &str) -> [(&'static str, &str); 2] {
    [("service", SERVICE), ("account", account)]
}

fn kept_file() -> PathBuf {
    deep_app::hub::root().join("app").join("device.json")
}

fn base64url(bytes: &[u8]) -> String {
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let word = chunk.iter().fold(0u32, |word, byte| word << 8 | u32::from(*byte)) << (8 * (3 - chunk.len()));
        for at in 0..=chunk.len() {
            out.push(ALPHABET[(word >> (18 - 6 * at) & 63) as usize] as char);
        }
    }
    out
}

fn a_device_key(id: &str) -> String {
    let mut seed = [0u8; 32];
    std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut seed)).expect("random bytes");
    serde_json::json!({ "device": id, "seed": base64url(&seed) }).to_string()
}

fn plant_older_apps_file(text: &str) {
    let file = kept_file();
    std::fs::create_dir_all(file.parent().expect("app folder")).expect("the hub root's app folder");
    std::fs::write(&file, text).expect("the older app's device.json");
}

fn the_store_holds() -> Option<Vec<u8>> {
    reader::get(&attributes(&account())).expect("the Secret Service answers a read of the device item")
}

fn gdbus(object: &str, method: &str, args: &[&str]) -> String {
    let out = Command::new("gdbus")
        .args(["call", "--session", "--dest", "org.freedesktop.secrets", "--object-path", object, "--method", method])
        .args(args)
        .output()
        .expect("gdbus runs");
    assert!(out.status.success(), "gdbus {method} failed: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8(out.stdout).expect("gdbus prints text")
}

fn quoted_paths(text: &str) -> Vec<String> {
    text.split('\'').skip(1).step_by(2).filter(|part| part.starts_with('/')).map(str::to_owned).collect()
}

fn unlocked_items_under_the_device_item() -> Vec<String> {
    let query = format!("{{'service': '{SERVICE}', 'account': '{}'}}", account());
    let reply = gdbus("/org/freedesktop/secrets", "org.freedesktop.Secret.Service.SearchItems", &[&query]);
    let unlocked = reply.split(']').next().unwrap_or_default();
    quoted_paths(unlocked)
}

fn default_collection() -> String {
    let reply = gdbus("/org/freedesktop/secrets", "org.freedesktop.Secret.Service.ReadAlias", &["default"]);
    quoted_paths(&reply).into_iter().next().expect("the default alias names a collection")
}

fn label_of(item: &str) -> String {
    let reply = gdbus(item, "org.freedesktop.DBus.Properties.Get", &["org.freedesktop.Secret.Item", "Label"]);
    reply.split('\'').nth(1).unwrap_or_default().to_owned()
}

fn a_clean_store() {
    reader::delete(&attributes(&account())).expect("the Secret Service deletes the device item");
    let _ = std::fs::remove_file(kept_file());
}

#[test]
fn moved_puts_the_older_apps_key_in_the_secret_service_item_service_deepbuild_device_account_hub_root_labelled_device_key_in_the_default_collection_5310_75176100() {
    let _held = on_the_private_bus();
    a_clean_store();
    let key = a_device_key("dev-5310-moved");
    plant_older_apps_file(&key);

    Device::moved();

    assert!(!kept_file().exists(), "device.json is deleted once the Secret Service keeps the key");
    assert!(the_store_holds().as_deref() == Some(key.as_bytes()), "the Secret Service item service=deepbuild.device account=<hub root> holds device.json's exact text");
    let items = unlocked_items_under_the_device_item();
    assert_eq!(items.len(), 1, "one item carries service=deepbuild.device and account=<hub root>");
    let collection = default_collection();
    assert!(items[0].starts_with(&format!("{collection}/")), "the item {} is in the default collection {collection}", items[0]);
    assert_eq!(label_of(&items[0]), LABEL, "the item keeps its label");
}

#[test]
fn a_key_the_secret_service_already_holds_under_the_device_item_is_read_and_kept_on_a_host_without_secret_tool_5310_8db78579() {
    let _held = on_the_private_bus();
    a_clean_store();
    let held = a_device_key("dev-5310-held");
    reader::set(&attributes(&account()), LABEL, held.as_bytes()).expect("the Secret Service keeps the planted item");
    plant_older_apps_file(&a_device_key("dev-5310-stale"));

    Device::moved();

    assert!(!kept_file().exists(), "a file whose key the store already replaced is deleted, which needs the store's key read");
    assert!(the_store_holds().as_deref() == Some(held.as_bytes()), "the key the Secret Service already held stays, not the file's");
}

#[test]
fn a_host_without_secret_tool_keeps_a_new_key_the_app_moves_and_reads_it_back_5310_8db78579() {
    let _held = on_the_private_bus();
    a_clean_store();
    let key = a_device_key("dev-5310-kept");
    plant_older_apps_file(&key);

    Device::moved();
    plant_older_apps_file(&a_device_key("dev-5310-second"));
    Device::moved();

    assert!(!kept_file().exists(), "both files are deleted: the first moved, the second found the store already holding a key");
    assert!(the_store_holds().as_deref() == Some(key.as_bytes()), "the Secret Service still holds the first key the app moved");
}
