import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Cpu,
  HardDrive,
  Layers,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";

interface SystemInfo {
  os_name: string;
  arch: string;
  app_version: string;
}

const plannedModules = [
  {
    id: "motion-island",
    name: "Motion Island",
    desc: "Floating top pill for media, focus timer & live telemetry",
    status: "Active",
    icon: Sparkles,
  },
  {
    id: "widgets",
    name: "Desktop Widgets",
    desc: "Translucent widgets & auto-hide desktop icons",
    status: "Planned",
    icon: Layers,
  },
  {
    id: "cleaner",
    name: "Safe Cleaner",
    desc: "Temp & cache cleanup with recoverable quarantine",
    status: "Planned",
    icon: HardDrive,
  },
  {
    id: "tweaks",
    name: "Reversible Tweaks",
    desc: "Windows tweaks with automatic backup & rollback",
    status: "Planned",
    icon: Wrench,
  },
];

export default function App() {
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [islandVisible, setIslandVisible] = useState(true);

  useEffect(() => {
    invoke<SystemInfo>("get_system_info")
      .then(setSysInfo)
      .catch(() => {
        setSysInfo({
          os_name: "windows",
          arch: "x86_64",
          app_version: "0.1.0",
        });
      });

    invoke<boolean>("is_island_visible")
      .then(setIslandVisible)
      .catch(() => {});
  }, []);

  const toggleIsland = () => {
    const next = !islandVisible;
    invoke<boolean>("set_island_visible", { visible: next })
      .then(setIslandVisible)
      .catch(() => {});
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-dot" />
          <div>
            <h1>DEXOS</h1>
            <p className="subtitle">Custom Windows Desktop Shell &amp; Utility</p>
          </div>
        </div>
        <div className="pill-badge">
          <ShieldCheck size={14} />
          <span>Privacy-First • Local Only</span>
        </div>
      </header>

      <section className="status-strip">
        <div className="stat-card">
          <Cpu size={16} />
          <div>
            <span className="stat-label">Platform</span>
            <span className="stat-value">
              {sysInfo ? `${sysInfo.os_name} (${sysInfo.arch})` : "Loading..."}
            </span>
          </div>
        </div>
        <div className="stat-card">
          <Activity size={16} />
          <div>
            <span className="stat-label">Core Engine</span>
            <span className="stat-value">
              Rust + Tauri v2 ({sysInfo?.app_version ?? "0.1.0"})
            </span>
          </div>
        </div>
      </section>

      <main className="modules-section">
        <h2>Feature Modules</h2>
        <div className="modules-grid">
          {plannedModules.map((mod) => {
            const Icon = mod.icon;
            const isActive = mod.status === "Active";
            return (
              <div
                key={mod.id}
                className={`module-card ${isActive ? "is-active" : ""}`}
              >
                <div className="module-header">
                  <div className="module-icon">
                    <Icon size={18} />
                  </div>
                  <span
                    className={`module-badge ${isActive ? "badge-active" : ""}`}
                  >
                    {mod.status}
                  </span>
                </div>
                <h3>{mod.name}</h3>
                <p>{mod.desc}</p>
                {mod.id === "motion-island" && (
                  <button
                    type="button"
                    className="module-toggle-btn"
                    onClick={toggleIsland}
                  >
                    {islandVisible ? "Hide Island" : "Show Island"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
