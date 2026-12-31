import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  AlertTriangle,
  Battery,
  BatteryCharging,
  Cpu,
  Gauge,
  HardDrive,
  MemoryStick,
  Monitor,
  Sliders,
  Wifi,
  WifiOff,
} from "lucide-react";

interface StaticHardwareSpecs {
  computer_name: string;
  os_name: string;
  os_version: string;
  cpu_manufacturer: string;
  cpu_model: string;
  cpu_arch: string;
  physical_cores: number | null;
  logical_processors: number;
  cpu_max_mhz: number | null;
  gpu_name: string | null;
  gpu_manufacturer: string | null;
  gpu_type: string | null;
  gpu_vram_bytes: number | null;
  total_ram_bytes: number;
}

interface DriveInfo {
  mount: string;
  label: string;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  used_percent: number;
}

interface BatteryInfo {
  present: boolean;
  percent: number | null;
  charging: boolean;
  power_source: string;
  remaining_seconds: number | null;
}

interface NetworkInfo {
  connected: boolean;
  connection_type: string;
  download_bps: number;
  upload_bps: number;
  total_rx_bytes: number;
  total_tx_bytes: number;
}

interface LiveSystemMetrics {
  uptime_seconds: number;
  cpu_percent: number;
  ram_total_bytes: number;
  ram_used_bytes: number;
  ram_available_bytes: number;
  ram_percent: number;
  swap_total_bytes: number;
  swap_used_bytes: number;
  memory_pressure: string;
  drives: DriveInfo[];
  battery: BatteryInfo;
  network: NetworkInfo;
  active_dexos_windows: number;
  managed_services: number;
  pressure_warning: string | null;
}

type PerformanceMode = "balanced" | "performance" | "power_saving" | "custom";

interface PerformanceConfig {
  mode: PerformanceMode;
  poll_interval_ms: number;
  reduced_blur: boolean;
  animations_enabled: boolean;
}

function fmtGB(bytes: number): string {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function fmtSpeed(bps: number): string {
  if (bps < 1024) return `${bps} B/s`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`;
}

function fmtData(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function fmtUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

function Sparkline({
  values,
  max = 100,
  color = "#5b8cff",
}: {
  values: number[];
  max?: number;
  color?: string;
}) {
  const width = 260;
  const height = 56;
  const safeMax = max > 0 ? max : 1;
  const pts = values.map((v, i) => {
    const x = values.length > 1 ? (i / (values.length - 1)) * width : width;
    const y = height - Math.min(1, Math.max(0, v / safeMax)) * (height - 8) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      className="sysmon-sparkline"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      {pts.length > 1 && (
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts.join(" ")}
        />
      )}
    </svg>
  );
}

export default function SystemMonitor() {
  const [specs, setSpecs] = useState<StaticHardwareSpecs | null>(null);
  const [live, setLive] = useState<LiveSystemMetrics | null>(null);
  const [cpuHist, setCpuHist] = useState<number[]>([]);
  const [ramHist, setRamHist] = useState<number[]>([]);
  const [netHist, setNetHist] = useState<number[]>([]);
  const [perf, setPerf] = useState<PerformanceConfig>({
    mode: "balanced",
    poll_interval_ms: 1500,
    reduced_blur: false,
    animations_enabled: true,
  });
  const [paused, setPaused] = useState(() => document.hidden);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    invoke<StaticHardwareSpecs>("get_hardware_specs")
      .then(setSpecs)
      .catch(() => {});
    invoke<PerformanceConfig>("get_performance_config")
      .then(setPerf)
      .catch(() => {});

    const onVis = () => setPaused(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (paused) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const fetchLive = () => {
      invoke<LiveSystemMetrics>("get_live_system_metrics")
        .then((m) => {
          setLive(m);
          setCpuHist((prev) => [...prev.slice(-29), m.cpu_percent]);
          setRamHist((prev) => [...prev.slice(-29), m.ram_percent]);
          setNetHist((prev) => [
            ...prev.slice(-29),
            (m.network.download_bps + m.network.upload_bps) / 1024,
          ]);
        })
        .catch(() => {});
    };

    fetchLive();
    const intervalMs = live?.pressure_warning
      ? Math.max(perf.poll_interval_ms, 3000)
      : perf.poll_interval_ms;
    timerRef.current = window.setInterval(fetchLive, intervalMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [paused, perf.poll_interval_ms, Boolean(live?.pressure_warning)]);

  const updatePerf = (next: PerformanceConfig) => {
    invoke<PerformanceConfig>("set_performance_config", { config: next })
      .then(setPerf)
      .catch(() => {});
  };

  const totalStorageBytes =
    live?.drives.reduce((acc, d) => acc + d.total_bytes, 0) ?? 0;
  const usedStorageBytes =
    live?.drives.reduce((acc, d) => acc + d.used_bytes, 0) ?? 0;
  const storagePct =
    totalStorageBytes > 0 ? (usedStorageBytes / totalStorageBytes) * 100 : 0;
  const maxNetKbps = Math.max(100, ...netHist);

  return (
    <section className="modules-section">
      <div className="section-heading">
        <Activity size={14} />
        <h2>System Monitor</h2>
        <span className="section-count">
          {paused ? "Paused (Hidden)" : `Live • ${(perf.poll_interval_ms / 1000).toFixed(1)}s`}
        </span>
      </div>

      {/* 1. System Overview */}
      <div className="module-card sysmon-overview">
        <div className="sysmon-overview-grid">
          <div>
            <span className="stat-label">Computer</span>
            <span className="stat-value">{specs?.computer_name ?? "—"}</span>
          </div>
          <div>
            <span className="stat-label">Operating System</span>
            <span className="stat-value">
              {specs ? `${specs.os_name} • ${specs.os_version}` : "—"}
            </span>
          </div>
          <div>
            <span className="stat-label">Processor</span>
            <span className="stat-value">{specs?.cpu_model ?? "—"}</span>
          </div>
          <div>
            <span className="stat-label">Installed RAM</span>
            <span className="stat-value">
              {specs ? fmtGB(specs.total_ram_bytes) : "—"}
            </span>
          </div>
          <div>
            <span className="stat-label">Graphics</span>
            <span className="stat-value">
              {specs?.gpu_name ?? "Not available on this platform"}
            </span>
          </div>
          <div>
            <span className="stat-label">Storage / Uptime</span>
            <span className="stat-value">
              {totalStorageBytes > 0 ? fmtGB(totalStorageBytes) : "—"} •{" "}
              {live ? fmtUptime(live.uptime_seconds) : "—"}
            </span>
          </div>
        </div>

        <div className="sysmon-health-bars">
          <div className="health-item">
            <span>CPU {live ? `${live.cpu_percent.toFixed(1)}%` : "—"}</span>
            <div className="sysmon-bar">
              <div
                className="sysmon-bar-fill"
                style={{ width: `${live?.cpu_percent ?? 0}%` }}
              />
            </div>
          </div>
          <div className="health-item">
            <span>RAM {live ? `${live.ram_percent.toFixed(0)}%` : "—"}</span>
            <div className="sysmon-bar">
              <div
                className="sysmon-bar-fill green"
                style={{ width: `${live?.ram_percent ?? 0}%` }}
              />
            </div>
          </div>
          <div className="health-item">
            <span>Storage {storagePct.toFixed(0)}%</span>
            <div className="sysmon-bar">
              <div
                className="sysmon-bar-fill amber"
                style={{ width: `${storagePct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Resource Cards */}
      <div className="sysmon-grid">
        {/* 2. CPU Card */}
        <div className="module-card">
          <div className="module-header">
            <div className="module-icon">
              <Cpu size={18} />
            </div>
            <span className="module-badge badge-active">
              {live ? `${live.cpu_percent.toFixed(1)}%` : "—"}
            </span>
          </div>
          <h3>Processor (CPU)</h3>
          <p className="sysmon-sub">{specs?.cpu_model ?? "Detecting..."}</p>
          <Sparkline values={cpuHist} color="#5b8cff" />
          <div className="sysmon-kv-list">
            <div>
              <span>Cores / Threads</span>
              <span>
                {specs?.physical_cores ?? "N/A"}C /{" "}
                {specs?.logical_processors ?? "—"}T
              </span>
            </div>
            <div>
              <span>Base Frequency</span>
              <span>
                {specs?.cpu_max_mhz
                  ? `${(specs.cpu_max_mhz / 1000).toFixed(2)} GHz`
                  : "Not available on this platform"}
              </span>
            </div>
            <div>
              <span>Temperature</span>
              <span>Not available on this platform</span>
            </div>
          </div>
        </div>

        {/* 3. RAM Card */}
        <div className="module-card">
          <div className="module-header">
            <div className="module-icon">
              <MemoryStick size={18} />
            </div>
            <span className="module-badge badge-active">
              {live ? `${live.ram_percent.toFixed(0)}%` : "—"}
            </span>
          </div>
          <h3>Memory (RAM)</h3>
          <p className="sysmon-sub">
            Pressure: {live?.memory_pressure ?? "Normal"}
          </p>
          <Sparkline values={ramHist} color="#3ddc97" />
          <div className="sysmon-kv-list">
            <div>
              <span>Used / Total</span>
              <span>
                {live
                  ? `${fmtGB(live.ram_used_bytes)} / ${fmtGB(
                      live.ram_total_bytes
                    )}`
                  : "—"}
              </span>
            </div>
            <div>
              <span>Available</span>
              <span>{live ? fmtGB(live.ram_available_bytes) : "—"}</span>
            </div>
            <div>
              <span>Commit / Swap</span>
              <span>
                {live
                  ? `${fmtGB(live.swap_used_bytes)} / ${fmtGB(
                      live.swap_total_bytes
                    )}`
                  : "—"}
              </span>
            </div>
          </div>
        </div>

        {/* 4. GPU Card */}
        <div className="module-card">
          <div className="module-header">
            <div className="module-icon">
              <Monitor size={18} />
            </div>
            <span className="module-badge">
              {specs?.gpu_type ?? "GPU"}
            </span>
          </div>
          <h3>Graphics (GPU)</h3>
          <p className="sysmon-sub">
            {specs?.gpu_name ?? "Not available on this platform"}
          </p>
          <div className="sysmon-kv-list">
            <div>
              <span>Manufacturer</span>
              <span>
                {specs?.gpu_manufacturer ?? "Not available on this platform"}
              </span>
            </div>
            <div>
              <span>Adapter VRAM</span>
              <span>
                {specs?.gpu_vram_bytes
                  ? fmtGB(specs.gpu_vram_bytes)
                  : "Not available on this platform"}
              </span>
            </div>
            <div>
              <span>Utilization / Temp</span>
              <span>Not available on this platform</span>
            </div>
          </div>
        </div>

        {/* 5. Storage Card */}
        <div className="module-card">
          <div className="module-header">
            <div className="module-icon">
              <HardDrive size={18} />
            </div>
            <span className="module-badge">
              {live ? `${live.drives.length} Drive(s)` : "—"}
            </span>
          </div>
          <h3>Storage</h3>
          <div className="sysmon-drives">
            {live?.drives.map((d) => (
              <div key={d.mount} className="drive-row">
                <div className="drive-top">
                  <span>
                    {d.mount} ({d.label})
                  </span>
                  <span>
                    {fmtGB(d.free_bytes)} free / {fmtGB(d.total_bytes)}
                  </span>
                </div>
                <div className="sysmon-bar">
                  <div
                    className="sysmon-bar-fill amber"
                    style={{ width: `${d.used_percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="sysmon-kv-list" style={{ marginTop: 8 }}>
            <div>
              <span>Disk R/W Activity</span>
              <span>Not available on this platform</span>
            </div>
          </div>
        </div>

        {/* 6. Network Card */}
        <div className="module-card">
          <div className="module-header">
            <div className="module-icon">
              {live?.network.connected ? (
                <Wifi size={18} />
              ) : (
                <WifiOff size={18} />
              )}
            </div>
            <span
              className={`module-badge ${
                live?.network.connected ? "badge-active" : ""
              }`}
            >
              {live?.network.connection_type ?? "—"}
            </span>
          </div>
          <h3>Network</h3>
          <Sparkline values={netHist} max={maxNetKbps} color="#a78bfa" />
          <div className="sysmon-kv-list">
            <div>
              <span>Download / Upload</span>
              <span>
                {live
                  ? `${fmtSpeed(live.network.download_bps)} / ${fmtSpeed(
                      live.network.upload_bps
                    )}`
                  : "—"}
              </span>
            </div>
            <div>
              <span>Cumulative RX / TX</span>
              <span>
                {live
                  ? `${fmtData(live.network.total_rx_bytes)} / ${fmtData(
                      live.network.total_tx_bytes
                    )}`
                  : "—"}
              </span>
            </div>
          </div>
        </div>

        {/* 7. Battery Card (only rendered on laptops) */}
        {live?.battery.present && (
          <div className="module-card">
            <div className="module-header">
              <div className="module-icon">
                {live.battery.charging ? (
                  <BatteryCharging size={18} />
                ) : (
                  <Battery size={18} />
                )}
              </div>
              <span className="module-badge badge-active">
                {live.battery.percent ?? 0}%
              </span>
            </div>
            <h3>Battery &amp; Power</h3>
            <div className="sysmon-kv-list">
              <div>
                <span>Status</span>
                <span>
                  {live.battery.charging ? "Charging" : "Discharging"}
                </span>
              </div>
              <div>
                <span>Power Source</span>
                <span>{live.battery.power_source}</span>
              </div>
              <div>
                <span>Remaining</span>
                <span>
                  {live.battery.remaining_seconds
                    ? fmtUptime(live.battery.remaining_seconds)
                    : "Not available on this platform"}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Performance Settings & Diagnostics */}
      <div className="dock-manager-grid" style={{ marginTop: 14 }}>
        <div className="module-card">
          <div className="cleaner-top-row">
            <h3>
              <Sliders size={14} style={{ marginRight: 6 }} />
              Performance Mode
            </h3>
            <span className="module-badge badge-active">{perf.mode}</span>
          </div>

          <div className="perf-mode-row">
            {(
              [
                ["balanced", "Balanced"],
                ["performance", "Performance"],
                ["power_saving", "Power Saving"],
                ["custom", "Custom"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`tweak-pill-btn ${
                  perf.mode === id ? "apply" : ""
                }`}
                onClick={() => updatePerf({ ...perf, mode: id })}
              >
                {label}
              </button>
            ))}
          </div>

          {perf.mode === "custom" && (
            <div className="sysmon-kv-list" style={{ marginTop: 10 }}>
              <div>
                <span>Poll Interval</span>
                <select
                  value={perf.poll_interval_ms}
                  onChange={(e) =>
                    updatePerf({
                      ...perf,
                      poll_interval_ms: Number(e.target.value),
                    })
                  }
                >
                  <option value={1000}>1.0s</option>
                  <option value={1500}>1.5s</option>
                  <option value={3000}>3.0s</option>
                </select>
              </div>
              <div>
                <span>Reduced Blur</span>
                <input
                  type="checkbox"
                  checked={perf.reduced_blur}
                  onChange={(e) =>
                    updatePerf({ ...perf, reduced_blur: e.target.checked })
                  }
                />
              </div>
              <div>
                <span>Animations</span>
                <input
                  type="checkbox"
                  checked={perf.animations_enabled}
                  onChange={(e) =>
                    updatePerf({
                      ...perf,
                      animations_enabled: e.target.checked,
                    })
                  }
                />
              </div>
            </div>
          )}
        </div>

        <div className="module-card">
          <div className="cleaner-top-row">
            <h3>
              <Gauge size={14} style={{ marginRight: 6 }} />
              OS Diagnostics
            </h3>
            <span className="module-badge">
              {paused ? "Idle" : "Monitoring"}
            </span>
          </div>
          <div className="sysmon-kv-list" style={{ marginTop: 10 }}>
            <div>
              <span>Active DEXOS Windows</span>
              <span>{live?.active_dexos_windows ?? 1}</span>
            </div>
            <div>
              <span>Background Services</span>
              <span>{live?.managed_services ?? 3}</span>
            </div>
            <div>
              <span>Blur / Animations</span>
              <span>
                {perf.reduced_blur ? "Reduced" : "Full"} /{" "}
                {perf.animations_enabled ? "On" : "Off"}
              </span>
            </div>
          </div>
          {live?.pressure_warning && (
            <p className="tweak-error" style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <AlertTriangle size={13} />
              {live.pressure_warning}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
