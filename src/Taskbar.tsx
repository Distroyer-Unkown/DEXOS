import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import DockBar, { DockBarApp, DockBarUtil } from "./DockBar";
import {
  DEFAULT_DOCK_SETTINGS,
  DockConfig,
  DockSettings,
  FavoriteApp,
  findMatchingWindow,
  OpenWindowCard,
} from "./dockSettings";
import "./taskbar.css";

export default function Taskbar() {
  const [expanded, setExpanded] = useState(false);
  const [settings, setSettings] = useState<DockSettings>(DEFAULT_DOCK_SETTINGS);
  const [favorites, setFavorites] = useState<FavoriteApp[]>([]);
  const [openWindows, setOpenWindows] = useState<OpenWindowCard[]>([]);
  const [focusOn, setFocusOn] = useState(false);
  const [notionOn, setNotionOn] = useState(false);
  const [startMenuOpen, setStartMenuOpen] = useState(false);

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
    let unlistenStart: (() => void) | undefined;

    listen<boolean>("start-menu-state", (event) => {
      setStartMenuOpen(event.payload);
    }).then((fn) => {
      unlistenStart = fn;
    });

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
      unlistenStart?.();
    };
  }, [refreshLiveState]);

  const apps: DockBarApp[] = useMemo(() => {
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
        onClick: () => {
          if (match) {
            invoke("activate_window", { hwnd: match.hwnd }).catch(() => {});
          } else {
            invoke("launch_app", { target: fav.target }).catch(() => {});
          }
        },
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
        onClick: () => {
          invoke("activate_window", { hwnd: win.hwnd }).catch(() => {});
        },
      });
    }

    return list;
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
        startMenuOpen={startMenuOpen}
        onStartClick={() => invoke("toggle_start_menu").catch(() => {})}
      />
    </div>
  );
}
