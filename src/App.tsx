import { FormEvent, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Columns2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  HardDrive,
  Layers,
  LayoutGrid,
  PanelRight,
  Plus,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Wrench,
} from "lucide-react";
import SystemMonitor from "./SystemMonitor";
import SecurityDashboard from "./SecurityDashboard";
import DockCustomization from "./DockCustomization";
import QuickControls from "./QuickControls";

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

interface CleanCategory {
  id: string;
  name: string;
  description: string;
  file_count: number;
  total_bytes: number;
}

interface QuarantineBatchSummary {
  batch_id: string;
  created_at_ms: number;
  total_bytes: number;
  file_count: number;
}

interface CleanReport {
  moved_files: number;
  moved_bytes: number;
  skipped_locked: number;
  batch_id: string;
}

interface TweakStatus {
  id: string;
  name: string;
  description: string;
  applied: boolean;
  has_backup: boolean;
}

interface AuditEntry {
  timestamp_ms: number;
  tweak_id: string;
  tweak_name: string;
  action: string;
}

interface DexosUpdateInfo {
  current_version: string;
  latest_sha: string;
  latest_message: string;
  repo_url: string;
}

interface AppUpdateItem {
  name: string;
  id: string;
  current_version: string;
  available_version: string;
}

interface FolderFxStatus {
  translucent_icon_applied: boolean;
  has_icon_backup: boolean;
  stretch_anim_enabled: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function App() {
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [islandVisible, setIslandVisible] = useState(true);
  const [dockVisible, setDockVisible] = useState(true);
  const [taskbarVisible, setTaskbarVisible] = useState(true);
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

  const [cleanTargets, setCleanTargets] = useState<CleanCategory[]>([]);
  const [selectedCleanIds, setSelectedCleanIds] = useState<string[]>([
    "user_temp",
    "shader_crash",
  ]);
  const [quarantine, setQuarantine] = useState<QuarantineBatchSummary[]>([]);
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [cleanStatus, setCleanStatus] = useState("");
  const [tweaks, setTweaks] = useState<TweakStatus[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [tweakError, setTweakError] = useState("");
  const [dexosUpdate, setDexosUpdate] = useState<DexosUpdateInfo | null>(null);
  const [appUpdates, setAppUpdates] = useState<AppUpdateItem[]>([]);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updatingAppId, setUpdatingAppId] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState("");
  const [folderFx, setFolderFx] = useState<FolderFxStatus>({
    translucent_icon_applied: false,
    has_icon_backup: false,
    stretch_anim_enabled: true,
  });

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
    invoke<boolean>("is_taskbar_visible")
      .then(setTaskbarVisible)
      .catch(() => {});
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
    invoke<QuarantineBatchSummary[]>("list_quarantine")
      .then(setQuarantine)
      .catch(() => {});
    invoke<TweakStatus[]>("list_tweaks").then(setTweaks).catch(() => {});
    invoke<AuditEntry[]>("get_tweak_audit_log")
      .then(setAuditLog)
      .catch(() => {});
    invoke<FolderFxStatus>("get_folder_fx_status")
      .then(setFolderFx)
      .catch(() => {});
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

  const toggleTaskbar = () => {
    invoke<boolean>("set_taskbar_visible", { visible: !taskbarVisible })
      .then(setTaskbarVisible)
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

  const handleScanCleaner = () => {
    setScanning(true);
    setCleanStatus("");
    invoke<CleanCategory[]>("scan_clean_targets")
      .then((res) => setCleanTargets(res))
      .catch(() => {})
      .finally(() => setScanning(false));
  };

  const toggleCleanId = (id: string) => {
    setSelectedCleanIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleRunClean = () => {
    if (selectedCleanIds.length === 0) return;
    setCleaning(true);
    setCleanStatus("");
    invoke<CleanReport>("clean_categories", { ids: selectedCleanIds })
      .then((report) => {
        setCleanStatus(
          `Moved ${report.moved_files} files (${formatBytes(
            report.moved_bytes
          )}) to quarantine${
            report.skipped_locked > 0
              ? ` • ${report.skipped_locked} in-use skipped`
              : ""
          }.`
        );
        handleScanCleaner();
        invoke<QuarantineBatchSummary[]>("list_quarantine")
          .then(setQuarantine)
          .catch(() => {});
      })
      .catch((err) => setCleanStatus(String(err)))
      .finally(() => setCleaning(false));
  };

  const handleRestoreBatch = (batchId: string) => {
    invoke<number>("restore_quarantine_batch", { batchId })
      .then((count) => {
        setCleanStatus(`Restored ${count} files from ${batchId}.`);
        invoke<QuarantineBatchSummary[]>("list_quarantine")
          .then(setQuarantine)
          .catch(() => {});
      })
      .catch((err) => setCleanStatus(String(err)));
  };

  const handlePurgeBatch = (batchId: string) => {
    invoke("purge_quarantine_batch", { batchId })
      .then(() => {
        setCleanStatus(`Permanently deleted ${batchId}.`);
        invoke<QuarantineBatchSummary[]>("list_quarantine")
          .then(setQuarantine)
          .catch(() => {});
      })
      .catch((err) => setCleanStatus(String(err)));
  };

  const handleApplyTweak = (id: string) => {
    setTweakError("");
    invoke<TweakStatus[]>("apply_tweak", { id })
      .then((res) => {
        setTweaks(res);
        invoke<AuditEntry[]>("get_tweak_audit_log")
          .then(setAuditLog)
          .catch(() => {});
      })
      .catch((err) => setTweakError(String(err)));
  };

  const handleRollbackTweak = (id: string) => {
    setTweakError("");
    invoke<TweakStatus[]>("rollback_tweak", { id })
      .then((res) => {
        setTweaks(res);
        invoke<AuditEntry[]>("get_tweak_audit_log")
          .then(setAuditLog)
          .catch(() => {});
      })
      .catch((err) => setTweakError(String(err)));
  };

  const handleCheckUpdates = () => {
    setCheckingUpdates(true);
    setUpdateStatus("");
    Promise.allSettled([
      invoke<DexosUpdateInfo>("check_dexos_update").then(setDexosUpdate),
      invoke<AppUpdateItem[]>("check_app_updates").then(setAppUpdates),
    ])
      .then((results) => {
        const failed = results.find((r) => r.status === "rejected");
        if (failed && failed.status === "rejected") {
          setUpdateStatus(String(failed.reason));
        }
      })
      .finally(() => setCheckingUpdates(false));
  };

  const handleUpgradeApp = (id: string) => {
    setUpdatingAppId(id);
    setUpdateStatus("");
    invoke<string>("upgrade_app", { id })
      .then((msg) => {
        setUpdateStatus(msg);
        return invoke<AppUpdateItem[]>("check_app_updates").then(setAppUpdates);
      })
      .catch((err) => setUpdateStatus(String(err)))
      .finally(() => setUpdatingAppId(null));
  };

  const toggleFolderIcon = () => {
    const cmd = folderFx.translucent_icon_applied
      ? "rollback_translucent_folder_icon"
      : "apply_translucent_folder_icon";
    invoke<FolderFxStatus>(cmd).then(setFolderFx).catch(() => {});
  };

  const toggleFolderAnim = () => {
    invoke<FolderFxStatus>("set_folder_anim_enabled", {
      enabled: !folderFx.stretch_anim_enabled,
    })
      .then(setFolderFx)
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

      <QuickControls />
      <SystemMonitor />
      <DockCustomization />
      <SecurityDashboard />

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

          <div className={`module-card ${taskbarVisible ? "is-active" : ""}`}>
            <div className="module-header">
              <div className="module-icon">
                <Layers size={18} />
              </div>
              <span
                className={`module-badge ${
                  taskbarVisible ? "badge-active" : ""
                }`}
              >
                {taskbarVisible ? "Active" : "Off"}
              </span>
            </div>
            <h3>Floating Glass Dock</h3>
            <p>Bottom-edge auto-hide glass taskbar with live running indicators</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={toggleTaskbar}
            >
              {taskbarVisible ? "Hide Dock" : "Show Dock"}
            </button>
          </div>

          <div className="module-card is-active">
            <div className="module-header">
              <div className="module-icon">
                <Layers size={18} />
              </div>
              <span className="module-badge badge-active">Ctrl+Space</span>
            </div>
            <h3>Task Deck Switcher</h3>
            <p>3D card-stack task manager with shuffle animation &amp; live previews</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={() => invoke("open_task_switcher").catch(() => {})}
            >
              Open Task Deck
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

          <div
            className={`module-card ${
              folderFx.translucent_icon_applied ? "is-active" : ""
            }`}
          >
            <div className="module-header">
              <div className="module-icon">
                <FolderOpen size={18} />
              </div>
              <span
                className={`module-badge ${
                  folderFx.translucent_icon_applied ? "badge-active" : ""
                }`}
              >
                {folderFx.translucent_icon_applied ? "Active" : "Default"}
              </span>
            </div>
            <h3>Translucent Folder Icon</h3>
            <p>Clear frosted-glass folder icon with 1-click default restore</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={toggleFolderIcon}
            >
              {folderFx.translucent_icon_applied
                ? "Restore Default Icon"
                : "Apply Translucent Icon"}
            </button>
          </div>

          <div
            className={`module-card ${
              folderFx.stretch_anim_enabled ? "is-active" : ""
            }`}
          >
            <div className="module-header">
              <div className="module-icon">
                <FolderOpen size={18} />
              </div>
              <span
                className={`module-badge ${
                  folderFx.stretch_anim_enabled ? "badge-active" : ""
                }`}
              >
                {folderFx.stretch_anim_enabled ? "Active" : "Off"}
              </span>
            </div>
            <h3>macOS Window Open FX</h3>
            <p>120fps spring stretch &amp; fade when opening folders or apps</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={toggleFolderAnim}
            >
              {folderFx.stretch_anim_enabled
                ? "Disable Animation"
                : "Enable Animation"}
            </button>
          </div>

          <div className="module-card is-active">
            <div className="module-header">
              <div className="module-icon">
                <HardDrive size={18} />
              </div>
              <span className="module-badge badge-active">Active</span>
            </div>
            <h3>Safe Cleaner</h3>
            <p>Temp &amp; cache cleanup with recoverable quarantine</p>
            <button
              type="button"
              className="module-toggle-btn"
              onClick={handleScanCleaner}
              disabled={scanning}
            >
              {scanning ? "Scanning..." : "Scan Now"}
            </button>
          </div>

          <div className="module-card is-active">
            <div className="module-header">
              <div className="module-icon">
                <Wrench size={18} />
              </div>
              <span className="module-badge badge-active">Active</span>
            </div>
            <h3>Reversible Tweaks</h3>
            <p>Windows tweaks with automatic backup &amp; 1-click rollback</p>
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

      <section className="modules-section">
        <div className="section-heading">
          <HardDrive size={14} />
          <h2>Safe System Cleaner &amp; Quarantine</h2>
        </div>

        <div className="dock-manager-grid">
          <div className="module-card">
            <div className="cleaner-top-row">
              <h3>Scan Targets</h3>
              <button
                type="button"
                className="module-toggle-btn inline-add-btn compact-btn"
                onClick={handleScanCleaner}
                disabled={scanning}
              >
                <ScanSearch size={13} />
                {scanning ? "Scanning..." : "Scan"}
              </button>
            </div>

            <div className="manager-list">
              {cleanTargets.length === 0 ? (
                <p className="cleaner-hint">
                  Click Scan to inspect temp &amp; cache sizes safely.
                </p>
              ) : (
                cleanTargets.map((cat) => {
                  const checked = selectedCleanIds.includes(cat.id);
                  return (
                    <label key={cat.id} className="manager-row cleaner-row">
                      <div className="cleaner-check-wrap">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCleanId(cat.id)}
                        />
                        <div>
                          <span className="manager-name">{cat.name}</span>
                          <span className="manager-sub">
                            {cat.file_count} files • {cat.description}
                          </span>
                        </div>
                      </div>
                      <span className="cleaner-size">
                        {formatBytes(cat.total_bytes)}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            {cleanTargets.length > 0 && (
              <button
                type="button"
                className="module-toggle-btn"
                onClick={handleRunClean}
                disabled={cleaning || selectedCleanIds.length === 0}
              >
                {cleaning ? "Moving to Quarantine..." : "Move Selected to Quarantine"}
              </button>
            )}
            {cleanStatus && <p className="cleaner-status">{cleanStatus}</p>}
          </div>

          <div className="module-card">
            <h3>Quarantine Vault</h3>
            <div className="manager-list">
              {quarantine.length === 0 ? (
                <p className="cleaner-hint">
                  Quarantine is empty. Cleaned files appear here so you can
                  restore them anytime.
                </p>
              ) : (
                quarantine.map((batch) => (
                  <div key={batch.batch_id} className="manager-row">
                    <div>
                      <span className="manager-name">
                        {batch.file_count} files ({formatBytes(batch.total_bytes)})
                      </span>
                      <span className="manager-sub">
                        {new Date(batch.created_at_ms).toLocaleString()}
                      </span>
                    </div>
                    <div className="quarantine-actions">
                      <button
                        type="button"
                        className="manager-restore-btn"
                        onClick={() => handleRestoreBatch(batch.batch_id)}
                        title="Restore files"
                      >
                        <RotateCcw size={13} />
                      </button>
                      <button
                        type="button"
                        className="manager-del-btn"
                        onClick={() => handlePurgeBatch(batch.batch_id)}
                        title="Delete permanently"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="modules-section">
        <div className="section-heading">
          <Wrench size={14} />
          <h2>Reversible Windows Tweaks &amp; Audit Log</h2>
        </div>

        <div className="dock-manager-grid">
          <div className="module-card">
            <h3>System Tweaks (HKCU)</h3>
            {tweakError && <p className="tweak-error">{tweakError}</p>}
            <div className="manager-list">
              {tweaks.map((tweak) => (
                <div key={tweak.id} className="manager-row">
                  <div>
                    <span className="manager-name">{tweak.name}</span>
                    <span className="manager-sub">{tweak.description}</span>
                  </div>
                  <div className="quarantine-actions">
                    {tweak.has_backup && (
                      <button
                        type="button"
                        className="tweak-pill-btn rollback"
                        onClick={() => handleRollbackTweak(tweak.id)}
                        title="Restore original registry state"
                      >
                        Rollback
                      </button>
                    )}
                    {!tweak.applied ? (
                      <button
                        type="button"
                        className="tweak-pill-btn apply"
                        onClick={() => handleApplyTweak(tweak.id)}
                      >
                        Apply
                      </button>
                    ) : (
                      <span className="module-badge badge-active">Applied</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="module-card">
            <h3>Audit Log</h3>
            <div className="manager-list">
              {auditLog.length === 0 ? (
                <p className="cleaner-hint">
                  No tweaks applied yet. Every apply and rollback is logged
                  here.
                </p>
              ) : (
                auditLog.slice(0, 12).map((entry, idx) => (
                  <div key={`${entry.timestamp_ms}-${idx}`} className="manager-row">
                    <div>
                      <span className="manager-name">{entry.tweak_name}</span>
                      <span className="manager-sub">
                        {new Date(entry.timestamp_ms).toLocaleString()}
                      </span>
                    </div>
                    <span
                      className={`module-badge ${
                        entry.action === "Applied" ? "badge-active" : ""
                      }`}
                    >
                      {entry.action}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="modules-section">
        <div className="section-heading">
          <Download size={14} />
          <h2>Local Update Checker</h2>
        </div>

        <div className="dock-manager-grid">
          <div className="module-card">
            <div className="cleaner-top-row">
              <h3>DEXOS &amp; Installed Apps</h3>
              <button
                type="button"
                className="module-toggle-btn inline-add-btn compact-btn"
                onClick={handleCheckUpdates}
                disabled={checkingUpdates}
              >
                <Download size={13} />
                {checkingUpdates ? "Checking..." : "Check Updates"}
              </button>
            </div>

            {dexosUpdate && (
              <div className="manager-list">
                <div className="manager-row">
                  <div>
                    <span className="manager-name">
                      DEXOS v{dexosUpdate.current_version} • Latest{" "}
                      {dexosUpdate.latest_sha}
                    </span>
                    <span className="manager-sub">
                      {dexosUpdate.latest_message}
                    </span>
                  </div>
                  <span className="module-badge badge-active">GitHub</span>
                </div>
              </div>
            )}

            {updateStatus && <p className="cleaner-status">{updateStatus}</p>}
            {!dexosUpdate && appUpdates.length === 0 && !checkingUpdates && (
              <p className="cleaner-hint" style={{ marginTop: 12 }}>
                On-demand only. Click Check Updates to inspect DEXOS on GitHub
                and installed Windows apps via winget.
              </p>
            )}
          </div>

          <div className="module-card">
            <h3>Available App Updates ({appUpdates.length})</h3>
            <div className="manager-list">
              {appUpdates.length === 0 ? (
                <p className="cleaner-hint">
                  No pending app updates detected yet.
                </p>
              ) : (
                appUpdates.slice(0, 12).map((app) => (
                  <div key={app.id} className="manager-row">
                    <div>
                      <span className="manager-name">{app.name}</span>
                      <span className="manager-sub">
                        {app.current_version} → {app.available_version}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="tweak-pill-btn apply"
                      disabled={updatingAppId === app.id}
                      onClick={() => handleUpgradeApp(app.id)}
                    >
                      {updatingAppId === app.id ? "Updating..." : "Update"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
