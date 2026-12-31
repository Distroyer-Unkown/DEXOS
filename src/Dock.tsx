import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AppWindow, Columns2, ExternalLink, Play, Settings2 } from "lucide-react";
import "./dock.css";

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

export default function Dock() {
  const [expanded, setExpanded] = useState(false);
  const [config, setConfig] = useState<DockConfig>({
    favorites: [],
    split_views: [],
  });

  useEffect(() => {
    document.body.classList.add("dock-mode");
    return () => document.body.classList.remove("dock-mode");
  }, []);

  useEffect(() => {
    invoke<DockConfig>("get_dock_config")
      .then(setConfig)
      .catch(() => {});

    let unlistenExpand: (() => void) | undefined;
    let unlistenConfig: (() => void) | undefined;

    listen<boolean>("dock-expand", (event) => {
      setExpanded(event.payload);
    }).then((fn) => {
      unlistenExpand = fn;
    });

    listen<DockConfig>("dock-config-updated", (event) => {
      setConfig(event.payload);
    }).then((fn) => {
      unlistenConfig = fn;
    });

    return () => {
      unlistenExpand?.();
      unlistenConfig?.();
    };
  }, []);

  const handleLaunch = (target: string) => {
    invoke("launch_app", { target }).catch(() => {});
  };

  const handleSplit = (id: string) => {
    invoke("apply_split_view", { id }).catch(() => {});
  };

  return (
    <div className={`dock-root ${expanded ? "is-expanded" : "is-hidden"}`}>
      <div className="dock-notch">
        <div className="dock-peek-lip" />

        <div className="dock-header">
          <div className="dock-title">
            <span className="dock-dot" />
            <span>Quick Notch</span>
          </div>
          <button
            type="button"
            className="dock-hub-btn"
            onClick={() => invoke("open_main_window").catch(() => {})}
            title="Manage in DEXOS Hub"
          >
            <Settings2 size={12} />
          </button>
        </div>

        <div className="dock-scroll">
          <div className="dock-group">
            <div className="dock-group-label">
              <AppWindow size={11} />
              <span>Favorite Apps</span>
            </div>
            <div className="dock-list">
              {config.favorites.length === 0 ? (
                <span className="dock-empty">No favorite apps yet</span>
              ) : (
                config.favorites.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    className="dock-item"
                    onClick={() => handleLaunch(app.target)}
                  >
                    <span className="dock-item-name">{app.name}</span>
                    <ExternalLink size={12} className="dock-item-icon" />
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="dock-group">
            <div className="dock-group-label">
              <Columns2 size={11} />
              <span>Split Views</span>
            </div>
            <div className="dock-list">
              {config.split_views.length === 0 ? (
                <span className="dock-empty">No saved split views</span>
              ) : (
                config.split_views.map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    className="dock-item"
                    onClick={() => handleSplit(view.id)}
                  >
                    <div className="dock-split-info">
                      <span className="dock-item-name">{view.name}</span>
                      <span className="dock-split-ratio">
                        {view.left_ratio}/{100 - view.left_ratio}
                      </span>
                    </div>
                    <Play size={11} className="dock-item-icon" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
