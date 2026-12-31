import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import App from "./App";
import Dock from "./Dock";
import FocusWidget from "./FocusWidget";
import Island from "./Island";
import NotionWidget from "./NotionWidget";
import TaskManagerController from "./switcher/TaskManagerController";
import { keyboardShortcutManager } from "./keyboard/KeyboardShortcutManager";
import { createDesktopShortcuts } from "./keyboard/controllers";
import "./styles.css";

keyboardShortcutManager.registerMany(createDesktopShortcuts());

interface PerfCfg {
  reduced_blur: boolean;
  animations_enabled: boolean;
}

function applyPerfClasses(cfg: PerfCfg) {
  document.documentElement.classList.toggle("reduced-blur", cfg.reduced_blur);
  document.documentElement.classList.toggle(
    "reduced-anim",
    !cfg.animations_enabled
  );
}

invoke<PerfCfg>("get_performance_config").then(applyPerfClasses).catch(() => {});
listen<PerfCfg>("perf-config-changed", (e) => applyPerfClasses(e.payload)).catch(
  () => {}
);

const view = new URLSearchParams(window.location.search).get("view");

if (view) {
  document.body.classList.add("overlay-mode");
} else {
  document.body.classList.add("hub-mode");
}

function renderView() {
  switch (view) {
    case "island":
      return <Island />;
    case "dock":
      return <Dock />;
    case "focus":
      return <FocusWidget />;
    case "notion":
      return <NotionWidget />;
    case "switcher":
      return <TaskManagerController />;
    default:
      return <App />;
  }
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{renderView()}</React.StrictMode>
);
