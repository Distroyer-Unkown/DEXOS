import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import AppIcon from "./AppIcons";
import "./taskbar.css";

interface FavoriteApp {
  id: string;
  name: string;
  target: string;
}

interface DockConfig {
  favorites: FavoriteApp[];
}

interface OpenWindowCard {
  hwnd: number;
  title: string;
  app_name: string;
  is_minimized: boolean;
  is_active: boolean;
  icon_data_url?: string | null;
}

interface DockAppItem {
  key: string;
  label: string;
  runningHwnd: number | null;
  isActive: boolean;
  target?: string;
  iconDataUrl?: string | null;
}

export default function Taskbar() {
  const [expanded, setExpanded] = useState(false);
  const [favorites, setFavorites] = useState<FavoriteApp[]>([]);
  const [openWindows, setOpenWindows] = useState<OpenWindowCard[]>([]);
  const [focusOn, setFocusOn] = useState(false);
  const [notionOn, setNotionOn] = useState(false);

  useEffect(() => {
    document.body.classList.add("taskbar-mode");
    return () => document.body.classList.remove("taskbar-mode");
  }, []);

  const refreshLiveState = useCallback(() => {
    invoke<OpenWindowCard[]>("list_open_windows")
      .then(setOpenWindows)
      .catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "focus" })
      .then(setFocusOn)
      .catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "notion" })
      .then(setNotionOn)
      .catch(() => {});
  }, []);

  useEffect(() => {
    invoke<DockConfig>("get_dock_config")
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});

    let unlistenExpand: (() => void) | undefined;
    let unlistenCfg: (() => void) | undefined;

    listen<boolean>("taskbar-expand", (event) => {
      setExpanded(event.payload);
      if (event.payload) {
        refreshLiveState();
      }
    }).then((fn) => {
      unlistenExpand = fn;
    });

    listen<DockConfig>("dock-config-updated", (event) => {
      setFavorites(event.payload.favorites);
    }).then((fn) => {
      unlistenCfg = fn;
    });

    return () => {
      unlistenExpand?.();
      unlistenCfg?.();
    };
  }, [refreshLiveState]);

  const dockItems: DockAppItem[] = useMemo(() => {
    const matchedHwnds = new Set<number>();
    const items: DockAppItem[] = favorites.map((fav) => {
      const needle = fav.name.toLowerCase();
      const targetStem =
        fav.target
          .toLowerCase()
          .replace(".exe", "")
          .split(/[\\/]/)
          .pop() || "";

      const match = openWindows.find((w) => {
        const appLower = w.app_name.toLowerCase();
        const titleLower = w.title.toLowerCase();
        return (
          appLower.includes(needle) ||
          titleLower.includes(needle) ||
          (targetStem.length > 2 && appLower.includes(targetStem))
        );
      });

      if (match) matchedHwnds.add(match.hwnd);

      return {
        key: fav.id,
        label: fav.name,
        runningHwnd: match ? match.hwnd : null,
        isActive: match ? match.is_active : false,
        target: fav.target,
        iconDataUrl: match?.icon_data_url ?? null,
      };
    });

    for (const win of openWindows) {
      if (matchedHwnds.has(win.hwnd)) continue;
      if (win.title === "DEXOS") continue;
      items.push({
        key: `win-${win.hwnd}`,
        label: win.app_name,
        runningHwnd: win.hwnd,
        isActive: win.is_active,
        iconDataUrl: win.icon_data_url ?? null,
      });
    }

    return items.slice(0, 10);
  }, [favorites, openWindows]);

  const handleAppClick = (item: DockAppItem) => {
    if (item.runningHwnd !== null) {
      invoke("activate_window", { hwnd: item.runningHwnd }).catch(() => {});
    } else if (item.target) {
      invoke("launch_app", { target: item.target }).catch(() => {});
    }
  };

  return (
    <div className={`taskbar-root ${expanded ? "is-expanded" : "is-hidden"}`}>
      <div className="glass-dock">
        <div className="dock-apps-strip">
          {dockItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`dock-app-btn ${item.isActive ? "is-active" : ""}`}
              onClick={() => handleAppClick(item)}
              aria-label={item.label}
            >
              <span className="dock-tooltip">{item.label}</span>
              <span className="dock-icon-slot">
                <AppIcon
                  name={item.label}
                  target={item.target}
                  iconDataUrl={item.iconDataUrl}
                  size={46}
                />
              </span>
              {item.runningHwnd !== null && <span className="dock-active-dot" />}
            </button>
          ))}
        </div>

        <div className="dock-divider" />

        <div className="dock-utils-strip">
          <button
            type="button"
            className="dock-app-btn"
            onClick={() => invoke("open_task_switcher").catch(() => {})}
            aria-label="Task Deck"
          >
            <span className="dock-tooltip">Task Deck</span>
            <span className="dock-icon-slot">
              <AppIcon name="Task Deck" size={46} />
            </span>
          </button>

          <button
            type="button"
            className={`dock-app-btn ${focusOn ? "is-active" : ""}`}
            onClick={() =>
              invoke<boolean>(
                focusOn ? "animate_close_widget" : "animate_open_widget",
                { id: "focus", origin: "dock" }
              )
                .then((res) => setFocusOn(focusOn ? false : res))
                .catch(() => {})
            }
            aria-label="Focus Mode"
          >
            <span className="dock-tooltip">Focus Mode</span>
            <span className="dock-icon-slot">
              <AppIcon name="Focus Mode" size={46} />
            </span>
            {focusOn && <span className="dock-active-dot" />}
          </button>

          <button
            type="button"
            className={`dock-app-btn ${notionOn ? "is-active" : ""}`}
            onClick={() =>
              invoke<boolean>(
                notionOn ? "animate_close_widget" : "animate_open_widget",
                { id: "notion", origin: "dock" }
              )
                .then((res) => setNotionOn(notionOn ? false : res))
                .catch(() => {})
            }
            aria-label="Notion"
          >
            <span className="dock-tooltip">Notion</span>
            <span className="dock-icon-slot">
              <AppIcon name="Notion" size={46} />
            </span>
            {notionOn && <span className="dock-active-dot" />}
          </button>

          <button
            type="button"
            className="dock-app-btn"
            onClick={() => invoke("open_main_window").catch(() => {})}
            aria-label="DEXOS Hub"
          >
            <span className="dock-tooltip">DEXOS Hub</span>
            <span className="dock-icon-slot">
              <AppIcon name="DEXOS Hub" size={46} />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
