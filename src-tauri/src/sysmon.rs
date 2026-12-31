use serde::{Deserialize, Serialize};
use std::sync::{Mutex, OnceLock};
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager};

#[cfg(windows)]
use windows::core::PCWSTR;
#[cfg(windows)]
use windows::Win32::Foundation::FILETIME;
#[cfg(windows)]
use windows::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetIfTable2, MIB_IF_TABLE2,
};
#[cfg(windows)]
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
#[cfg(windows)]
use windows::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDriveStringsW, GetVolumeInformationW,
};
#[cfg(windows)]
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
#[cfg(windows)]
use windows::Win32::System::SystemInformation::{
    GetLogicalProcessorInformationEx, GetSystemInfo, GetTickCount64, GlobalMemoryStatusEx,
    RelationProcessorCore, MEMORYSTATUSEX, SYSTEM_INFO, SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX,
};
#[cfg(windows)]
use windows::Win32::System::Threading::GetSystemTimes;
#[cfg(windows)]
use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};

#[derive(Serialize, Clone)]
pub struct StaticHardwareSpecs {
    pub computer_name: String,
    pub os_name: String,
    pub os_version: String,
    pub cpu_manufacturer: String,
    pub cpu_model: String,
    pub cpu_arch: String,
    pub physical_cores: Option<u32>,
    pub logical_processors: u32,
    pub cpu_max_mhz: Option<u32>,
    pub gpu_name: Option<String>,
    pub gpu_manufacturer: Option<String>,
    pub gpu_type: Option<String>,
    pub gpu_vram_bytes: Option<u64>,
    pub total_ram_bytes: u64,
}

#[derive(Serialize, Clone)]
pub struct DriveInfo {
    pub mount: String,
    pub label: String,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub free_bytes: u64,
    pub used_percent: f32,
}

#[derive(Serialize, Clone)]
pub struct BatteryInfo {
    pub present: bool,
    pub percent: Option<u8>,
    pub charging: bool,
    pub power_source: String,
    pub remaining_seconds: Option<u32>,
}

#[derive(Serialize, Clone)]
pub struct NetworkInfo {
    pub connected: bool,
    pub connection_type: String,
    pub download_bps: u64,
    pub upload_bps: u64,
    pub total_rx_bytes: u64,
    pub total_tx_bytes: u64,
}

#[derive(Serialize, Clone)]
pub struct LiveSystemMetrics {
    pub uptime_seconds: u64,
    pub cpu_percent: f32,
    pub ram_total_bytes: u64,
    pub ram_used_bytes: u64,
    pub ram_available_bytes: u64,
    pub ram_percent: f32,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub memory_pressure: String,
    pub drives: Vec<DriveInfo>,
    pub battery: BatteryInfo,
    pub network: NetworkInfo,
    pub active_dexos_windows: usize,
    pub managed_services: usize,
    pub pressure_warning: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PerformanceMode {
    Balanced,
    Performance,
    PowerSaving,
    Custom,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct PerformanceConfig {
    pub mode: PerformanceMode,
    pub poll_interval_ms: u64,
    pub reduced_blur: bool,
    pub animations_enabled: bool,
}

impl Default for PerformanceConfig {
    fn default() -> Self {
        Self {
            mode: PerformanceMode::Balanced,
            poll_interval_ms: 1500,
            reduced_blur: false,
            animations_enabled: true,
        }
    }
}

pub struct SysMonState {
    pub prev_idle: Mutex<u64>,
    pub prev_kernel: Mutex<u64>,
    pub prev_user: Mutex<u64>,
    pub prev_net: Mutex<Option<(Instant, u64, u64)>>,
    pub perf_config: Mutex<PerformanceConfig>,
}

impl Default for SysMonState {
    fn default() -> Self {
        Self {
            prev_idle: Mutex::new(0),
            prev_kernel: Mutex::new(0),
            prev_user: Mutex::new(0),
            prev_net: Mutex::new(None),
            perf_config: Mutex::new(PerformanceConfig::default()),
        }
    }
}

static CACHED_SPECS: OnceLock<StaticHardwareSpecs> = OnceLock::new();

#[cfg(windows)]
fn count_physical_cores() -> Option<u32> {
    let mut len: u32 = 0;
    unsafe {
        let _ = GetLogicalProcessorInformationEx(RelationProcessorCore, None, &mut len);
    }
    if len == 0 {
        return None;
    }
    let mut buf = vec![0u8; len as usize];
    let ok = unsafe {
        GetLogicalProcessorInformationEx(
            RelationProcessorCore,
            Some(buf.as_mut_ptr() as *mut SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX),
            &mut len,
        )
    };
    if ok.is_err() {
        return None;
    }
    let mut count = 0u32;
    let mut offset = 0usize;
    while offset < len as usize {
        let ptr = unsafe { buf.as_ptr().add(offset) as *const SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX };
        let size = unsafe { (*ptr).Size } as usize;
        if size == 0 {
            break;
        }
        count += 1;
        offset += size;
    }
    Some(count)
}

#[cfg(windows)]
fn read_gpu_from_registry() -> (Option<String>, Option<String>, Option<String>, Option<u64>) {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let class_path = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}";
    let Ok(class_key) = hklm.open_subkey(class_path) else {
        return (None, None, None, None);
    };

    for sub in ["0000", "0001", "0002"] {
        let Ok(gpu_key) = class_key.open_subkey(sub) else {
            continue;
        };
        let Ok(desc) = gpu_key.get_value::<String, _>("DriverDesc") else {
            continue;
        };
        let provider = gpu_key.get_value::<String, _>("ProviderName").ok();
        let vram = gpu_key
            .get_value::<u64, _>("HardwareInformation.qwMemorySize")
            .ok()
            .or_else(|| {
                gpu_key
                    .get_value::<u32, _>("HardwareInformation.MemorySize")
                    .ok()
                    .map(|v| v as u64)
            });

        let lower = desc.to_lowercase();
        let gpu_type = if lower.contains("nvidia")
            || lower.contains("rtx")
            || lower.contains("gtx")
            || lower.contains("rx ")
        {
            Some("Dedicated / Discrete".to_string())
        } else if lower.contains("radeon(tm)")
            || lower.contains("radeon ")
            || lower.contains("intel")
            || lower.contains("uhd")
            || lower.contains("iris")
        {
            Some("Integrated / APU".to_string())
        } else {
            None
        };

        return (Some(desc), provider, gpu_type, vram);
    }

    (None, None, None, None)
}

fn detect_static_specs() -> StaticHardwareSpecs {
    #[cfg(windows)]
    {
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        let computer_name = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "Windows-PC".into());

        let (os_name, os_version) = if let Ok(nt) =
            hklm.open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion")
        {
            let prod = nt
                .get_value::<String, _>("ProductName")
                .unwrap_or_else(|_| "Windows".into());
            let disp = nt.get_value::<String, _>("DisplayVersion").unwrap_or_default();
            let build = nt
                .get_value::<String, _>("CurrentBuildNumber")
                .unwrap_or_default();
            let build_num: u32 = build.parse().unwrap_or(0);
            let normalized_name = if build_num >= 22000 && prod.contains("10") {
                prod.replace("10", "11")
            } else {
                prod
            };
            let ver = if disp.is_empty() {
                format!("Build {build}")
            } else {
                format!("{disp} (Build {build})")
            };
            (normalized_name, ver)
        } else {
            ("Windows".into(), std::env::consts::OS.into())
        };

        let (cpu_model, cpu_manufacturer, cpu_max_mhz) = if let Ok(cpu_key) =
            hklm.open_subkey(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
        {
            let name = cpu_key
                .get_value::<String, _>("ProcessorNameString")
                .unwrap_or_else(|_| "Unknown Processor".into())
                .trim()
                .to_string();
            let vendor = cpu_key
                .get_value::<String, _>("VendorIdentifier")
                .unwrap_or_else(|_| "Unknown".into())
                .trim()
                .to_string();
            let mhz = cpu_key.get_value::<u32, _>("~MHz").ok();
            (name, vendor, mhz)
        } else {
            ("Unknown Processor".into(), "Unknown".into(), None)
        };

        let mut sys_info = SYSTEM_INFO::default();
        unsafe {
            GetSystemInfo(&mut sys_info);
        }
        let logical_processors = sys_info.dwNumberOfProcessors.max(1);
        let physical_cores = count_physical_cores();

        let (gpu_name, gpu_manufacturer, gpu_type, gpu_vram_bytes) = read_gpu_from_registry();

        let mut mem = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        let total_ram_bytes = if unsafe { GlobalMemoryStatusEx(&mut mem) }.is_ok() {
            mem.ullTotalPhys
        } else {
            0
        };

        StaticHardwareSpecs {
            computer_name,
            os_name,
            os_version,
            cpu_manufacturer,
            cpu_model,
            cpu_arch: std::env::consts::ARCH.to_string(),
            physical_cores,
            logical_processors,
            cpu_max_mhz,
            gpu_name,
            gpu_manufacturer,
            gpu_type,
            gpu_vram_bytes,
            total_ram_bytes,
        }
    }

    #[cfg(not(windows))]
    {
        StaticHardwareSpecs {
            computer_name: "Host".into(),
            os_name: std::env::consts::OS.into(),
            os_version: "".into(),
            cpu_manufacturer: "Unknown".into(),
            cpu_model: "Unknown".into(),
            cpu_arch: std::env::consts::ARCH.into(),
            physical_cores: None,
            logical_processors: 1,
            cpu_max_mhz: None,
            gpu_name: None,
            gpu_manufacturer: None,
            gpu_type: None,
            gpu_vram_bytes: None,
            total_ram_bytes: 0,
        }
    }
}

#[tauri::command]
pub fn get_hardware_specs() -> StaticHardwareSpecs {
    CACHED_SPECS.get_or_init(detect_static_specs).clone()
}

#[cfg(windows)]
fn filetime_to_u64(ft: FILETIME) -> u64 {
    ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
}

#[cfg(windows)]
fn read_drives() -> Vec<DriveInfo> {
    let mut buf = [0u16; 256];
    let len = unsafe { GetLogicalDriveStringsW(Some(&mut buf)) };
    if len == 0 {
        return Vec::new();
    }

    let mut drives = Vec::new();
    let slice = &buf[..len as usize];
    for part in slice.split(|&c| c == 0) {
        if part.is_empty() {
            continue;
        }
        let mut wide: Vec<u16> = part.to_vec();
        wide.push(0);
        let drive_type = unsafe { GetDriveTypeW(PCWSTR(wide.as_ptr())) };
        // 3 == DRIVE_FIXED
        if drive_type != 3 {
            continue;
        }

        let mount = String::from_utf16_lossy(part);
        let mut vol_buf = [0u16; 128];
        let _ = unsafe {
            GetVolumeInformationW(
                PCWSTR(wide.as_ptr()),
                Some(&mut vol_buf),
                None,
                None,
                None,
                None,
            )
        };
        let label_end = vol_buf.iter().position(|&c| c == 0).unwrap_or(0);
        let label = if label_end > 0 {
            String::from_utf16_lossy(&vol_buf[..label_end])
        } else {
            "Local Disk".to_string()
        };

        let mut free_avail = 0u64;
        let mut total = 0u64;
        let mut total_free = 0u64;
        if unsafe {
            GetDiskFreeSpaceExW(
                PCWSTR(wide.as_ptr()),
                Some(&mut free_avail),
                Some(&mut total),
                Some(&mut total_free),
            )
        }
        .is_ok()
            && total > 0
        {
            let used = total.saturating_sub(total_free);
            let used_percent = ((used as f64 / total as f64) * 100.0) as f32;
            drives.push(DriveInfo {
                mount,
                label,
                total_bytes: total,
                used_bytes: used,
                free_bytes: total_free,
                used_percent,
            });
        }
    }

    drives
}

#[cfg(windows)]
fn read_battery() -> BatteryInfo {
    let mut status = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut status) }.is_err() {
        return BatteryInfo {
            present: false,
            percent: None,
            charging: false,
            power_source: "Unknown".into(),
            remaining_seconds: None,
        };
    }

    // BatteryFlag 128 == No system battery (Desktop)
    let no_battery = (status.BatteryFlag & 128) != 0 || status.BatteryLifePercent == 255;
    if no_battery {
        return BatteryInfo {
            present: false,
            percent: None,
            charging: false,
            power_source: "AC Power".into(),
            remaining_seconds: None,
        };
    }

    let charging = (status.BatteryFlag & 8) != 0 || status.ACLineStatus == 1;
    let power_source = if status.ACLineStatus == 1 {
        "AC Power".to_string()
    } else {
        "Battery".to_string()
    };
    let remaining_seconds = if status.BatteryLifeTime != u32::MAX {
        Some(status.BatteryLifeTime)
    } else {
        None
    };

    BatteryInfo {
        present: true,
        percent: Some(status.BatteryLifePercent.min(100)),
        charging,
        power_source,
        remaining_seconds,
    }
}

#[cfg(windows)]
fn read_network(state: &SysMonState) -> NetworkInfo {
    let mut table_ptr: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
    if unsafe { GetIfTable2(&mut table_ptr) }.is_err() || table_ptr.is_null() {
        return NetworkInfo {
            connected: false,
            connection_type: "Unavailable".into(),
            download_bps: 0,
            upload_bps: 0,
            total_rx_bytes: 0,
            total_tx_bytes: 0,
        };
    }

    let mut total_rx = 0u64;
    let mut total_tx = 0u64;
    let mut connected = false;
    let mut conn_type = "Disconnected".to_string();

    unsafe {
        let table = &*table_ptr;
        let rows = std::slice::from_raw_parts(table.Table.as_ptr(), table.NumEntries as usize);
        for row in rows {
            // Skip software loopback (24) & tunnel (131)
            if row.Type == 24 || row.Type == 131 {
                continue;
            }
            if row.OperStatus == IfOperStatusUp && row.MediaConnectState.0 == 1 {
                connected = true;
                if row.Type == 71 {
                    conn_type = "Wi-Fi".to_string();
                } else if row.Type == 6 && conn_type != "Wi-Fi" {
                    conn_type = "Ethernet".to_string();
                } else if conn_type == "Disconnected" {
                    conn_type = "Active".to_string();
                }
                total_rx = total_rx.saturating_add(row.InOctets);
                total_tx = total_tx.saturating_add(row.OutOctets);
            }
        }
        FreeMibTable(table_ptr as *const _);
    }

    let now = Instant::now();
    let (mut dl_bps, mut ul_bps) = (0u64, 0u64);
    if let Ok(mut prev_guard) = state.prev_net.lock() {
        if let Some((prev_t, prev_rx, prev_tx)) = *prev_guard {
            let secs = now.duration_since(prev_t).as_secs_f64();
            if secs > 0.1 {
                dl_bps = ((total_rx.saturating_sub(prev_rx)) as f64 / secs) as u64;
                ul_bps = ((total_tx.saturating_sub(prev_tx)) as f64 / secs) as u64;
            }
        }
        *prev_guard = Some((now, total_rx, total_tx));
    }

    NetworkInfo {
        connected,
        connection_type: conn_type,
        download_bps: dl_bps,
        upload_bps: ul_bps,
        total_rx_bytes: total_rx,
        total_tx_bytes: total_tx,
    }
}

#[tauri::command]
pub fn get_live_system_metrics(
    app: AppHandle,
    state: tauri::State<'_, SysMonState>,
) -> LiveSystemMetrics {
    #[cfg(windows)]
    {
        let mut cpu_percent: f32 = 0.0;
        let mut idle = FILETIME::default();
        let mut kernel = FILETIME::default();
        let mut user = FILETIME::default();

        if unsafe { GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)) }.is_ok() {
            let idle_u = filetime_to_u64(idle);
            let kernel_u = filetime_to_u64(kernel);
            let user_u = filetime_to_u64(user);

            if let (Ok(mut p_idle), Ok(mut p_kern), Ok(mut p_user)) = (
                state.prev_idle.lock(),
                state.prev_kernel.lock(),
                state.prev_user.lock(),
            ) {
                if *p_kern > 0 || *p_user > 0 {
                    let idle_diff = idle_u.saturating_sub(*p_idle);
                    let total_diff = kernel_u
                        .saturating_sub(*p_kern)
                        .saturating_add(user_u.saturating_sub(*p_user));
                    if total_diff > 0 {
                        let busy = total_diff.saturating_sub(idle_diff);
                        cpu_percent = ((busy as f64 / total_diff as f64) * 100.0).min(100.0) as f32;
                    }
                }
                *p_idle = idle_u;
                *p_kern = kernel_u;
                *p_user = user_u;
            }
        }

        let mut mem = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        let (ram_total, ram_avail, ram_pct, swap_total, swap_used) =
            if unsafe { GlobalMemoryStatusEx(&mut mem) }.is_ok() {
                let st = mem.ullTotalPageFile;
                let su = mem.ullTotalPageFile.saturating_sub(mem.ullAvailPageFile);
                (
                    mem.ullTotalPhys,
                    mem.ullAvailPhys,
                    mem.dwMemoryLoad.min(100) as f32,
                    st,
                    su,
                )
            } else {
                (0, 0, 0.0, 0, 0)
            };

        let ram_used = ram_total.saturating_sub(ram_avail);
        let memory_pressure = if ram_pct >= 88.0 {
            "High".to_string()
        } else if ram_pct >= 72.0 {
            "Moderate".to_string()
        } else {
            "Normal".to_string()
        };

        let pressure_warning = if ram_pct >= 88.0 {
            Some(format!("High RAM pressure ({ram_pct:.0}%) — adaptive throttling active"))
        } else if cpu_percent >= 85.0 {
            Some(format!("High CPU load ({cpu_percent:.0}%) — reducing background polling"))
        } else {
            None
        };

        let uptime_seconds = unsafe { GetTickCount64() } / 1000;
        let drives = read_drives();
        let battery = read_battery();
        let network = read_network(&state);

        let active_dexos_windows = app
            .webview_windows()
            .values()
            .filter(|w| w.is_visible().unwrap_or(false))
            .count();

        LiveSystemMetrics {
            uptime_seconds,
            cpu_percent,
            ram_total_bytes: ram_total,
            ram_used_bytes: ram_used,
            ram_available_bytes: ram_avail,
            ram_percent: ram_pct,
            swap_total_bytes: swap_total,
            swap_used_bytes: swap_used,
            memory_pressure,
            drives,
            battery,
            network,
            active_dexos_windows,
            managed_services: 3, // Island watcher, Dock watcher, Explorer animator
            pressure_warning,
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (app, state);
        LiveSystemMetrics {
            uptime_seconds: 0,
            cpu_percent: 0.0,
            ram_total_bytes: 0,
            ram_used_bytes: 0,
            ram_available_bytes: 0,
            ram_percent: 0.0,
            swap_total_bytes: 0,
            swap_used_bytes: 0,
            memory_pressure: "Normal".into(),
            drives: Vec::new(),
            battery: BatteryInfo {
                present: false,
                percent: None,
                charging: false,
                power_source: "Unknown".into(),
                remaining_seconds: None,
            },
            network: NetworkInfo {
                connected: false,
                connection_type: "Unknown".into(),
                download_bps: 0,
                upload_bps: 0,
                total_rx_bytes: 0,
                total_tx_bytes: 0,
            },
            active_dexos_windows: 1,
            managed_services: 0,
            pressure_warning: None,
        }
    }
}

#[tauri::command]
pub fn get_performance_config(state: tauri::State<'_, SysMonState>) -> PerformanceConfig {
    state
        .perf_config
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn set_performance_config(
    app: AppHandle,
    state: tauri::State<'_, SysMonState>,
    config: PerformanceConfig,
) -> PerformanceConfig {
    let normalized = match config.mode {
        PerformanceMode::Balanced => PerformanceConfig {
            mode: PerformanceMode::Balanced,
            poll_interval_ms: 1500,
            reduced_blur: false,
            animations_enabled: true,
        },
        PerformanceMode::Performance => PerformanceConfig {
            mode: PerformanceMode::Performance,
            poll_interval_ms: 1200,
            reduced_blur: true,
            animations_enabled: true,
        },
        PerformanceMode::PowerSaving => PerformanceConfig {
            mode: PerformanceMode::PowerSaving,
            poll_interval_ms: 3500,
            reduced_blur: true,
            animations_enabled: false,
        },
        PerformanceMode::Custom => PerformanceConfig {
            mode: PerformanceMode::Custom,
            poll_interval_ms: config.poll_interval_ms.clamp(1000, 5000),
            reduced_blur: config.reduced_blur,
            animations_enabled: config.animations_enabled,
        },
    };

    if let Ok(mut guard) = state.perf_config.lock() {
        *guard = normalized.clone();
    }

    let _ = app.emit("perf-config-changed", &normalized);
    normalized
}
