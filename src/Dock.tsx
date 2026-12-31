import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  AppWindow,
  Columns2,
  ExternalLink,
  FileText,
  LayoutGrid,
  Play,
  Settings2,
  Timer,
} from "lucide-react";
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

type SegmentId = "apps" | "splits" | "widgets" | null;

export default function Dock() {
  const [expanded, setExpanded] = useState(false);
  const [activeSegment, setActiveSegment] = useState<SegmentId>(null);
  const [config, setConfig] = useState<DockConfig>({
    favorites: [],
    split_views: [],
  });
  const [focusOn, setFocusOn] = useState(false);
  const [notionOn, setNotionOn] = useState(false);

  useEffect(() => {
    document.body.classList.add("dock-mode");
    return () => document.body.classList.remove("dock-mode");
  }, []);

  const refreshWidgetStates = () => {
    invoke<boolean>("is_widget_visible", { id: "focus" })
      .then(setFocusOn)
      .catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "notion" })
      .then(setNotionOn)
      .catch(() => {});
  };

  useEffect(() => {
    invoke<DockConfig>("get_dock_config").then(setConfig).catch(() => {});
    refreshWidgetStates();

    let unlistenExpand: (() => void) | undefined;
    let unlistenConfig: (() => void) | undefined;

    listen<boolean>("dock-expand", (event) => {
      setExpanded(event.payload);
      if (event.payload) {
        refreshWidgetStates();
      } else {
        setActiveSegment(null);
      }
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

  const toggleWidget = (id: "focus" | "notion", current: boolean) => {
    invoke<boolean>("set_widget_visible", { id, visible: !current })
      .then((res) => {
        if (id === "focus") setFocusOn(res);
        if (id === "notion") setNotionOn(res);
      })
      .catch(() => {});
  };

  return (
    <div className={`dock-root ${expanded ? "is-expanded" : "is-hidden"}`}>
      <div
        className="semi-notch"
        onMouseLeave={() => setActiveSegment(null)}
      >
        <div className="dock-peek-lip" />

        {/* Segment 1: Favorite Apps */}
        <div
          className={`notch-segment seg-top ${
            activeSegment === "apps" ? "is-hovered" : ""
          }`}
          onMouseEnter={() => setActiveSegment("apps")}
        >
          <div className="seg-summary">
            <AppWindow size={15} />
            <span>Apps</span>
            <span className="seg-count">{config.favorites.length}</span>
          </div>

          <div className="seg-drawer">
            <div className="seg-list">
              {config.favorites.length === 0 ? (
                <span className="dock-empty">No favorite apps</span>
              ) : (
                config.favorites.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    className="dock-item"
                    onClick={() =>
                      invoke("launch_app", { target: app.target }).catch(
                        () => {}
                      )
                    }
                  >
                    <span className="dock-item-name">{app.name}</span>
                    <ExternalLink size={12} className="dock-item-icon" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Segment 2: Saved Split-Screen Views */}
        <div
          className={`notch-segment seg-mid ${
            activeSegment === "splits" ? "is-hovered" : ""
          }`}
          onMouseEnter={() => setActiveSegment("splits")}
        >
          <div className="seg-summary">
            <Columns2 size={15} />
            <span>Split Views</span>
            <span className="seg-count">{config.split_views.length}</span>
          </div>

          <div className="seg-drawer">
            <div className="seg-list">
              {config.split_views.length === 0 ? (
                <span className="dock-empty">No saved splits</span>
              ) : (
                config.split_views.map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    className="dock-item"
                    onClick={() =>
                      invoke("apply_split_view", { id: view.id }).catch(
                        () => {}
                      )
                    }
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

        {/* Segment 3: Widgets & Hub */}
        <div
          className={`notch-segment seg-bot ${
            activeSegment === "widgets" ? "is-hovered" : ""
          }`}
          onMouseEnter={() => setActiveSegment("widgets")}
        >
          <div className="seg-summary">
            <LayoutGrid size={15} />
            <span>Widgets</span>
            <button
              type="button"
              className="dock-hub-btn"
              onClick={(e) => {
                e.stopPropagation();
                invoke("open_main_window").catch(() => {});
              }}
              title="Open DEXOS Hub"
            >
              <Settings2 size={11} />
            </button>
          </div>

          <div className="seg-drawer">
            <div className="seg-list">
              <button
                type="button"
                className={`dock-item ${focusOn ? "is-on" : ""}`}
                onClick={() => toggleWidget("focus", focusOn)}
              >
                <span className="dock-split-info">
                  <Timer size={12} />
                  <span className="dock-item-name">Focus Mode</span>
                </span>
                <span className="dock-split-ratio">
                  {focusOn ? "On" : "Off"}
                </span>
              </button>
              <button
                type="button"
                className={`dock-item ${notionOn ? "is-on" : ""}`}
                onClick={() => toggleWidget("notion", notionOn)}
              >
                <span className="dock-split-info">
                  <FileText size={12} />
                  <span className="dock-item-name">Notion Tasks</span>
                </span>
                <span className="dock-split-ratio">
                  {notionOn ? "On" : "Off"}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
