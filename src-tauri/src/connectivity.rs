use serde::Serialize;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    pub signal: String,
    pub security: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WifiStatus {
    pub supported: bool,
    pub enabled: bool,
    pub connected: bool,
    pub ssid: Option<String>,
    pub signal: Option<String>,
    pub networks: Vec<WifiNetwork>,
    pub note: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothDeviceInfo {
    pub name: String,
    pub status: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothStatus {
    pub supported: bool,
    pub enabled: bool,
    pub devices: Vec<BluetoothDeviceInfo>,
    pub note: Option<String>,
}

#[tauri::command]
pub fn get_wifi_status() -> WifiStatus {
    #[cfg(windows)]
    {
        let iface_out = std::process::Command::new("netsh")
            .args(["wlan", "show", "interfaces"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        let Ok(out) = iface_out else {
            return WifiStatus {
                supported: false,
                enabled: false,
                connected: false,
                ssid: None,
                signal: None,
                networks: vec![],
                note: Some("Unable to query Windows WLAN service.".into()),
            };
        };

        let text = String::from_utf8_lossy(&out.stdout);
        let lower = text.to_lowercase();
        if lower.contains("no wireless interface") || lower.contains("not running") {
            return WifiStatus {
                supported: false,
                enabled: false,
                connected: false,
                ssid: None,
                signal: None,
                networks: vec![],
                note: Some("No Wi-Fi adapter detected on this PC.".into()),
            };
        }

        let mut connected = false;
        let mut ssid: Option<String> = None;
        let mut signal: Option<String> = None;
        let mut radio_off = false;

        for line in text.lines() {
            let trimmed = line.trim();
            if let Some((k, v)) = trimmed.split_once(':') {
                let key = k.trim().to_lowercase();
                let val = v.trim().to_string();
                if key == "state" {
                    connected = val.eq_ignore_ascii_case("connected");
                } else if key == "ssid" && !val.is_empty() {
                    ssid = Some(val);
                } else if key == "signal" && !val.is_empty() {
                    signal = Some(val);
                } else if key.contains("radio status") && val.to_lowercase().contains("off") {
                    radio_off = true;
                }
            }
        }

        let mut networks: Vec<WifiNetwork> = Vec::new();
        if let Ok(net_out) = std::process::Command::new("netsh")
            .args(["wlan", "show", "networks", "mode=bssid"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let net_text = String::from_utf8_lossy(&net_out.stdout);
            let mut cur_ssid = String::new();
            let mut cur_auth = String::from("Secured");
            let mut cur_sig = String::new();

            for line in net_text.lines() {
                let trimmed = line.trim();
                if let Some((k, v)) = trimmed.split_once(':') {
                    let key = k.trim().to_lowercase();
                    let val = v.trim().to_string();
                    if key.starts_with("ssid ") {
                        if !cur_ssid.is_empty() {
                            networks.push(WifiNetwork {
                                ssid: cur_ssid.clone(),
                                signal: if cur_sig.is_empty() { "—".into() } else { cur_sig.clone() },
                                security: cur_auth.clone(),
                            });
                        }
                        cur_ssid = val;
                        cur_auth = "Secured".into();
                        cur_sig.clear();
                    } else if key == "authentication" {
                        cur_auth = val;
                    } else if key == "signal" && cur_sig.is_empty() {
                        cur_sig = val;
                    }
                }
            }
            if !cur_ssid.is_empty() {
                networks.push(WifiNetwork {
                    ssid: cur_ssid,
                    signal: if cur_sig.is_empty() { "—".into() } else { cur_sig },
                    security: cur_auth,
                });
            }
        }

        WifiStatus {
            supported: true,
            enabled: !radio_off,
            connected,
            ssid,
            signal,
            networks: networks.into_iter().take(10).collect(),
            note: if radio_off {
                Some("Wi-Fi radio is turned off in Windows.".into())
            } else {
                None
            },
        }
    }

    #[cfg(not(windows))]
    WifiStatus {
        supported: false,
        enabled: false,
        connected: false,
        ssid: None,
        signal: None,
        networks: vec![],
        note: Some("Wi-Fi hardware status is not available on this platform.".into()),
    }
}

#[tauri::command]
pub fn get_bluetooth_status() -> BluetoothStatus {
    #[cfg(windows)]
    {
        let out = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "Get-PnpDevice -Class Bluetooth | Select-Object -First 12 FriendlyName, Status | ConvertTo-Json -Compress",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        let Ok(res) = out else {
            return BluetoothStatus {
                supported: false,
                enabled: false,
                devices: vec![],
                note: Some("Unable to query Windows Bluetooth devices.".into()),
            };
        };

        let raw = String::from_utf8_lossy(&res.stdout).trim().to_string();
        if raw.is_empty() {
            return BluetoothStatus {
                supported: false,
                enabled: false,
                devices: vec![],
                note: Some("No Bluetooth adapter detected.".into()),
            };
        }

        let mut devices: Vec<BluetoothDeviceInfo> = Vec::new();
        let mut any_ok = false;

        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            let items = if let Some(arr) = val.as_array() {
                arr.clone()
            } else {
                vec![val]
            };
            for item in items {
                let name = item
                    .get("FriendlyName")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let status = item
                    .get("Status")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown")
                    .trim()
                    .to_string();
                if status.eq_ignore_ascii_case("OK") {
                    any_ok = true;
                }
                if !name.is_empty()
                    && !name.to_lowercase().contains("enumerator")
                    && !name.to_lowercase().contains("protocol")
                {
                    devices.push(BluetoothDeviceInfo { name, status });
                }
            }
        }

        BluetoothStatus {
            supported: true,
            enabled: any_ok,
            devices,
            note: Some("Use Windows Bluetooth Settings to pair or toggle hardware radio.".into()),
        }
    }

    #[cfg(not(windows))]
    BluetoothStatus {
        supported: false,
        enabled: false,
        devices: vec![],
        note: Some("Bluetooth hardware control is not available on this platform.".into()),
    }
}
