import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  LayoutTemplate,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import AppIcon from "./AppIcons";
import DockBar, { DockBarApp, DockBarUtil } from "./DockBar";
import {
  AvailableApp,
  DEFAULT_DOCK_SETTINGS,
  DOCK_PRESETS,
  DockAlignment,
  DockConfig,
  DockPresetId,
  DockSettings,
  FavoriteApp,
  findMatchingWindow,
  OpenWindowCard,
} from "./dockSettings";
import "./taskbar.css";

type DockTab = "style" | "layout" | "behaviour";
type AppFilter = "all" | "pinned" | "available";

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (val: number) => void;
}) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <label className="dock-min-row">
      <span className="dock-min-label">{label}</span>
      <input
        type="range"
        className="dock-min-range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--range-pct": `${pct}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="dock-min-val">{displayValue}</span>
    </label>
  );
}

function ToggleSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="dock-min-row dock-toggle-row">
      <span className="dock-min-label">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`dock-switch ${checked ? "is-on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="dock-switch-thumb" />
      </button>
    </div>
  );
}

export default function DockCustomization() {
  const [settings, setSettings] = useState<DockSettings>(DEFAULT_DOCK_SETTINGS);
  const [activeTab, setActiveTab] = useState<DockTab>("style");
  const [favorites, setFavorites] = useState<FavoriteApp[]>([]);
  const [openWindows, setOpenWindows] = useState<OpenWindowCard[]>([]);
  const [availableApps, setAvailableApps] = useState<AvailableApp[]>([]);

  const [appFilter, setAppFilter] = useState<AppFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const refreshAppsAndWindows = useCallback(() => {
    invoke<DockConfig>("get_dock_config")
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});
    invoke<OpenWindowCard[]>("list_open_windows")
      .then(setOpenWindows)
      .catch(() => {});
    invoke<AvailableApp[]>("list_available_apps")
      .then(setAvailableApps)
      .catch(() => {});
  }, []);

  useEffect(() => {
    invoke<DockSettings>("get_dock_settings")
      .then(setSettings)
      .catch(() => {});
    refreshAppsAndWindows();

    let unlistenCfg: (() => void) | undefined;
    listen<DockConfig>("dock-config-updated", (event) => {
      setFavorites(event.payload.favorites);
    }).then((fn) => {
      unlistenCfg = fn;
    });

    return () => {
      unlistenCfg?.();
    };
  }, [refreshAppsAndWindows]);

  const applySettings = (next: DockSettings) => {
    setSettings(next);
    invoke<DockSettings>("save_dock_settings", { settings: next })
      .then(setSettings)
      .catch(() => {});
  };

  const patch = (partial: Partial<DockSettings>) => {
    applySettings({ ...settings, ...partial });
  };

  const activePreset = useMemo<DockPresetId | null>(() => {
    for (const [id, preset] of Object.entries(DOCK_PRESETS) as [
      DockPresetId,
      { label: string; patch: Partial<DockSettings> }
    ][]) {
      const p = preset.patch;
      if (
        Math.abs(settings.bgOpacity - (p.bgOpacity ?? 0)) < 0.02 &&
        settings.bgColor.toLowerCase() === (p.bgColor ?? "").toLowerCase() &&
        Math.abs(settings.blurIntensity - (p.blurIntensity ?? 0)) <= 1
      ) {
        return id;
      }
    }
    return null;
  }, [settings.bgOpacity, settings.bgColor, settings.blurIntensity]);

  const livePreviewApps: DockBarApp[] = useMemo(() => {
    const matchedHwnds = new Set<number>();
    const list: DockBarApp[] = [];

    for (const fav of favorites) {
      const match = findMatchingWindow(fav, openWindows);
      if (match) matchedHwnds.add(match.hwnd);

      const isPinned = fav.pinned !== false;
      if (!isPinned && !match) continue;

      list.push({
        key: fav.id,
        label: fav.name,
        isRunning: Boolean(match),
        isActive: match ? match.is_active : false,
        target: fav.target,
        iconDataUrl: match?.icon_data_url ?? null,
        onClick: () => {},
      });
    }

    for (const win of openWindows) {
      if (matchedHwnds.has(win.hwnd)) continue;
      if (win.title === "DEXOS") continue;
      list.push({
        key: `win-${win.hwnd}`,
        label: win.app_name,
        isRunning: true,
        isActive: win.is_active,
        iconDataUrl: win.icon_data_url ?? null,
        onClick: () => {},
      });
    }

    return list;
  }, [favorites, openWindows]);

  const previewUtils: DockBarUtil[] = useMemo(
    () => [
      { key: "pu-deck", label: "Task Deck", onClick: () => {} },
      { key: "pu-hub", label: "DEXOS Hub", onClick: () => {} },
    ],
    []
  );

  const isInDock = useCallback(
    (app: AvailableApp) =>
      favorites.some(
        (f) =>
          f.target.toLowerCase() === app.target.toLowerCase() ||
          f.name.toLowerCase() === app.name.toLowerCase()
      ),
    [favorites]
  );

  const handleAddApp = (app: AvailableApp) => {
    if (isInDock(app)) return;
    invoke<DockConfig>("save_favorite_app", {
      name: app.name,
      target: app.target,
    })
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});
  };

  const handleRemoveApp = (id: string) => {
    invoke<DockConfig>("remove_favorite_app", { id })
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});
  };

  const handleTogglePin = (id: string) => {
    invoke<DockConfig>("toggle_pin_app", { id })
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});
  };

  const commitOrder = (ordered: FavoriteApp[]) => {
    setFavorites(ordered);
    invoke<DockConfig>("reorder_dock_apps", {
      orderedIds: ordered.map((f) => f.id),
    })
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});
  };

  const moveApp = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= favorites.length) return;
    const copy = [...favorites];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    commitOrder(copy);
  };

  const handleDropOn = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const fromIdx = favorites.findIndex((f) => f.id === draggedId);
    const toIdx = favorites.findIndex((f) => f.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const copy = [...favorites];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setDraggedId(null);
    commitOrder(copy);
  };

  const handleResetAppearance = () => {
    invoke<DockSettings>("reset_dock_settings")
      .then(setSettings)
      .catch(() => setSettings(DEFAULT_DOCK_SETTINGS));
  };

  const handleResetAll = () => {
    handleResetAppearance();
    invoke<DockConfig>("reset_dock_apps")
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});
    setConfirmResetAll(false);
  };

  const query = searchQuery.trim().toLowerCase();

  const filteredDockApps = useMemo(() => {
    return favorites.filter((fav) => {
      const isPinned = fav.pinned !== false;
      if (appFilter === "pinned" && !isPinned) return false;
      if (query && !fav.name.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [favorites, appFilter, query]);

  const filteredAvailableApps = useMemo(() => {
    return availableApps.filter((app) => {
      if (query && !app.name.toLowerCase().includes(query)) return false;
      if (appFilter === "pinned") return false;
      return true;
    });
  }, [availableApps, appFilter, query]);

  return (
    <section className="dock-settings-shell">
      {/* Header */}
      <div className="dock-settings-header">
        <div className="dock-settings-title-wrap">
          <div className="dock-settings-icon-badge">
            <LayoutTemplate size={20} />
          </div>
          <div>
            <h2>Dock</h2>
            <p>Customize your dock&apos;s look and behaviour.</p>
          </div>
        </div>

        <div className="dock-reset-group">
          <button
            type="button"
            className="dock-ghost-btn"
            onClick={handleResetAppearance}
            title="Reset appearance, layout and behaviour"
          >
            <RotateCcw size={13} /> Reset Style
          </button>
          {confirmResetAll ? (
            <div className="dock-confirm-pill">
              <span>Reset pins &amp; order?</span>
              <button
                type="button"
                className="dock-confirm-yes"
                onClick={handleResetAll}
              >
                Confirm
              </button>
              <button
                type="button"
                className="dock-confirm-no"
                onClick={() => setConfirmResetAll(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="dock-ghost-btn subtle"
              onClick={() => setConfirmResetAll(true)}
            >
              Reset All
            </button>
          )}
        </div>
      </div>

      {/* Live Preview Stage */}
      <div className="dock-live-stage">
        <DockBar
          settings={settings}
          expanded={true}
          apps={livePreviewApps}
          utils={previewUtils}
          previewMode
        />
      </div>

      {/* Centered Segmented Tabs */}
      <div className="dock-tabs-bar" role="tablist">
        {(["style", "layout", "behaviour"] as DockTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            className={`dock-tab-pill ${activeTab === tab ? "is-active" : ""}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Tab Panel */}
      <div className="dock-panel-card">
        {activeTab === "style" && (
          <div className="dock-tab-body">
            <div className="dock-preset-section">
              <span className="dock-section-sub">Preset</span>
              <div className="dock-preset-grid">
                {(
                  Object.entries(DOCK_PRESETS) as [
                    DockPresetId,
                    { label: string; patch: Partial<DockSettings> }
                  ][]
                ).map(([id, preset]) => {
                  const selected = activePreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`dock-preset-card ${
                        selected ? "is-selected" : ""
                      }`}
                      onClick={() => patch(preset.patch)}
                    >
                      {selected && (
                        <span className="dock-preset-check">
                          <Check size={11} />
                        </span>
                      )}
                      <div className={`dock-mini-pill preset-${id}`}>
                        <span />
                        <span />
                        <span />
                        <span />
                      </div>
                      <span className="dock-preset-name">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="dock-sliders-stack">
              <SliderRow
                label="Transparency"
                value={Math.round(settings.bgOpacity * 100)}
                min={5}
                max={85}
                step={1}
                displayValue={`${Math.round(settings.bgOpacity * 100)}%`}
                onChange={(v) => patch({ bgOpacity: v / 100 })}
              />
              <SliderRow
                label="Blur"
                value={settings.blurIntensity}
                min={0}
                max={36}
                step={1}
                displayValue={`${settings.blurIntensity} px`}
                onChange={(v) => patch({ blurIntensity: v })}
              />
              <SliderRow
                label="Roundness"
                value={settings.cornerRadius}
                min={6}
                max={28}
                step={1}
                displayValue={`${settings.cornerRadius} px`}
                onChange={(v) => patch({ cornerRadius: v })}
              />
              <SliderRow
                label="Icon Size"
                value={settings.iconSize}
                min={32}
                max={56}
                step={2}
                displayValue={`${settings.iconSize} px`}
                onChange={(v) => patch({ iconSize: v })}
              />
              <ToggleSwitch
                label="Show Reflection"
                checked={settings.reflectionEnabled}
                onChange={(v) => patch({ reflectionEnabled: v })}
              />
              {settings.reflectionEnabled && (
                <SliderRow
                  label="Reflection Intensity"
                  value={Math.round(settings.reflectionIntensity * 100)}
                  min={5}
                  max={65}
                  step={1}
                  displayValue={`${Math.round(
                    settings.reflectionIntensity * 100
                  )}%`}
                  onChange={(v) => patch({ reflectionIntensity: v / 100 })}
                />
              )}
            </div>
          </div>
        )}

        {activeTab === "layout" && (
          <div className="dock-sliders-stack">
            <SliderRow
              label="Dock Size"
              value={settings.dockScale}
              min={0.75}
              max={1.25}
              step={0.05}
              displayValue={`${settings.dockScale.toFixed(2)}x`}
              onChange={(v) => patch({ dockScale: v })}
            />
            <SliderRow
              label="Icon Spacing"
              value={settings.iconSpacing}
              min={6}
              max={24}
              step={1}
              displayValue={`${settings.iconSpacing} px`}
              onChange={(v) => patch({ iconSpacing: v })}
            />
            <div className="dock-min-row">
              <span className="dock-min-label">Dock Position</span>
              <div className="dock-seg-inline">
                <span className="dock-seg-btn is-active">Bottom</span>
              </div>
              <span className="dock-min-val">Edge</span>
            </div>
            <div className="dock-min-row">
              <span className="dock-min-label">Alignment</span>
              <div className="dock-seg-inline">
                {(["left", "center", "right"] as DockAlignment[]).map((al) => (
                  <button
                    key={al}
                    type="button"
                    className={`dock-seg-btn ${
                      settings.alignment === al ? "is-active" : ""
                    }`}
                    onClick={() => patch({ alignment: al })}
                  >
                    {al.charAt(0).toUpperCase() + al.slice(1)}
                  </button>
                ))}
              </div>
              <span className="dock-min-val" />
            </div>
            <SliderRow
              label="Bottom Distance"
              value={settings.bottomOffset}
              min={4}
              max={36}
              step={1}
              displayValue={`${settings.bottomOffset} px`}
              onChange={(v) => patch({ bottomOffset: v })}
            />
            <SliderRow
              label="Max Dock Width"
              value={settings.maxWidth}
              min={420}
              max={1400}
              step={20}
              displayValue={`${settings.maxWidth} px`}
              onChange={(v) => patch({ maxWidth: v })}
            />
          </div>
        )}

        {activeTab === "behaviour" && (
          <div className="dock-sliders-stack">
            <ToggleSwitch
              label="Auto-Hide Dock"
              checked={settings.autoHide}
              onChange={(v) => patch({ autoHide: v })}
            />
            <SliderRow
              label="Reveal Sensitivity"
              value={settings.revealSensitivityPx}
              min={2}
              max={16}
              step={1}
              displayValue={`${settings.revealSensitivityPx} px`}
              onChange={(v) => patch({ revealSensitivityPx: v })}
            />
            <SliderRow
              label="Auto-Hide Delay"
              value={settings.autoHideDelayMs}
              min={80}
              max={800}
              step={20}
              displayValue={`${settings.autoHideDelayMs} ms`}
              onChange={(v) => patch({ autoHideDelayMs: v })}
            />
            <ToggleSwitch
              label="Icon Hover Animation"
              checked={settings.hoverEnabled}
              onChange={(v) => patch({ hoverEnabled: v })}
            />
            {settings.hoverEnabled && (
              <SliderRow
                label="Hover Scale"
                value={settings.hoverScale}
                min={1.0}
                max={1.25}
                step={0.02}
                displayValue={`${settings.hoverScale.toFixed(2)}x`}
                onChange={(v) => patch({ hoverScale: v })}
              />
            )}
            <ToggleSwitch
              label="Touch Interaction"
              checked={settings.touchTapEnabled}
              onChange={(v) => patch({ touchTapEnabled: v })}
            />
          </div>
        )}
      </div>

      {/* Application Management */}
      <div className="dock-panel-card dock-apps-card">
        <div className="dock-apps-header">
          <div>
            <h3>Applications</h3>
            <p>Pin favourites, reorder icons, or manage running apps.</p>
          </div>
          <button
            type="button"
            className="dock-primary-btn"
            onClick={() => {
              refreshAppsAndWindows();
              setShowAddPicker((v) => !v);
            }}
          >
            {showAddPicker ? <X size={14} /> : <Plus size={14} />}
            {showAddPicker ? "Close" : "Add Application"}
          </button>
        </div>

        {/* Search + Filter */}
        <div className="dock-apps-toolbar">
          <div className="dock-search-box">
            <Search size={14} />
            <input
              type="text"
              placeholder="Search applications..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="dock-seg-inline">
            {(["all", "pinned", "available"] as AppFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                className={`dock-seg-btn ${appFilter === f ? "is-active" : ""}`}
                onClick={() => setAppFilter(f)}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Add Application Picker */}
        {showAddPicker && (
          <div className="dock-add-picker">
            <span className="dock-section-sub">Installed &amp; System Apps</span>
            <div className="dock-available-grid">
              {availableApps
                .filter(
                  (a) => !query || a.name.toLowerCase().includes(query)
                )
                .map((app) => {
                  const added = isInDock(app);
                  return (
                    <div key={`${app.name}-${app.target}`} className="dock-avail-item">
                      <AppIcon name={app.name} target={app.target} size={32} />
                      <div className="dock-avail-meta">
                        <span className="dock-avail-name">{app.name}</span>
                        <span className="dock-avail-cat">{app.category}</span>
                      </div>
                      <button
                        type="button"
                        disabled={added}
                        className={`dock-small-btn ${added ? "is-added" : ""}`}
                        onClick={() => handleAddApp(app)}
                      >
                        {added ? "In Dock" : "Add"}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Current Dock Applications (Drag & Drop + Pin/Remove) */}
        {appFilter !== "available" && (
          <div className="dock-apps-list">
            {filteredDockApps.map((fav, idx) => {
              const isPinned = fav.pinned !== false;
              const runningWin = findMatchingWindow(fav, openWindows);
              return (
                <div
                  key={fav.id}
                  draggable
                  onDragStart={() => setDraggedId(fav.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOn(fav.id)}
                  onDragEnd={() => setDraggedId(null)}
                  className={`dock-app-row ${
                    draggedId === fav.id ? "is-dragging" : ""
                  }`}
                >
                  <span className="dock-drag-handle" title="Drag to reorder">
                    <GripVertical size={14} />
                  </span>
                  <AppIcon
                    name={fav.name}
                    target={fav.target}
                    iconDataUrl={runningWin?.icon_data_url ?? null}
                    size={32}
                  />
                  <div className="dock-app-meta">
                    <span className="dock-app-name">{fav.name}</span>
                    <div className="dock-app-badges">
                      <span
                        className={`dock-status-tag ${
                          isPinned ? "tag-pinned" : "tag-unpinned"
                        }`}
                      >
                        {isPinned ? "Pinned" : "Unpinned"}
                      </span>
                      {runningWin && (
                        <span className="dock-status-tag tag-running">
                          Running
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="dock-row-actions">
                    <button
                      type="button"
                      className="dock-icon-action"
                      onClick={() => moveApp(idx, -1)}
                      disabled={idx === 0}
                      title="Move left"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="dock-icon-action"
                      onClick={() => moveApp(idx, 1)}
                      disabled={idx === favorites.length - 1}
                      title="Move right"
                    >
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      className={`dock-icon-action ${isPinned ? "is-pinned" : ""}`}
                      onClick={() => handleTogglePin(fav.id)}
                      title={isPinned ? "Unpin from dock" : "Pin to dock"}
                    >
                      {isPinned ? <Pin size={14} /> : <PinOff size={14} />}
                    </button>
                    <button
                      type="button"
                      className="dock-icon-action danger"
                      onClick={() => handleRemoveApp(fav.id)}
                      title="Remove from dock"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredDockApps.length === 0 && (
              <p className="dock-empty-msg">No matching dock applications.</p>
            )}
          </div>
        )}

        {/* Available filter view */}
        {appFilter === "available" && (
          <div className="dock-available-grid" style={{ marginTop: 10 }}>
            {filteredAvailableApps.map((app) => {
              const added = isInDock(app);
              return (
                <div key={`${app.name}-${app.target}`} className="dock-avail-item">
                  <AppIcon name={app.name} target={app.target} size={32} />
                  <div className="dock-avail-meta">
                    <span className="dock-avail-name">{app.name}</span>
                    <span className="dock-avail-cat">{app.category}</span>
                  </div>
                  <button
                    type="button"
                    disabled={added}
                    className={`dock-small-btn ${added ? "is-added" : ""}`}
                    onClick={() => handleAddApp(app)}
                  >
                    {added ? "In Dock" : "Add"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
