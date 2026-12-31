import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Cpu,
  Eye,
  EyeOff,
  FileText,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Timer,
  Wrench,
} from "lucide-react";

interface SystemInfo {
  os_name: string;
  arch: string;
  app_version: string;
}

export default function App() {
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [islandVisible, setIslandVisible] = useState(true);
  const [focusVisible, setFocusVisible] = useState(false);
  const [notionVisible, setNotionVisible] = useState(false);
  const [iconsVisible, setIconsVisible] = useState(true);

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

    invoke<boolean>("is_island_visible").then(setIslandVisible).catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "focus" })
      .then(setFocusVisible)
      .catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "notion" })
      .then(setNotionVisible)
      .catch(() => {});
    invoke<boolean>("are_desktop_icons_visible")
      .then(setIconsVisible)
      .catch(() => {});
  }, []);

  const toggleIsland = () => {
    invoke<boolean>("set_island_visible", { visible: !islandVisible })
      .then(setIslandVisible)
      .catch(() => {});
  };

  const toggleWidget = (id: "focus" | "notion", current: boolean) => {
    invoke<boolean>("set_widget_visible", { id, visible: !current })
      .then((res) => {
        if (id === "focus") setFocusVisible(res);
        if (id === "notion") setNotionVisible(res);
      })
      .catch(() => {});
  };

  const toggleDesktopIcons = () => {
    invoke<boolean>("set_desktop_icons_visible", { visible: !iconsVisible })
      .then(setIconsVisible)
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
        <h2>Overlays &amp; Desktop Widgets</h2>
        <div className="modules-grid">
          <div className={`module-card ${islandVisible ? "is-active" : ""}`}>
            <div className="module-header">
              <div className="module-icon">
                <Sparkles size={18} />
              </div>
              <span
                className={`module-badge ${islandVisible ? "badge-active" : ""}`}
              >
                {islandVisible ? "Active" : "Off"}
              </span>
            </div>
            <h3>Motion Island</h3>
            <p>Top-edge frosted glass pill for media, timer &amp; live telemetry</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={toggleIsland}
            >
              {islandVisible ? "Hide Island" : "Show Island"}
            </button>
          </div>

          <div className={`module-card ${focusVisible ? "is-active" : ""}`}>
            <div className="module-header">
              <div className="module-icon">
                <Timer size={18} />
              </div>
              <span
                className={`module-badge ${focusVisible ? "badge-active" : ""}`}
              >
                {focusVisible ? "Active" : "Off"}
              </span>
            </div>
            <h3>Focus Mode Widget</h3>
            <p>Draggable focus timer ring with goal &amp; clean-desktop toggle</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={() => toggleWidget("focus", focusVisible)}
            >
              {focusVisible ? "Hide Widget" : "Show Widget"}
            </button>
          </div>

          <div className={`module-card ${notionVisible ? "is-active" : ""}`}>
            <div className="module-header">
              <div className="module-icon">
                <FileText size={18} />
              </div>
              <span
                className={`module-badge ${notionVisible ? "badge-active" : ""}`}
              >
                {notionVisible ? "Active" : "Off"}
              </span>
            </div>
            <h3>Notion Widget</h3>
            <p>Local-token Notion tasks &amp; quick capture on your desktop</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={() => toggleWidget("notion", notionVisible)}
            >
              {notionVisible ? "Hide Widget" : "Show Widget"}
            </button>
          </div>

          <div className={`module-card ${!iconsVisible ? "is-active" : ""}`}>
            <div className="module-header">
              <div className="module-icon">
                {iconsVisible ? <Eye size={18} /> : <EyeOff size={18} />}
              </div>
              <span
                className={`module-badge ${!iconsVisible ? "badge-active" : ""}`}
              >
                {iconsVisible ? "Visible" : "Hidden"}
              </span>
            </div>
            <h3>Desktop Icons</h3>
            <p>Hide desktop icons for a clean minimal wallpaper anytime</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={toggleDesktopIcons}
            >
              {iconsVisible ? "Hide Desktop Icons" : "Show Desktop Icons"}
            </button>
          </div>

          <div className="module-card">
            <div className="module-header">
              <div className="module-icon">
                <HardDrive size={18} />
              </div>
              <span className="module-badge">Planned</span>
            </div>
            <h3>Safe Cleaner</h3>
            <p>Temp &amp; cache cleanup with recoverable quarantine</p>
          </div>

          <div className="module-card">
            <div className="module-header">
              <div className="module-icon">
                <Wrench size={18} />
              </div>
              <span className="module-badge">Planned</span>
            </div>
            <h3>Reversible Tweaks</h3>
            <p>Windows tweaks with automatic backup &amp; rollback</p>
          </div>
        </div>
      </main>
    </div>
  );
}
