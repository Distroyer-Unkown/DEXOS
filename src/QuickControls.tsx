import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  BatteryCharging,
  Bluetooth,
  BluetoothOff,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";

interface WifiNetwork {
  ssid: string;
  signal: string;
  security: string;
}

interface WifiStatus {
  supported: boolean;
  enabled: boolean;
  connected: boolean;
  ssid: string | null;
  signal: string | null;
  networks: WifiNetwork[];
  note: string | null;
}

interface BluetoothDeviceInfo {
  name: string;
  status: string;
}

interface BluetoothStatus {
  supported: boolean;
  enabled: boolean;
  devices: BluetoothDeviceInfo[];
  note: string | null;
}

interface BatteryMetrics {
  battery: {
    has_battery: boolean;
    percent: number | null;
    charging: boolean;
  };
}

export default function QuickControls() {
  const [now, setNow] = useState(() => new Date());
  const [battery, setBattery] = useState<BatteryMetrics["battery"] | null>(null);
  const [wifi, setWifi] = useState<WifiStatus | null>(null);
  const [bt, setBt] = useState<BluetoothStatus | null>(null);
  const [openPanel, setOpenPanel] = useState<"wifi" | "bluetooth" | null>(null);
  const [loading, setLoading] = useState(false);
  const [webBtResult, setWebBtResult] = useState<string | null>(null);

  const refreshConnectivity = useCallback(() => {
    setLoading(true);
    Promise.all([
      invoke<WifiStatus>("get_wifi_status")
        .then(setWifi)
        .catch(() =>
          setWifi({
            supported: false,
            enabled: navigator.onLine,
            connected: navigator.onLine,
            ssid: null,
            signal: null,
            networks: [],
            note: "Browser environment cannot directly scan Wi-Fi networks.",
          })
        ),
      invoke<BluetoothStatus>("get_bluetooth_status")
        .then(setBt)
        .catch(() =>
          setBt({
            supported: "bluetooth" in navigator,
            enabled: false,
            devices: [],
            note: "Use Web Bluetooth scan or Windows Bluetooth Settings.",
          })
        ),
    ]).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refreshConnectivity();
    invoke<BatteryMetrics>("get_live_system_metrics")
      .then((m) => setBattery(m.battery))
      .catch(() => {});

    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, [refreshConnectivity]);

  const timeStr = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const dateStr = now.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "2-digit",
  });

  const handleWebBluetoothScan = async () => {
    const nav = navigator as Navigator & {
      bluetooth?: { requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{ name?: string }> };
    };
    if (!nav.bluetooth) {
      setWebBtResult("Web Bluetooth API is not available in this webview.");
      return;
    }
    try {
      const dev = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      setWebBtResult(`Selected device: ${dev.name || "Unnamed Bluetooth Device"}`);
    } catch (err) {
      setWebBtResult(err instanceof Error ? err.message : "Bluetooth scan cancelled.");
    }
  };

  const wifiActive = Boolean(wifi?.supported && wifi.enabled && wifi.connected);
  const btActive = Boolean(bt?.supported && bt.enabled);

  return (
    <section className="quick-panel-shell">
      {/* Top Status Row */}
      <div className="quick-panel-topbar">
        <div className="quick-clock">
          <span className="quick-time">{timeStr}</span>
          <span className="quick-date">{dateStr}</span>
        </div>
        {battery?.has_battery && battery.percent !== null && (
          <div className="quick-battery">
            {battery.charging && <BatteryCharging size={14} className="quick-bat-bolt" />}
            <span>{battery.percent}%</span>
            <div className="quick-bat-pill">
              <div
                className="quick-bat-fill"
                style={{ width: `${battery.percent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Equal-Width Wi-Fi & Bluetooth Navigation Tiles */}
      <div className="quick-tiles-grid">
        <button
          type="button"
          className={`quick-nav-tile ${wifiActive ? "is-active" : ""} ${
            openPanel === "wifi" ? "is-open" : ""
          }`}
          onClick={() => setOpenPanel((p) => (p === "wifi" ? null : "wifi"))}
        >
          <div className="quick-tile-top">
            <span className={`quick-tile-icon ${wifiActive ? "on" : ""}`}>
              {wifiActive ? <Wifi size={18} /> : <WifiOff size={18} />}
            </span>
            <span className={`quick-tile-pill ${wifiActive ? "on" : ""}`}>
              {wifiActive ? "On" : wifi?.supported === false ? "N/A" : "Off"}
            </span>
          </div>
          <div className="quick-tile-bottom">
            <div>
              <div className="quick-tile-title">Wi-Fi</div>
              <div className="quick-tile-sub">
                {wifi === null
                  ? "Checking..."
                  : !wifi.supported
                  ? "Unavailable"
                  : wifi.connected
                  ? wifi.ssid || "Connected"
                  : wifi.enabled
                  ? "Disconnected"
                  : "Off"}
              </div>
            </div>
            <ChevronRight size={15} className="quick-tile-chev" />
          </div>
        </button>

        <button
          type="button"
          className={`quick-nav-tile ${btActive ? "is-active" : ""} ${
            openPanel === "bluetooth" ? "is-open" : ""
          }`}
          onClick={() =>
            setOpenPanel((p) => (p === "bluetooth" ? null : "bluetooth"))
          }
        >
          <div className="quick-tile-top">
            <span className={`quick-tile-icon ${btActive ? "on" : ""}`}>
              {btActive ? <Bluetooth size={18} /> : <BluetoothOff size={18} />}
            </span>
            <span className={`quick-tile-pill ${btActive ? "on" : ""}`}>
              {btActive ? "On" : bt?.supported === false ? "N/A" : "Off"}
            </span>
          </div>
          <div className="quick-tile-bottom">
            <div>
              <div className="quick-tile-title">Bluetooth</div>
              <div className="quick-tile-sub">
                {bt === null
                  ? "Checking..."
                  : !bt.supported
                  ? "Unavailable"
                  : bt.enabled
                  ? `${bt.devices.length} device${bt.devices.length === 1 ? "" : "s"}`
                  : "Off"}
              </div>
            </div>
            <ChevronRight size={15} className="quick-tile-chev" />
          </div>
        </button>
      </div>

      {/* Dedicated Wi-Fi Panel */}
      {openPanel === "wifi" && (
        <div className="quick-popover-panel">
          <div className="quick-popover-head">
            <div className="quick-popover-title">
              <Wifi size={15} />
              <span>Wi-Fi Networks</span>
            </div>
            <div className="quick-popover-actions">
              <button
                type="button"
                className="dock-icon-action"
                onClick={refreshConnectivity}
                title="Refresh"
              >
                <RefreshCw size={13} className={loading ? "spin" : ""} />
              </button>
              <button
                type="button"
                className="dock-icon-action"
                onClick={() => setOpenPanel(null)}
                title="Close"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="quick-status-banner">
            <span>
              Status:{" "}
              <strong>
                {!wifi?.supported
                  ? "Unavailable"
                  : wifi.connected
                  ? `Connected to ${wifi.ssid ?? "Wi-Fi"}${
                      wifi.signal ? ` (${wifi.signal})` : ""
                    }`
                  : "Disconnected"}
              </strong>
            </span>
            <button
              type="button"
              className="dock-small-btn"
              onClick={() =>
                invoke("launch_app", { target: "ms-settings:network-wifi" }).catch(
                  () => {}
                )
              }
            >
              <ExternalLink size={11} /> Network Settings
            </button>
          </div>

          {wifi?.note && <p className="quick-honest-note">{wifi.note}</p>}

          {wifi?.networks && wifi.networks.length > 0 ? (
            <div className="quick-list">
              {wifi.networks.map((net, i) => {
                const isCurrent = wifi.connected && wifi.ssid === net.ssid;
                return (
                  <div key={`${net.ssid}-${i}`} className="quick-list-row">
                    <div>
                      <span className="quick-row-name">{net.ssid}</span>
                      <span className="quick-row-sub">
                        {net.security} • Signal {net.signal}
                      </span>
                    </div>
                    <span
                      className={`dock-status-tag ${
                        isCurrent ? "tag-running" : "tag-unpinned"
                      }`}
                    >
                      {isCurrent ? "Connected" : "Available"}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="quick-honest-note">
              No wireless networks returned by the host adapter.
            </p>
          )}
        </div>
      )}

      {/* Dedicated Bluetooth Panel */}
      {openPanel === "bluetooth" && (
        <div className="quick-popover-panel">
          <div className="quick-popover-head">
            <div className="quick-popover-title">
              <Bluetooth size={15} />
              <span>Bluetooth Devices</span>
            </div>
            <div className="quick-popover-actions">
              <button
                type="button"
                className="dock-icon-action"
                onClick={refreshConnectivity}
                title="Refresh"
              >
                <RefreshCw size={13} className={loading ? "spin" : ""} />
              </button>
              <button
                type="button"
                className="dock-icon-action"
                onClick={() => setOpenPanel(null)}
                title="Close"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="quick-status-banner">
            <span>
              Adapter:{" "}
              <strong>
                {!bt?.supported
                  ? "Unavailable"
                  : bt.enabled
                  ? "Active"
                  : "Inactive"}
              </strong>
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              {"bluetooth" in navigator && (
                <button
                  type="button"
                  className="dock-small-btn"
                  onClick={handleWebBluetoothScan}
                >
                  Scan (Web BT)
                </button>
              )}
              <button
                type="button"
                className="dock-small-btn"
                onClick={() =>
                  invoke("launch_app", { target: "ms-settings:bluetooth" }).catch(
                    () => {}
                  )
                }
              >
                <ExternalLink size={11} /> Bluetooth Settings
              </button>
            </div>
          </div>

          {webBtResult && <p className="quick-honest-note">{webBtResult}</p>}
          {bt?.note && <p className="quick-honest-note">{bt.note}</p>}

          {bt?.devices && bt.devices.length > 0 ? (
            <div className="quick-list">
              {bt.devices.map((dev, i) => (
                <div key={`${dev.name}-${i}`} className="quick-list-row">
                  <span className="quick-row-name">{dev.name}</span>
                  <span
                    className={`dock-status-tag ${
                      dev.status.toLowerCase() === "ok"
                        ? "tag-running"
                        : "tag-unpinned"
                    }`}
                  >
                    {dev.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="quick-honest-note">
              No paired Bluetooth devices reported.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
