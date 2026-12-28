use std::ffi::c_char;
use std::path::PathBuf;

use ash::vk;
use wgpu::hal;

use crate::seam::Refusal;

pub const NAME: &str = "lavapipe";
pub const FILE: &str = "libvulkan_lvp.so";
const LOADER_INTERFACE: u32 = 5;

pub fn beside_the_core() -> PathBuf {
    let exe = std::env::current_exe().ok();
    let folder = exe.as_deref().and_then(std::path::Path::parent);
    folder.map_or_else(|| PathBuf::from(FILE), |f| f.join(FILE))
}

fn refusal(reason: String) -> Refusal {
    Refusal {
        code: "software_adapter_missing",
        adapter: Some(NAME.into()),
        missing: Vec::new(),
        reason,
    }
}

fn open(flags: wgpu::InstanceFlags) -> Result<wgpu::Instance, String> {
    let file = beside_the_core();
    if !file.is_file() {
        return Err(format!(
            "no hardware adapter answers and the bundled software adapter {NAME} isn't beside the core: no {}",
            file.display()
        ));
    }
    let failed = |what: &str, e: &dyn std::fmt::Display| {
        format!("{NAME} at {}: {what}: {e}", file.display())
    };
    unsafe {
        let library = libloading::Library::new(&file).map_err(|e| failed("can't be loaded", &e))?;
        let negotiate = library
            .get::<unsafe extern "system" fn(*mut u32) -> vk::Result>(
                b"vk_icdNegotiateLoaderICDInterfaceVersion\0",
            )
            .map_err(|e| failed("no interface negotiation", &e))?;
        let mut interface = LOADER_INTERFACE;
        negotiate(&mut interface)
            .result()
            .map_err(|e| failed("the interface negotiation failed", &e))?;
        let get_instance_proc_addr = *library
            .get::<vk::PFN_vkGetInstanceProcAddr>(b"vk_icdGetInstanceProcAddr\0")
            .map_err(|e| failed("no entry point", &e))?;
        std::mem::forget(library);
        let entry = ash::Entry::from_static_fn(ash::StaticFn {
            get_instance_proc_addr,
        });
        let version = entry
            .try_enumerate_instance_version()
            .map_err(|e| failed("no instance version", &e))?
            .unwrap_or(vk::API_VERSION_1_0);
        let extensions = hal::vulkan::Instance::desired_extensions(&entry, version, flags)
            .map_err(|e| failed("no instance extensions", &e))?;
        let names: Vec<*const c_char> = extensions.iter().map(|e| e.as_ptr()).collect();
        let api = if version < vk::API_VERSION_1_1 {
            vk::API_VERSION_1_0
        } else {
            vk::API_VERSION_1_3
        };
        let app = vk::ApplicationInfo::default()
            .application_name(c"deep")
            .engine_name(c"wgpu-hal")
            .api_version(api);
        let info = vk::InstanceCreateInfo::default()
            .application_info(&app)
            .enabled_extension_names(&names);
        let raw = entry
            .create_instance(&info, None)
            .map_err(|e| failed("no instance", &e))?;
        let made = hal::vulkan::Instance::from_raw(
            entry,
            raw,
            version,
            0,
            None,
            extensions,
            flags,
            wgpu::MemoryBudgetThresholds::default(),
            false,
            None,
        )
        .map_err(|e| failed("wgpu refused the instance", &e))?;
        Ok(wgpu::Instance::from_hal::<hal::api::Vulkan>(made))
    }
}

pub fn unless_hardware_answers(
    instance: wgpu::Instance,
    platform: Vec<wgpu::Adapter>,
    flags: wgpu::InstanceFlags,
) -> Result<(wgpu::Instance, Vec<wgpu::Adapter>), Refusal> {
    let hardware: Vec<wgpu::Adapter> = platform
        .into_iter()
        .filter(|a| a.get_info().device_type != wgpu::DeviceType::Cpu)
        .collect();
    if !hardware.is_empty() {
        return Ok((instance, hardware));
    }
    let bundled = open(flags).map_err(refusal)?;
    let adapters = futures::executor::block_on(bundled.enumerate_adapters(wgpu::Backends::VULKAN));
    if adapters.is_empty() {
        return Err(refusal(format!(
            "the bundled software adapter {NAME} at {} lists no adapter",
            beside_the_core().display()
        )));
    }
    Ok((bundled, adapters))
}
