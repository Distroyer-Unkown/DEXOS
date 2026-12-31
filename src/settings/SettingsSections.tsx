import { FormEvent, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bell,
  FolderOpen,
  Layers,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import AppIcon from "../AppIcons";
import DockCustomization from "../DockCustomization";
import { AvailableApp } from "../dockSettings";
import QuickControls from "../QuickControls";
import SecurityDashboard from "../SecurityDashboard";
import SystemMonitor from "../SystemMonitor";
import { SettingsCategoryId } from "./settingsRegistry";

export interface SettingsAppContext {
  sysInfo: { os_name: string; arch: string; app_version: string } | null;
  islandVisible: boolean;
  dockVisible: boolean;
  taskbarVisible: boolean;
  focusVisible: boolean;
  notionVisible: boolean;
  iconsVisible: boolean;
  dockConfig: {
    favorites: { id: string; name: string; target: string; pinned?: boolean }[];
    split_views: {
      id: string;
      name: string;
      left_target: string;
      left_hint: string;
      right_target: string;
      right_hint: string;
      left_ratio: number;
    }[];
  };
  setDockConfig: (cfg: SettingsAppContext["dockConfig"]) => void;
  splitName: string;
  setSplitName: (v: string) => void;
  leftTarget: string;
  setLeftTarget: (v: string) => void;
  rightTarget: string;
  setRightTarget: (v: string) => void;
  leftRatio: number;
  setLeftRatio: (v: number) => void;
  cleanTargets: {
    id: string;
    name: string;
    description: string;
    file_count: number;
    total_bytes: number;
  }[];
  selectedCleanIds: string[];
  quarantine: {
    batch_id: string;
    created_at_ms: number;
    file_count: number;
    total_bytes: number;
  }[];
  scanning: boolean;
  cleaning: boolean;
  cleanStatus: string;
  tweaks: {
    id: string;
    name: string;
    description: string;
    applied: boolean;
    has_backup: boolean;
  }[];
  auditLog: {
    timestamp_ms: number;
    tweak_id: string;
    tweak_name: string;
    action: string;
  }[];
  tweakError: string;
  dexosUpdate: {
    current_version: string;
    latest_sha: string;
    latest_message: string;
    repo_url: string;
  } | null;
  appUpdates: {
    name: string;
    id: string;
    current_version: string;
    available_version: string;
  }[];
  checkingUpdates: boolean;
  updatingAppId: string | null;
  updateStatus: string;
  folderFx: {
    translucent_icon_applied: boolean;
    has_icon_backup: boolean;
    stretch_anim_enabled: boolean;
  };
  toggleIsland: () => void;
  toggleDock: () => void;
  toggleTaskbar: () => void;
  toggleWidget: (id: "focus" | "notion", current: boolean) => void;
  toggleDesktopIcons: () => void;
  handleAddSplit: (e: FormEvent) => void;
  handleScanCleaner: () => void;
  toggleCleanId: (id: string) => void;
  handleRunClean: () => void;
  handleRestoreBatch: (batchId: string) => void;
  handlePurgeBatch: (batchId: string) => void;
  handleApplyTweak: (id: string) => void;
  handleRollbackTweak: (id: string) => void;
  handleCheckUpdates: () => void;
  handleUpgradeApp: (id: string) => void;
  toggleFolderIcon: () => void;
  toggleFolderAnim: () => void;
  onNavigate: (id: SettingsCategoryId) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function SettingsSections({
  section,
  ctx,
}: {
  section: SettingsCategoryId;
  ctx: SettingsAppContext;
}) {
  const [perfCfg, setPerfCfg] = useState({
    reduced_blur: false,
    animations_enabled: true,
  });
  const [availableApps, setAvailableApps] = useState<AvailableApp[]>([]);
  const [media, setMedia] = useState<{
    has_session: boolean;
    title: string;
    artist: string;
    is_playing: boolean;
  } | null>(null);
  const [browserStorage, setBrowserStorage] = useState<{
    usage?: number;
    quota?: number;
  } | null>(null);
  const [profileName, setProfileName] = useState(
    () => localStorage.getItem("dexos_profile_name_v1") || "DEXOS User"
  );
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    "Notification" in window ? Notification.permission : "unsupported"
  );

  useEffect(() => {
    if (section === "appearance" || section === "windows") {
      invoke<{ reduced_blur: boolean; animations_enabled: boolean }>(
        "get_performance_config"
      )
        .then(setPerfCfg)
        .catch(() => {});
    }
    if (section === "applications") {
      invoke<AvailableApp[]>("list_available_apps")
        .then(setAvailableApps)
        .catch(() => {});
    }
    if (section === "sound") {
      invoke<{
        has_session: boolean;
        title: string;
        artist: string;
        is_playing: boolean;
      }>("get_media_status")
        .then(setMedia)
        .catch(() => {});
    }
    if (section === "storage" && navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) =>
          setBrowserStorage({ usage: est.usage, quota: est.quota })
        )
        .catch(() => {});
    }
  }, [section]);

  const updatePerf = (next: {
    reduced_blur: boolean;
    animations_enabled: boolean;
  }) => {
    setPerfCfg(next);
    invoke("set_performance_config", { config: next }).catch(() => {});
  };

  switch (section) {
    case "general":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>System &amp; Regional Information</h3>
            <div className="settings-kv-grid">
              <div>
                <span className="stat-label">Operating System</span>
                <span className="stat-value">
                  {ctx.sysInfo
                    ? `${ctx.sysInfo.os_name} (${ctx.sysInfo.arch})`
                    : "Loading..."}
                </span>
              </div>
              <div>
                <span className="stat-label">Language</span>
                <span className="stat-value">{navigator.language}</span>
              </div>
              <div>
                <span className="stat-label">Time Zone</span>
                <span className="stat-value">
                  {Intl.DateTimeFormat().resolvedOptions().timeZone}
                </span>
              </div>
              <div>
                <span className="stat-label">Local Time</span>
                <span className="stat-value">
                  {new Date().toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          <div className="module-card">
            <h3>Reversible Windows Tweaks (HKCU)</h3>
            {ctx.tweakError && <p className="tweak-err">{ctx.tweakError}</p>}
            <div className="tweak-list" style={{ marginTop: 10 }}>
              {ctx.tweaks.map((tw) => (
                <div key={tw.id} className="tweak-row">
                  <div className="tweak-info">
                    <span className="manager-name">{tw.name}</span>
                    <span className="manager-sub">{tw.description}</span>
                  </div>
                  <div className="tweak-actions">
                    {tw.applied ? (
                      <button
                        type="button"
                        className="tweak-pill-btn rollback"
                        onClick={() => ctx.handleRollbackTweak(tw.id)}
                      >
                        Rollback
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="tweak-pill-btn apply"
                        onClick={() => ctx.handleApplyTweak(tw.id)}
                      >
                        Apply
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );

    case "appearance":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>Visual Effects &amp; Performance</h3>
            <p>
              Control backdrop blur and motion animations across DEXOS overlays.
            </p>
            <div className="settings-action-list">
              <div className="settings-action-row">
                <div>
                  <strong>Glass Blur Effects</strong>
                  <span>
                    {perfCfg.reduced_blur
                      ? "Reduced blur active for lower GPU usage"
                      : "Full frosted glass blur enabled"}
                  </span>
                </div>
                <button
                  type="button"
                  className="module-toggle-btn compact"
                  onClick={() =>
                    updatePerf({ ...perfCfg, reduced_blur: !perfCfg.reduced_blur })
                  }
                >
                  {perfCfg.reduced_blur ? "Enable Full Blur" : "Reduce Blur"}
                </button>
              </div>
              <div className="settings-action-row">
                <div>
                  <strong>OS Animations</strong>
                  <span>
                    {perfCfg.animations_enabled
                      ? "Smooth transitions enabled"
                      : "Reduced motion mode active"}
                  </span>
                </div>
                <button
                  type="button"
                  className="module-toggle-btn compact"
                  onClick={() =>
                    updatePerf({
                      ...perfCfg,
                      animations_enabled: !perfCfg.animations_enabled,
                    })
                  }
                >
                  {perfCfg.animations_enabled ? "Disable" : "Enable"}
                </button>
              </div>
            </div>
          </div>

          <div className="module-card">
            <h3>Translucent Folder Icon</h3>
            <p>
              Apply the frosted translucent Windows folder icon pack with automatic
              rollback backup.
            </p>
            <div className="settings-inline-btns">
              <button
                type="button"
                className="module-toggle-btn"
                onClick={ctx.toggleFolderIcon}
              >
                {ctx.folderFx.translucent_icon_applied
                  ? "Restore Default Icon"
                  : "Apply Translucent Icon"}
              </button>
              <button
                type="button"
                className="dock-ghost-btn"
                onClick={() => ctx.onNavigate("dock")}
              >
                Customize Dock Style
              </button>
            </div>
          </div>
        </div>
      );

    case "desktop":
      return (
        <div className="settings-page-stack">
          <div className="modules-grid">
            <div className={`module-card ${ctx.iconsVisible ? "is-active" : ""}`}>
              <h3>Desktop Icons</h3>
              <p>Show or hide Windows desktop shortcut icons.</p>
              <button
                type="button"
                className="module-toggle-btn"
                onClick={ctx.toggleDesktopIcons}
              >
                {ctx.iconsVisible ? "Hide Desktop Icons" : "Show Desktop Icons"}
              </button>
            </div>
            <div className={`module-card ${ctx.focusVisible ? "is-active" : ""}`}>
              <h3>Focus Mode Widget</h3>
              <p>Draggable, resizable focus timer ring on desktop.</p>
              <button
                type="button"
                className="module-toggle-btn"
                onClick={() => ctx.toggleWidget("focus", ctx.focusVisible)}
              >
                {ctx.focusVisible ? "Hide Widget" : "Show Widget"}
              </button>
            </div>
            <div className={`module-card ${ctx.notionVisible ? "is-active" : ""}`}>
              <h3>Notion Tasks Widget</h3>
              <p>Local-token Notion checklist &amp; quick capture.</p>
              <button
                type="button"
                className="module-toggle-btn"
                onClick={() => ctx.toggleWidget("notion", ctx.notionVisible)}
              >
                {ctx.notionVisible ? "Hide Widget" : "Show Widget"}
              </button>
            </div>
            <div className={`module-card ${ctx.dockVisible ? "is-active" : ""}`}>
              <h3>Right-Edge Liquid Notch</h3>
              <p>Slide-out launcher for apps &amp; split-screen layouts.</p>
              <button
                type="button"
                className="module-toggle-btn"
                onClick={ctx.toggleDock}
              >
                {ctx.dockVisible ? "Hide Notch" : "Show Notch"}
              </button>
            </div>
          </div>

          <div className="module-card">
            <h3>Saved Split-Screen Views</h3>
            <div className="manager-list" style={{ marginTop: 10 }}>
              {ctx.dockConfig.split_views.map((view) => (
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
                      invoke<SettingsAppContext["dockConfig"]>(
                        "remove_split_view",
                        { id: view.id }
                      )
                        .then(ctx.setDockConfig)
                        .catch(() => {})
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
            <form className="manager-form" onSubmit={ctx.handleAddSplit}>
              <input
                placeholder="Layout name (e.g. Code + Docs)"
                value={ctx.splitName}
                onChange={(e) => ctx.setSplitName(e.target.value)}
              />
              <div className="form-pair">
                <input
                  placeholder="Left app (e.g. Code.exe)"
                  value={ctx.leftTarget}
                  onChange={(e) => ctx.setLeftTarget(e.target.value)}
                />
                <input
                  placeholder="Right app (e.g. chrome.exe)"
                  value={ctx.rightTarget}
                  onChange={(e) => ctx.setRightTarget(e.target.value)}
                />
              </div>
              <label className="ratio-label">
                <span>
                  Split Ratio: {ctx.leftRatio}% / {100 - ctx.leftRatio}%
                </span>
                <input
                  type="range"
                  min={25}
                  max={75}
                  value={ctx.leftRatio}
                  onChange={(e) => ctx.setLeftRatio(Number(e.target.value))}
                />
              </label>
              <button
                type="submit"
                className="module-toggle-btn inline-add-btn"
              >
                <Plus size={14} /> Add Split View
              </button>
            </form>
          </div>
        </div>
      );

    case "dock":
      return (
        <div className="settings-page-stack">
          <div className="module-card settings-inline-strip">
            <div>
              <h3>Floating Glass Dock</h3>
              <p>
                {ctx.taskbarVisible
                  ? "Bottom-edge auto-hide glass dock is active"
                  : "Floating dock is currently hidden"}
              </p>
            </div>
            <button
              type="button"
              className="module-toggle-btn compact"
              onClick={ctx.toggleTaskbar}
            >
              {ctx.taskbarVisible ? "Hide Dock" : "Show Dock"}
            </button>
          </div>
          <DockCustomization />
        </div>
      );

    case "startmenu":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>DEXOS Start Menu</h3>
            <p>
              Launch pinned apps, search installed applications, and view recently
              launched items from the custom Start button in the dock.
            </p>
            <div className="settings-inline-btns">
              <button
                type="button"
                className="dock-primary-btn"
                onClick={() => invoke("toggle_start_menu").catch(() => {})}
              >
                <Sparkles size={14} /> Open Start Menu
              </button>
              <button
                type="button"
                className="dock-ghost-btn"
                onClick={() => {
                  localStorage.removeItem("dexos_recent_apps_v1");
                }}
              >
                <RotateCcw size={13} /> Clear Recent Apps
              </button>
              <button
                type="button"
                className="dock-ghost-btn"
                onClick={() => ctx.onNavigate("dock")}
              >
                Manage Pinned Apps
              </button>
            </div>
          </div>
        </div>
      );

    case "windows":
      return (
        <div className="settings-page-stack">
          <div className="modules-grid">
            <div className="module-card is-active">
              <h3>Task Deck Switcher</h3>
              <p>
                Card-stack window switcher with live thumbnails (Alt+Q or dock
                icon).
              </p>
              <button
                type="button"
                className="module-toggle-btn"
                onClick={() => invoke("open_task_switcher").catch(() => {})}
              >
                <Layers size={14} /> Open Task Deck
              </button>
            </div>

            <div
              className={`module-card ${
                ctx.folderFx.stretch_anim_enabled ? "is-active" : ""
              }`}
            >
              <h3>macOS Window Open FX</h3>
              <p>
                120fps spring-stretch animation when launching folders &amp;
                widgets.
              </p>
              <button
                type="button"
                className="module-toggle-btn"
                onClick={ctx.toggleFolderAnim}
              >
                {ctx.folderFx.stretch_anim_enabled
                  ? "Disable Animation"
                  : "Enable Animation"}
              </button>
            </div>
          </div>
        </div>
      );

    case "connectivity":
      return <QuickControls />;

    case "applications":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>Registered &amp; Discovered Applications</h3>
            <p>
              Launch applications or add/remove them from the dock. Removing an
              app from the dock does not uninstall it from Windows.
            </p>
            <div className="dock-available-grid" style={{ marginTop: 12 }}>
              {availableApps.map((app) => {
                const inDock = ctx.dockConfig.favorites.some(
                  (f) => f.target.toLowerCase() === app.target.toLowerCase()
                );
                return (
                  <div
                    key={`${app.name}-${app.target}`}
                    className="dock-avail-item"
                  >
                    <AppIcon name={app.name} target={app.target} size={32} />
                    <div className="dock-avail-meta">
                      <span className="dock-avail-name">{app.name}</span>
                      <span className="dock-avail-cat">{app.category}</span>
                    </div>
                    <button
                      type="button"
                      className="dock-small-btn"
                      onClick={() =>
                        invoke("launch_app", { target: app.target }).catch(
                          () => {}
                        )
                      }
                    >
                      Launch
                    </button>
                    {!inDock && (
                      <button
                        type="button"
                        className="dock-ghost-btn"
                        onClick={() =>
                          invoke<SettingsAppContext["dockConfig"]>(
                            "save_favorite_app",
                            { name: app.name, target: app.target }
                          )
                            .then(ctx.setDockConfig)
                            .catch(() => {})
                        }
                      >
                        + Dock
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );

    case "notifications":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>Motion Island &amp; Alerts</h3>
            <p>
              Top-edge frosted pill for live media, timers, and quick
              connectivity controls.
            </p>
            <div className="settings-action-list">
              <div className="settings-action-row">
                <div>
                  <strong>Motion Island</strong>
                  <span>{ctx.islandVisible ? "Enabled" : "Hidden"}</span>
                </div>
                <button
                  type="button"
                  className="module-toggle-btn compact"
                  onClick={ctx.toggleIsland}
                >
                  {ctx.islandVisible ? "Hide Island" : "Show Island"}
                </button>
              </div>
              <div className="settings-action-row">
                <div>
                  <strong>Web Notification Permission</strong>
                  <span>Current browser state: {notifPerm}</span>
                </div>
                {"Notification" in window && notifPerm === "default" && (
                  <button
                    type="button"
                    className="dock-small-btn"
                    onClick={() =>
                      Notification.requestPermission().then(setNotifPerm)
                    }
                  >
                    <Bell size={12} /> Request
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );

    case "sound":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>Active Media Session</h3>
            <p>
              Controlled via Windows Global System Media Transport Controls
              (SMTC).
            </p>
            <div className="settings-action-row" style={{ marginTop: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Music2 size={18} />
                <div>
                  <strong>
                    {media?.has_session ? media.title : "No active media session"}
                  </strong>
                  <span>
                    {media?.has_session && media.artist
                      ? media.artist
                      : "Start playback in Spotify, Chrome, or media player"}
                  </span>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="dock-icon-action"
                  onClick={() =>
                    invoke("media_control", { action: "prev" }).catch(() => {})
                  }
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="dock-primary-btn"
                  onClick={() =>
                    invoke("media_control", { action: "toggle" }).catch(
                      () => {}
                    )
                  }
                >
                  {media?.is_playing ? <Pause size={14} /> : <Play size={14} />}
                  {media?.is_playing ? "Pause" : "Play"}
                </button>
                <button
                  type="button"
                  className="dock-icon-action"
                  onClick={() =>
                    invoke("media_control", { action: "next" }).catch(() => {})
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      );

    case "security":
      return <SecurityDashboard />;

    case "storage":
      return (
        <div className="settings-page-stack">
          {browserStorage && (
            <div className="module-card">
              <h3>WebView Local Storage</h3>
              <p>
                Used: {formatBytes(browserStorage.usage ?? 0)} / Quota:{" "}
                {formatBytes(browserStorage.quota ?? 0)}
              </p>
            </div>
          )}

          <div className="dock-manager-grid">
            <div className="module-card">
              <div className="cleaner-top-row">
                <h3>Safe Cleaner Targets</h3>
                <button
                  type="button"
                  className="scan-btn"
                  onClick={ctx.handleScanCleaner}
                  disabled={ctx.scanning}
                >
                  <RefreshCw size={12} className={ctx.scanning ? "spin" : ""} />
                  {ctx.scanning ? "Scanning..." : "Scan"}
                </button>
              </div>
              <div className="manager-list">
                {ctx.cleanTargets.map((t) => {
                  const checked = ctx.selectedCleanIds.includes(t.id);
                  return (
                    <label key={t.id} className="cleaner-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => ctx.toggleCleanId(t.id)}
                      />
                      <div className="cleaner-info">
                        <span className="manager-name">{t.name}</span>
                        <span className="manager-sub">{t.description}</span>
                      </div>
                      <span className="cleaner-size">
                        {t.file_count} files • {formatBytes(t.total_bytes)}
                      </span>
                    </label>
                  );
                })}
              </div>
              {ctx.cleanStatus && (
                <p className="clean-status">{ctx.cleanStatus}</p>
              )}
              <button
                type="button"
                className="module-toggle-btn inline-add-btn"
                onClick={ctx.handleRunClean}
                disabled={ctx.cleaning || ctx.selectedCleanIds.length === 0}
              >
                <FolderOpen size={14} />{" "}
                {ctx.cleaning
                  ? "Moving to Quarantine..."
                  : "Clean Selected (Quarantine)"}
              </button>
            </div>

            <div className="module-card">
              <h3>Quarantine Vault</h3>
              <div className="manager-list">
                {ctx.quarantine.map((b) => (
                  <div key={b.batch_id} className="manager-row">
                    <div>
                      <span className="manager-name">
                        {b.file_count} files ({formatBytes(b.total_bytes)})
                      </span>
                      <span className="manager-sub">
                        {new Date(b.created_at_ms).toLocaleString()}
                      </span>
                    </div>
                    <div className="q-actions">
                      <button
                        type="button"
                        className="q-btn restore"
                        onClick={() => ctx.handleRestoreBatch(b.batch_id)}
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        className="q-btn purge"
                        onClick={() => ctx.handlePurgeBatch(b.batch_id)}
                      >
                        Purge
                      </button>
                    </div>
                  </div>
                ))}
                {ctx.quarantine.length === 0 && (
                  <p className="dock-empty-msg">Quarantine vault is empty.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      );

    case "sysmon":
      return <SystemMonitor />;

    case "personalization":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>User Profile (Local Shell)</h3>
            <p>
              Stored locally in browser storage for your DEXOS dashboard &amp;
              Start Menu display.
            </p>
            <div className="settings-profile-edit">
              <div className="startmenu-avatar" style={{ width: 42, height: 42 }}>
                <User size={18} />
              </div>
              <input
                type="text"
                value={profileName}
                onChange={(e) => {
                  setProfileName(e.target.value);
                  localStorage.setItem("dexos_profile_name_v1", e.target.value);
                }}
                placeholder="Display name"
              />
            </div>
          </div>
        </div>
      );

    case "about":
      return (
        <div className="settings-page-stack">
          <div className="module-card">
            <h3>About DEXOS</h3>
            <div className="settings-kv-grid">
              <div>
                <span className="stat-label">Product</span>
                <span className="stat-value">DEXOS Custom Desktop Shell</span>
              </div>
              <div>
                <span className="stat-label">Version</span>
                <span className="stat-value">
                  {ctx.sysInfo?.app_version ?? "0.1.0"}
                </span>
              </div>
              <div>
                <span className="stat-label">Platform</span>
                <span className="stat-value">
                  {ctx.sysInfo
                    ? `${ctx.sysInfo.os_name} (${ctx.sysInfo.arch})`
                    : "Windows"}
                </span>
              </div>
              <div>
                <span className="stat-label">Engine</span>
                <span className="stat-value">Rust + Tauri v2 + React</span>
              </div>
            </div>
          </div>

          <div className="module-card">
            <div className="cleaner-top-row">
              <h3>Local Update Checker</h3>
              <button
                type="button"
                className="scan-btn"
                onClick={ctx.handleCheckUpdates}
                disabled={ctx.checkingUpdates}
              >
                <RefreshCw
                  size={12}
                  className={ctx.checkingUpdates ? "spin" : ""}
                />
                {ctx.checkingUpdates ? "Checking..." : "Check Updates"}
              </button>
            </div>
            {ctx.dexosUpdate && (
              <div className="update-banner" style={{ marginTop: 10 }}>
                <span className="manager-name">
                  GitHub main: {ctx.dexosUpdate.latest_sha}
                </span>
                <span className="manager-sub">
                  {ctx.dexosUpdate.latest_message}
                </span>
              </div>
            )}
            {ctx.updateStatus && (
              <p className="clean-status" style={{ marginTop: 8 }}>
                {ctx.updateStatus}
              </p>
            )}
            {ctx.appUpdates.length > 0 && (
              <div className="tweak-list" style={{ marginTop: 10 }}>
                {ctx.appUpdates.map((u) => (
                  <div key={u.id} className="tweak-row">
                    <div className="tweak-info">
                      <span className="manager-name">{u.name}</span>
                      <span className="manager-sub">
                        {u.current_version} → {u.available_version}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="tweak-pill-btn apply"
                      disabled={ctx.updatingAppId === u.id}
                      onClick={() => ctx.handleUpgradeApp(u.id)}
                    >
                      {ctx.updatingAppId === u.id ? "Updating..." : "Update"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );

    default:
      return (
        <div className="module-card">
          <ShieldCheck size={18} />
          <p>Select a category from the sidebar.</p>
        </div>
      );
  }
}
