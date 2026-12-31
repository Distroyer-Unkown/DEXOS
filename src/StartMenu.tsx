import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Layers, Search, Settings, Sparkles } from "lucide-react";
import AppIcon from "./AppIcons";
import {
  AvailableApp,
  DockConfig,
  FavoriteApp,
  findMatchingWindow,
  OpenWindowCard,
} from "./dockSettings";

const RECENT_KEY = "dexos_recent_apps_v1";

interface RecentEntry {
  name: string;
  target: string;
  ts: number;
}

function loadRecents(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecent(name: string, target: string) {
  try {
    const next = [
      { name, target, ts: Date.now() },
      ...loadRecents().filter((r) => r.target !== target),
    ].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export default function StartMenu() {
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<FavoriteApp[]>([]);
  const [allApps, setAllApps] = useState<AvailableApp[]>([]);
  const [openWindows, setOpenWindows] = useState<OpenWindowCard[]>([]);
  const [recents, setRecents] = useState<RecentEntry[]>(() => loadRecents());

  useEffect(() => {
    document.body.classList.add("startmenu-mode");
    invoke<DockConfig>("get_dock_config")
      .then((c) => setFavorites(c.favorites))
      .catch(() => {});
    invoke<AvailableApp[]>("list_available_apps")
      .then(setAllApps)
      .catch(() => {});
    invoke<OpenWindowCard[]>("list_open_windows")
      .then(setOpenWindows)
      .catch(() => {});

    let unlistenCfg: (() => void) | undefined;
    let unlistenState: (() => void) | undefined;
    listen<DockConfig>("dock-config-updated", (e) => {
      setFavorites(e.payload.favorites);
    }).then((fn) => {
      unlistenCfg = fn;
    });
    listen<boolean>("start-menu-state", (e) => {
      if (e.payload) {
        invoke<OpenWindowCard[]>("list_open_windows")
          .then(setOpenWindows)
          .catch(() => {});
      }
    }).then((fn) => {
      unlistenState = fn;
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        invoke("close_start_menu").catch(() => {});
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.classList.remove("startmenu-mode");
      unlistenCfg?.();
      unlistenState?.();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const launch = (name: string, target: string) => {
    saveRecent(name, target);
    setRecents(loadRecents());
    const match = findMatchingWindow(
      { id: name, name, target },
      openWindows
    );
    if (match) {
      invoke("activate_window", { hwnd: match.hwnd }).catch(() => {});
    } else {
      invoke("launch_app", { target }).catch(() => {});
    }
    invoke("close_start_menu").catch(() => {});
  };

  const q = query.trim().toLowerCase();

  const pinnedApps = useMemo(
    () =>
      favorites.filter(
        (f) => f.pinned !== false && (!q || f.name.toLowerCase().includes(q))
      ),
    [favorites, q]
  );

  const filteredAll = useMemo(
    () =>
      allApps.filter((a) => !q || a.name.toLowerCase().includes(q)),
    [allApps, q]
  );

  const filteredRecents = useMemo(
    () =>
      recents.filter((r) => !q || r.name.toLowerCase().includes(q)),
    [recents, q]
  );

  return (
    <div className="startmenu-root">
      <div className="startmenu-panel">
        {/* Search */}
        <div className="startmenu-search">
          <Search size={15} />
          <input
            type="text"
            autoFocus
            placeholder="Search applications..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="startmenu-scroll">
          {/* Pinned */}
          <div className="startmenu-section">
            <div className="startmenu-sec-head">
              <span>Pinned</span>
            </div>
            <div className="startmenu-grid">
              {pinnedApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  className="startmenu-app-tile"
                  onClick={() => launch(app.name, app.target)}
                >
                  <AppIcon name={app.name} target={app.target} size={36} />
                  <span>{app.name}</span>
                </button>
              ))}
              {pinnedApps.length === 0 && (
                <p className="startmenu-empty">No matching pinned apps.</p>
              )}
            </div>
          </div>

          {/* Recently Used (when usage data exists) */}
          {filteredRecents.length > 0 && (
            <div className="startmenu-section">
              <div className="startmenu-sec-head">
                <span>Recently Used</span>
              </div>
              <div className="startmenu-recent-grid">
                {filteredRecents.map((item) => (
                  <button
                    key={item.target}
                    type="button"
                    className="startmenu-recent-row"
                    onClick={() => launch(item.name, item.target)}
                  >
                    <AppIcon name={item.name} target={item.target} size={26} />
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* All Applications */}
          <div className="startmenu-section">
            <div className="startmenu-sec-head">
              <span>All Applications</span>
            </div>
            <div className="startmenu-grid">
              {filteredAll.map((app) => (
                <button
                  key={`${app.name}-${app.target}`}
                  type="button"
                  className="startmenu-app-tile"
                  onClick={() => launch(app.name, app.target)}
                >
                  <AppIcon name={app.name} target={app.target} size={34} />
                  <span>{app.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="startmenu-footer">
          <div className="startmenu-profile">
            <div className="startmenu-avatar">
              <Sparkles size={13} />
            </div>
            <div>
              <span className="startmenu-user">DEXOS</span>
              <span className="startmenu-role">Desktop Shell</span>
            </div>
          </div>

          <div className="startmenu-actions">
            <button
              type="button"
              className="startmenu-act-btn"
              onClick={() => {
                invoke("open_task_switcher").catch(() => {});
                invoke("close_start_menu").catch(() => {});
              }}
              title="Task Deck"
            >
              <Layers size={14} />
            </button>
            <button
              type="button"
              className="startmenu-act-btn"
              onClick={() => {
                invoke("open_main_window").catch(() => {});
                invoke("close_start_menu").catch(() => {});
              }}
              title="DEXOS Settings"
            >
              <Settings size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
