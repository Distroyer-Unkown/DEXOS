import { FormEvent, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Columns2,
  Cpu,
  Eye,
  EyeOff,
  FileText,
  HardDrive,
  LayoutGrid,
  PanelRight,
  Plus,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Wrench,
} from "lucide-react";

interface SystemInfo {
  os_name: string;
  arch: string;
  app_version: string;
}

interface FavoriteApp {
  id: string;
  name: string;
  target: string;
}

interface SplitView {
  id: string;
  name: string;
  left_target: string;
  left_hint: string;
  right_target: string;
  right_hint: string;
  left_ratio: number;
}

interface DockConfig {
  favorites: FavoriteApp[];
  split_views: SplitView[];
}

export default function App() {
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [islandVisible, setIslandVisible] = useState(true);
  const [dockVisible, setDockVisible] = useState(true);
  const [focusVisible, setFocusVisible] = useState(false);
  const [notionVisible, setNotionVisible] = useState(false);
  const [iconsVisible, setIconsVisible] = useState(true);
  const [dockConfig, setDockConfig] = useState<DockConfig>({
    favorites: [],
    split_views: [],
  });

  const [favName, setFavName] = useState("");
  const [favTarget, setFavTarget] = useState("");
  const [splitName, setSplitName] = useState("");
  const [leftTarget, setLeftTarget] = useState("");
  const [rightTarget, setRightTarget] = useState("");
  const [leftRatio, setLeftRatio] = useState(50);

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
    invoke<boolean>("is_dock_visible").then(setDockVisible).catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "focus" })
      .then(setFocusVisible)
      .catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "notion" })
      .then(setNotionVisible)
      .catch(() => {});
    invoke<boolean>("are_desktop_icons_visible")
      .then(setIconsVisible)
      .catch(() => {});
    invoke<DockConfig>("get_dock_config").then(setDockConfig).catch(() => {});
  }, []);

  const toggleIsland = () => {
    invoke<boolean>("set_island_visible", { visible: !islandVisible })
      .then(setIslandVisible)
      .catch(() => {});
  };

  const toggleDock = () => {
    invoke<boolean>("set_dock_visible", { visible: !dockVisible })
      .then(setDockVisible)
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

  const handleAddFavorite = (e: FormEvent) => {
    e.preventDefault();
    if (!favName.trim() || !favTarget.trim()) return;
    invoke<DockConfig>("save_favorite_app", {
      name: favName,
      target: favTarget,
    })
      .then((cfg) => {
        setDockConfig(cfg);
        setFavName("");
        setFavTarget("");
      })
      .catch(() => {});
  };

  const handleAddSplit = (e: FormEvent) => {
    e.preventDefault();
    if (!splitName.trim() || !leftTarget.trim() || !rightTarget.trim()) return;
    invoke<DockConfig>("save_split_view", {
      name: splitName,
      leftTarget,
      leftHint: "",
      rightTarget,
      rightHint: "",
      leftRatio,
    })
      .then((cfg) => {
        setDockConfig(cfg);
        setSplitName("");
        setLeftTarget("");
        setRightTarget("");
      })
      .catch(() => {});
  };

  const widgetsList = [
    {
      id: "focus" as const,
      name: "Focus Mode",
      desc: "Draggable, resizable focus timer ring with goal & clean-desktop mode",
      active: focusVisible,
      icon: Timer,
    },
    {
      id: "notion" as const,
      name: "Notion Tasks",
      desc: "Local-token Notion checklist & quick task capture on your desktop",
      active: notionVisible,
      icon: FileText,
    },
  ];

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

      <section className="modules-section">
        <div className="section-heading">
          <LayoutGrid size={14} />
          <h2>Widgets</h2>
          <span className="section-count">
            {widgetsList.filter((w) => w.active).length} / {widgetsList.length} active
          </span>
        </div>
        <div className="modules-grid">
          {widgetsList.map((widget) => {
            const Icon = widget.icon;
            return (
              <div
                key={widget.id}
                className={`module-card ${widget.active ? "is-active" : ""}`}
              >
                <div className="module-header">
                  <div className="module-icon">
                    <Icon size={18} />
                  </div>
                  <span
                    className={`module-badge ${widget.active ? "badge-active" : ""}`}
                  >
                    {widget.active ? "Active" : "Off"}
                  </span>
                </div>
                <h3>{widget.name}</h3>
                <p>{widget.desc}</p>
                <button
                  type="button"
                  className="module-toggle-btn"
                  onClick={() => toggleWidget(widget.id, widget.active)}
                >
                  {widget.active ? "Hide Widget" : "Show Widget"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="modules-section">
        <div className="section-heading">
          <Sparkles size={14} />
          <h2>Shell &amp; System</h2>
        </div>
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
            <p>Top-edge clear frosted pill for media, timer &amp; live telemetry</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={toggleIsland}
            >
              {islandVisible ? "Hide Island" : "Show Island"}
            </button>
          </div>

          <div className={`module-card ${dockVisible ? "is-active" : ""}`}>
            <div className="module-header">
              <div className="module-icon">
                <PanelRight size={18} />
              </div>
              <span
                className={`module-badge ${dockVisible ? "badge-active" : ""}`}
              >
                {dockVisible ? "Active" : "Off"}
              </span>
            </div>
            <h3>Right-Edge Liquid Notch</h3>
            <p>Slide-out launcher for favorite apps &amp; saved split-screen views</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={toggleDock}
            >
              {dockVisible ? "Hide Notch" : "Show Notch"}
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
      </section>

      <section className="modules-section">
        <div className="section-heading">
          <Columns2 size={14} />
          <h2>Quick Notch Items</h2>
        </div>

        <div className="dock-manager-grid">
          <div className="module-card">
            <h3>Favorite Apps</h3>
            <div className="manager-list">
              {dockConfig.favorites.map((app) => (
                <div key={app.id} className="manager-row">
                  <div>
                    <span className="manager-name">{app.name}</span>
                    <span className="manager-sub">{app.target}</span>
                  </div>
                  <button
                    type="button"
                    className="manager-del-btn"
                    onClick={() =>
                      invoke<DockConfig>("remove_favorite_app", { id: app.id })
                        .then(setDockConfig)
                        .catch(() => {})
                    }
                    title="Remove"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
            <form className="manager-form" onSubmit={handleAddFavorite}>
              <input
                placeholder="Name (e.g. Chrome)"
                value={favName}
                onChange={(e) => setFavName(e.target.value)}
              />
              <input
                placeholder="Path or command (e.g. chrome.exe)"
                value={favTarget}
                onChange={(e) => setFavTarget(e.target.value)}
              />
              <button type="submit" className="module-toggle-btn inline-add-btn">
                <Plus size={14} /> Add App
              </button>
            </form>
          </div>

          <div className="module-card">
            <h3>Saved Split-Screen Views</h3>
            <div className="manager-list">
              {dockConfig.split_views.map((view) => (
                <div key={view.id} className="manager-row">
                  <div>
                    <span className="manager-name">
                      {view.name} ({view.left_ratio}/{100 - view.left_ratio})
                    </span>
                    <span className="manager-sub">
                      {view.left_target} + {view.right_target}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="manager-del-btn"
                    onClick={() =>
                      invoke<DockConfig>("remove_split_view", { id: view.id })
                        .then(setDockConfig)
                        .catch(() => {})
                    }
                    title="Remove"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
            <form className="manager-form" onSubmit={handleAddSplit}>
              <input
                placeholder="Layout name (e.g. Coding)"
                value={splitName}
                onChange={(e) => setSplitName(e.target.value)}
              />
              <div className="manager-row-inputs">
                <input
                  placeholder="Left app (e.g. code)"
                  value={leftTarget}
                  onChange={(e) => setLeftTarget(e.target.value)}
                />
                <input
                  placeholder="Right app (e.g. chrome.exe)"
                  value={rightTarget}
                  onChange={(e) => setRightTarget(e.target.value)}
                />
              </div>
              <div className="manager-row-inputs">
                <select
                  value={leftRatio}
                  onChange={(e) => setLeftRatio(Number(e.target.value))}
                >
                  <option value={50}>50 / 50 Split</option>
                  <option value={60}>60 / 40 Split</option>
                  <option value={40}>40 / 60 Split</option>
                </select>
                <button type="submit" className="module-toggle-btn inline-add-btn">
                  <Plus size={14} /> Save Split
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
