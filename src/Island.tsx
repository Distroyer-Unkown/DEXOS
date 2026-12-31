import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Bluetooth,
  BluetoothOff,
  ChevronRight,
  Cpu,
  ExternalLink,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Wifi,
  WifiOff,
} from "lucide-react";
import "./island.css";

interface WifiStatus {
  supported: boolean;
  enabled: boolean;
  connected: boolean;
  ssid: string | null;
  signal: string | null;
  networks: { ssid: string; signal: string; security: string }[];
  note: string | null;
}

interface BluetoothStatus {
  supported: boolean;
  enabled: boolean;
  devices: { name: string; status: string }[];
  note: string | null;
}

interface MediaStatus {
  has_session: boolean;
  title: string;
  artist: string;
  is_playing: boolean;
}

interface QuickTelemetry {
  cpu_percent: number;
  ram_percent: number;
}

function PrevIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="4" y="5" width="2.6" height="14" rx="1.3" />
      <path d="M18.6 5.6a1.2 1.2 0 0 0-1.26-.08l-8.5 5.3a1.4 1.4 0 0 0 0 2.36l8.5 5.3A1.2 1.2 0 0 0 19.2 17.4V6.6a1.2 1.2 0 0 0-.6-1Z" />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="17.4" y="5" width="2.6" height="14" rx="1.3" />
      <path d="M5.4 5.6a1.2 1.2 0 0 1 1.26-.08l8.5 5.3a1.4 1.4 0 0 1 0 2.36l-8.5 5.3A1.2 1.2 0 0 1 4.8 17.4V6.6a1.2 1.2 0 0 1 .6-1Z" />
    </svg>
  );
}

function PlayFilledIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7.5 5.2a1.3 1.3 0 0 1 1.98-1.1l10.2 6.4a1.75 1.75 0 0 1 0 2.96l-10.2 6.4A1.3 1.3 0 0 1 7.5 18.8V5.2Z" />
    </svg>
  );
}

function PauseFilledIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="4.5" width="4.4" height="15" rx="1.8" />
      <rect x="13.6" y="4.5" width="4.4" height="15" rx="1.8" />
    </svg>
  );
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function Island() {
  const [expanded, setExpanded] = useState(false);
  const [clock, setClock] = useState(() => formatClock(new Date()));
  const [media, setMedia] = useState<MediaStatus>({
    has_session: false,
    title: "",
    artist: "",
    is_playing: false,
  });
  const [telemetry, setTelemetry] = useState<QuickTelemetry>({
    cpu_percent: 0,
    ram_percent: 0,
  });
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [wifi, setWifi] = useState<WifiStatus | null>(null);
  const [bt, setBt] = useState<BluetoothStatus | null>(null);
  const [openConn, setOpenConn] = useState<"wifi" | "bluetooth" | null>(null);
  const [webBtMsg, setWebBtMsg] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.add("island-mode");
    return () => document.body.classList.remove("island-mode");
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<boolean>("island-expand", (event) => {
      setExpanded(event.payload);
      if (!event.payload) {
        setOpenConn(null);
      } else {
        invoke<WifiStatus>("get_wifi_status").then(setWifi).catch(() => {});
        invoke<BluetoothStatus>("get_bluetooth_status").then(setBt).catch(() => {});
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatClock(new Date()));
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const poll = () => {
      invoke<MediaStatus>("get_media_status")
        .then(setMedia)
        .catch(() => {});
      invoke<QuickTelemetry>("get_quick_telemetry")
        .then(setTelemetry)
        .catch(() => {});
    };
    poll();
    // Poll every 2s only when expanded; slow to 6s when tucked away to save CPU
    const id = window.setInterval(poll, expanded ? 2000 : 6000);
    return () => window.clearInterval(id);
  }, [expanded]);

  useEffect(() => {
    if (!timerRunning || timerSeconds <= 0) {
      if (timerSeconds === 0 && timerRunning) {
        setTimerRunning(false);
      }
      return;
    }
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerSeconds]);

  const handleMedia = (action: "toggle" | "next" | "prev") => {
    invoke<boolean>("media_control", { action })
      .then(() => invoke<MediaStatus>("get_media_status").then(setMedia))
      .catch(() => {});
  };

  const startPresetTimer = (minutes: number) => {
    setTimerSeconds(minutes * 60);
    setTimerRunning(true);
  };

  const hasAlert = media.is_playing || timerRunning;
  const wifiOn = Boolean(wifi?.supported && wifi.enabled && wifi.connected);
  const btOn = Boolean(bt?.supported && bt.enabled);

  const handleWebBtScan = async () => {
    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{ name?: string }>;
      };
    };
    if (!nav.bluetooth) {
      setWebBtMsg("Web Bluetooth API unavailable here.");
      return;
    }
    try {
      const dev = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      setWebBtMsg(`Selected: ${dev.name || "Bluetooth Device"}`);
    } catch (err) {
      setWebBtMsg(err instanceof Error ? err.message : "Scan cancelled.");
    }
  };

  return (
    <div className={`island-root ${expanded ? "is-expanded" : "is-hidden"}`}>
      <div className="island-pill">
        <div className="island-compact-row">
          <div className="island-left">
            <span className={`island-dot ${hasAlert ? "active" : ""}`} />
            <span className="island-clock">{clock}</span>
          </div>

          <div className="island-right">
            {timerSeconds > 0 ? (
              <span className="island-chip timer-chip">
                <Timer size={11} />
                {formatTimer(timerSeconds)}
              </span>
            ) : media.is_playing ? (
              <span className="island-eq" aria-label="Playing">
                <i />
                <i />
                <i />
              </span>
            ) : (
              <span className="island-chip">{telemetry.cpu_percent}% CPU</span>
            )}
          </div>
        </div>

        <div className="island-body">
          {/* Connectivity: Wi-Fi & Bluetooth */}
          <div className="island-conn-row">
            <button
              type="button"
              className={`island-conn-tile ${wifiOn ? "is-on" : ""} ${
                openConn === "wifi" ? "is-selected" : ""
              }`}
              onClick={() =>
                setOpenConn((c) => (c === "wifi" ? null : "wifi"))
              }
            >
              <span className={`conn-ico ${wifiOn ? "on" : ""}`}>
                {wifiOn ? <Wifi size={14} /> : <WifiOff size={14} />}
              </span>
              <span className="conn-text">
                <strong>Wi-Fi</strong>
                <small>
                  {wifi === null
                    ? "Checking..."
                    : !wifi.supported
                    ? "Unavailable"
                    : wifi.connected
                    ? wifi.ssid || "Connected"
                    : "Disconnected"}
                </small>
              </span>
              <ChevronRight size={13} className="conn-chev" />
            </button>

            <button
              type="button"
              className={`island-conn-tile ${btOn ? "is-on" : ""} ${
                openConn === "bluetooth" ? "is-selected" : ""
              }`}
              onClick={() =>
                setOpenConn((c) => (c === "bluetooth" ? null : "bluetooth"))
              }
            >
              <span className={`conn-ico ${btOn ? "on" : ""}`}>
                {btOn ? <Bluetooth size={14} /> : <BluetoothOff size={14} />}
              </span>
              <span className="conn-text">
                <strong>Bluetooth</strong>
                <small>
                  {bt === null
                    ? "Checking..."
                    : !bt.supported
                    ? "Unavailable"
                    : bt.enabled
                    ? `${bt.devices.length} ready`
                    : "Off"}
                </small>
              </span>
              <ChevronRight size={13} className="conn-chev" />
            </button>
          </div>

          {openConn === "wifi" && (
            <div className="island-conn-details">
              <div className="conn-det-top">
                <span>
                  {!wifi?.supported
                    ? "Wi-Fi unavailable"
                    : wifi.connected
                    ? `${wifi.ssid ?? "Connected"}${
                        wifi.signal ? ` • ${wifi.signal}` : ""
                      }`
                    : "Not connected"}
                </span>
                <button
                  type="button"
                  className="mini-pill-btn"
                  onClick={() =>
                    invoke("launch_app", {
                      target: "ms-settings:network-wifi",
                    }).catch(() => {})
                  }
                >
                  Settings
                </button>
              </div>
              {wifi?.networks && wifi.networks.length > 0 ? (
                <div className="conn-det-list">
                  {wifi.networks.slice(0, 4).map((n, idx) => (
                    <div key={`${n.ssid}-${idx}`} className="conn-det-item">
                      <span>{n.ssid}</span>
                      <small>{n.signal}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="conn-det-note">
                  {wifi?.note || "No networks discovered."}
                </div>
              )}
            </div>
          )}

          {openConn === "bluetooth" && (
            <div className="island-conn-details">
              <div className="conn-det-top">
                <span>
                  {!bt?.supported
                    ? "Bluetooth unavailable"
                    : bt.enabled
                    ? "Bluetooth Active"
                    : "Bluetooth Off"}
                </span>
                <div style={{ display: "flex", gap: 4 }}>
                  {"bluetooth" in navigator && (
                    <button
                      type="button"
                      className="mini-pill-btn"
                      onClick={handleWebBtScan}
                    >
                      Scan
                    </button>
                  )}
                  <button
                    type="button"
                    className="mini-pill-btn"
                    onClick={() =>
                      invoke("launch_app", {
                        target: "ms-settings:bluetooth",
                      }).catch(() => {})
                    }
                  >
                    Settings
                  </button>
                </div>
              </div>
              {webBtMsg && <div className="conn-det-note">{webBtMsg}</div>}
              {bt?.devices && bt.devices.length > 0 ? (
                <div className="conn-det-list">
                  {bt.devices.slice(0, 4).map((d, idx) => (
                    <div key={`${d.name}-${idx}`} className="conn-det-item">
                      <span>{d.name}</span>
                      <small>{d.status}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="conn-det-note">
                  {bt?.note || "No paired devices reported."}
                </div>
              )}
            </div>
          )}

          <div className="island-media">
            <div className="island-media-meta">
              <div className={`island-media-icon ${media.is_playing ? "playing" : ""}`}>
                <Music2 size={16} />
              </div>
              <div className="island-media-text">
                <span className="media-title">
                  {media.has_session ? media.title : "No active media"}
                </span>
                <span className="media-artist">
                  {media.has_session && media.artist
                    ? media.artist
                    : "Play music or video to control"}
                </span>
              </div>
            </div>

            <div className="island-media-actions">
              <button
                type="button"
                className="transport-btn"
                onClick={() => handleMedia("prev")}
                title="Previous"
              >
                <PrevIcon />
              </button>
              <button
                type="button"
                className="transport-btn play-toggle-btn"
                onClick={() => handleMedia("toggle")}
                title={media.is_playing ? "Pause" : "Play"}
              >
                {media.is_playing ? <PauseFilledIcon /> : <PlayFilledIcon />}
              </button>
              <button
                type="button"
                className="transport-btn"
                onClick={() => handleMedia("next")}
                title="Next"
              >
                <NextIcon />
              </button>
            </div>
          </div>

          <div className="island-footer">
            <div className="island-timer-controls">
              <Timer size={12} className="muted-icon" />
              {[5, 15, 25].map((m) => (
                <button
                  key={m}
                  type="button"
                  className="mini-pill-btn"
                  onClick={() => startPresetTimer(m)}
                >
                  {m}m
                </button>
              ))}
              {timerSeconds > 0 && (
                <>
                  <button
                    type="button"
                    className="mini-pill-btn"
                    onClick={() => setTimerRunning((r) => !r)}
                    title={timerRunning ? "Pause timer" : "Resume timer"}
                  >
                    {timerRunning ? <Pause size={10} /> : <Play size={10} />}
                  </button>
                  <button
                    type="button"
                    className="mini-pill-btn"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerSeconds(0);
                    }}
                    title="Reset timer"
                  >
                    <RotateCcw size={10} />
                  </button>
                </>
              )}
            </div>

            <div className="island-telemetry">
              <span className="tel-item">
                <Cpu size={11} />
                {telemetry.cpu_percent}%
              </span>
              <span className="tel-item">RAM {telemetry.ram_percent}%</span>
              <button
                type="button"
                className="mini-pill-btn"
                onClick={() => invoke("open_main_window").catch(() => {})}
                title="Open DEXOS Hub"
              >
                <ExternalLink size={11} />
              </button>
            </div>
          </div>
        </div>

        <div className={`island-peek-lip ${hasAlert ? "active" : ""}`} />
      </div>
    </div>
  );
}
