import { FormEvent, useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronRight, Menu } from "lucide-react";
import SettingsHome from "./settings/SettingsHome";
import SettingsSections from "./settings/SettingsSections";
import SettingsSidebar from "./settings/SettingsSidebar";
import {
  loadRecentSettings,
  recordRecentSetting,
  SETTINGS_CATEGORIES,
  SettingsCategoryId,
} from "./settings/settingsRegistry";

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
              ? ` â€¢ ${report.skipped_locked} in-use skipped`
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

  const [activeSection, setActiveSection] = useState<SettingsCategoryId>(() => {
    const hash = window.location.hash.replace("#settings/", "");
    if (hash && SETTINGS_CATEGORIES.some((c) => c.id === hash)) {
      return hash as SettingsCategoryId;
    }
    return "home";
  });
  const [recentIds, setRecentIds] = useState<SettingsCategoryId[]>(() =>
    loadRecentSettings()
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navigateTo = useCallback((id: SettingsCategoryId) => {
    setActiveSection(id);
    if (id !== "home") {
      recordRecentSetting(id);
      setRecentIds(loadRecentSettings());
    }
    const nextHash = id === "home" ? "" : `#settings/${id}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState({ section: id }, "", nextHash || "#");
    }
  }, []);

  useEffect(() => {
    const onHashOrPop = () => {
      const hash = window.location.hash.replace("#settings/", "");
      if (hash && SETTINGS_CATEGORIES.some((c) => c.id === hash)) {
        setActiveSection(hash as SettingsCategoryId);
      } else {
        setActiveSection("home");
      }
    };
    window.addEventListener("popstate", onHashOrPop);
    window.addEventListener("hashchange", onHashOrPop);
    return () => {
      window.removeEventListener("popstate", onHashOrPop);
      window.removeEventListener("hashchange", onHashOrPop);
    };
  }, []);

  const currentMeta = SETTINGS_CATEGORIES.find((c) => c.id === activeSection);

  return (
    <div className="settings-shell">
      <SettingsSidebar
        active={activeSection}
        onSelect={navigateTo}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <main className="settings-main">
        <div className="settings-top-bar">
          <button
            type="button"
            className="settings-mobile-menu-btn"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={18} />
          </button>

          {activeSection !== "home" && currentMeta ? (
            <div className="settings-breadcrumb">
              <button type="button" onClick={() => navigateTo("home")}>
                Settings
              </button>
              <ChevronRight size={14} />
              <span>{currentMeta.title}</span>
            </div>
          ) : (
            <div className="settings-breadcrumb">
              <span>DEXOS Control Center</span>
            </div>
          )}
        </div>

        <div className="settings-content-scroll">
          {activeSection === "home" ? (
            <SettingsHome
              sysInfo={sysInfo}
              recentIds={recentIds}
              onNavigate={navigateTo}
            />
          ) : (
            <div className="settings-page-wrap">
              {currentMeta && (
                <div className="settings-page-header">
                  <h1>{currentMeta.title}</h1>
                  <p>{currentMeta.description}</p>
                </div>
              )}
              <SettingsSections
                section={activeSection}
                ctx={{
                  sysInfo,
                  islandVisible,
                  dockVisible,
                  taskbarVisible,
                  focusVisible,
                  notionVisible,
                  iconsVisible,
                  dockConfig,
                  setDockConfig,
                  splitName,
                  setSplitName,
                  leftTarget,
                  setLeftTarget,
                  rightTarget,
                  setRightTarget,
                  leftRatio,
                  setLeftRatio,
                  cleanTargets,
                  selectedCleanIds,
                  quarantine,
                  scanning,
                  cleaning,
                  cleanStatus,
                  tweaks,
                  auditLog,
                  tweakError,
                  dexosUpdate,
                  appUpdates,
                  checkingUpdates,
                  updatingAppId,
                  updateStatus,
                  folderFx,
                  toggleIsland,
                  toggleDock,
                  toggleTaskbar,
                  toggleWidget,
                  toggleDesktopIcons,
                  handleAddSplit,
                  handleScanCleaner,
                  toggleCleanId,
                  handleRunClean,
                  handleRestoreBatch,
                  handlePurgeBatch,
                  handleApplyTweak,
                  handleRollbackTweak,
                  handleCheckUpdates,
                  handleUpgradeApp,
                  toggleFolderIcon,
                  toggleFolderAnim,
                  onNavigate: navigateTo,
                }}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
