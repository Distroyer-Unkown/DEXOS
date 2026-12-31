import { invoke } from "@tauri-apps/api/core";
import { ShortcutBinding } from "./types";

export function createDesktopShortcuts(): ShortcutBinding[] {
  return [
    {
      id: "global-open-task-switcher",
      key: "k",
      code: "KeyK",
      ctrl: true,
      alt: true,
      context: "global",
      allowInInput: false,
      description: "Open Deck-of-Cards Task Manager (Ctrl+Alt+K)",
      handler: () => {
        invoke("open_task_switcher").catch(() => {});
        return true;
      },
    },
  ];
}

export function createWindowShortcuts(actions: {
  onClose: () => void;
  onMinimize: () => void;
}): ShortcutBinding[] {
  return [
    {
      id: "window-close-esc",
      key: "Escape",
      context: "app",
      allowInInput: false,
      description: "Close active widget window",
      handler: () => {
        actions.onClose();
        return true;
      },
    },
    {
      id: "window-minimize-ctrl-m",
      key: "m",
      code: "KeyM",
      ctrl: true,
      context: "app",
      allowInInput: false,
      description: "Minimize active widget window",
      handler: () => {
        actions.onMinimize();
        return true;
      },
    },
  ];
}

export function createTaskManagerShortcuts(actions: {
  onNext: () => void;
  onPrev: () => void;
  onActivate: () => void;
  onDismiss: () => void;
  onToggleSpread: () => void;
}): ShortcutBinding[] {
  return [
    {
      id: "tm-dismiss-esc",
      key: "Escape",
      context: "task_manager",
      allowInInput: true,
      description: "Dismiss task manager",
      handler: () => {
        actions.onDismiss();
        return true;
      },
    },
    {
      id: "tm-activate-enter",
      key: "Enter",
      context: "task_manager",
      allowInInput: true,
      description: "Activate selected application card",
      handler: () => {
        actions.onActivate();
        return true;
      },
    },
    {
      id: "tm-next-tab",
      key: "Tab",
      shift: false,
      context: "task_manager",
      allowInInput: true,
      description: "Select next card (Tab)",
      handler: () => {
        actions.onNext();
        return true;
      },
    },
    {
      id: "tm-prev-shift-tab",
      key: "Tab",
      shift: true,
      context: "task_manager",
      allowInInput: true,
      description: "Select previous card (Shift+Tab)",
      handler: () => {
        actions.onPrev();
        return true;
      },
    },
    {
      id: "tm-next-arrow",
      key: "ArrowRight",
      context: "task_manager",
      allowInInput: true,
      description: "Select next card (ArrowRight)",
      handler: () => {
        actions.onNext();
        return true;
      },
    },
    {
      id: "tm-prev-arrow",
      key: "ArrowLeft",
      context: "task_manager",
      allowInInput: true,
      description: "Select previous card (ArrowLeft)",
      handler: () => {
        actions.onPrev();
        return true;
      },
    },
    {
      id: "tm-next-ctrl-space",
      key: " ",
      code: "Space",
      ctrl: true,
      shift: false,
      context: "task_manager",
      allowInInput: true,
      description: "Select next card (Ctrl+Space)",
      handler: () => {
        actions.onNext();
        return true;
      },
    },
    {
      id: "tm-prev-ctrl-shift-space",
      key: " ",
      code: "Space",
      ctrl: true,
      shift: true,
      context: "task_manager",
      allowInInput: true,
      description: "Select previous card (Ctrl+Shift+Space)",
      handler: () => {
        actions.onPrev();
        return true;
      },
    },
    {
      id: "tm-toggle-spread",
      key: "e",
      code: "KeyE",
      context: "task_manager",
      allowInInput: false,
      description: "Toggle Deck / Spread mode",
      handler: () => {
        actions.onToggleSpread();
        return true;
      },
    },
  ];
}
