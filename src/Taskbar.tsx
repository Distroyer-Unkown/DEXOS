import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import DockBar, { DockBarApp, DockBarUtil } from "./DockBar";
import { DEFAULT_DOCK_SETTINGS, DockSettings } from "./dockSettings";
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

export default function Taskbar() {
  const [expanded, setExpanded] = useState(false);
  const [settings, setSettings] = useState<DockSettings>(DEFAULT_DOCK_SETTINGS);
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
    invoke<DockSettings>("get_dock_settings")
      .then((s) => {
        setSettings(s);
        if (!s.autoHide) setExpanded(true);
      })
      .catch(() => {});

    invoke<DockConfig>("get_dock_config")
      .then((cfg) => setFavorites(cfg.favorites))
      .catch(() => {});

    let unlistenExpand: (() => void) | undefined;
    let unlistenCfg: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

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

    listen<DockSettings>("dock-settings-updated", (event) => {
      setSettings(event.payload);
      if (!event.payload.autoHide) {
        setExpanded(true);
      }
    }).then((fn) => {
      unlistenSettings = fn;
    });

    return () => {
      unlistenExpand?.();
      unlistenCfg?.();
      unlistenSettings?.();
    };
  }, [refreshLiveState]);

  const apps: DockBarApp[] = useMemo(() => {
    const matchedHwnds = new Set<number>();
    const list: DockBarApp[] = favorites.map((fav) => {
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
        isRunning: Boolean(match),
        isActive: match ? match.is_active : false,
        target: fav.target,
        iconDataUrl: match?.icon_data_url ?? null,
        onClick: () => {
          if (match) {
            invoke("activate_window", { hwnd: match.hwnd }).catch(() => {});
          } else {
            invoke("launch_app", { target: fav.target }).catch(() => {});
          }
        },
      };
    });

    for (const win of openWindows) {
      if (matchedHwnds.has(win.hwnd)) continue;
      if (win.title === "DEXOS") continue;
      list.push({
        key: `win-${win.hwnd}`,
        label: win.app_name,
        isRunning: true,
        isActive: win.is_active,
        iconDataUrl: win.icon_data_url ?? null,
        onClick: () => {
          invoke("activate_window", { hwnd: win.hwnd }).catch(() => {});
        },
      });
    }

    return list.slice(0, 9);
  }, [favorites, openWindows]);

  const utils: DockBarUtil[] = useMemo(
    () => [
      {
        key: "util-deck",
        label: "Task Deck",
        onClick: () => invoke("open_task_switcher").catch(() => {}),
      },
      {
        key: "util-focus",
        label: "Focus Mode",
        isActive: focusOn,
        onClick: () =>
          invoke<boolean>(
            focusOn ? "animate_close_widget" : "animate_open_widget",
            { id: "focus", origin: "dock" }
          )
            .then((res) => setFocusOn(focusOn ? false : res))
            .catch(() => {}),
      },
      {
        key: "util-notion",
        label: "Notion",
        isActive: notionOn,
        onClick: () =>
          invoke<boolean>(
            notionOn ? "animate_close_widget" : "animate_open_widget",
            { id: "notion", origin: "dock" }
          )
            .then((res) => setNotionOn(notionOn ? false : res))
            .catch(() => {}),
      },
      {
        key: "util-hub",
        label: "DEXOS Hub",
        onClick: () => invoke("open_main_window").catch(() => {}),
      },
    ],
    [focusOn, notionOn]
  );

  return (
    <div className="taskbar-root">
      <DockBar
        settings={settings}
        expanded={expanded || !settings.autoHide}
        apps={apps}
        utils={utils}
      />
    </div>
  );
}
