export type SettingsCategoryId =
  | "home"
  | "general"
  | "appearance"
  | "desktop"
  | "dock"
  | "startmenu"
  | "windows"
  | "connectivity"
  | "applications"
  | "notifications"
  | "sound"
  | "security"
  | "storage"
  | "sysmon"
  | "personalization"
  | "about";

export interface SettingsCategoryMeta {
  id: SettingsCategoryId;
  title: string;
  description: string;
  keywords: string[];
}

export const SETTINGS_CATEGORIES: SettingsCategoryMeta[] = [
  {
    id: "general",
    title: "General",
    description: "OS info, region, language, and reversible Windows tweaks",
    keywords: ["language", "date", "time", "region", "startup", "tweaks", "audit"],
  },
  {
    id: "appearance",
    title: "Appearance",
    description: "Blur effects, animations, folder icons, and visual style",
    keywords: ["theme", "dark", "accent", "blur", "transparency", "animation", "folder icon"],
  },
  {
    id: "desktop",
    title: "Desktop",
    description: "Desktop icons, widgets, Liquid Notch, and split-screen views",
    keywords: ["icons", "widgets", "focus", "notion", "notch", "split screen", "workspace"],
  },
  {
    id: "dock",
    title: "Dock / Taskbar",
    description: "Floating glass dock appearance, reflection, and pinned apps",
    keywords: ["dock", "taskbar", "reflection", "auto-hide", "pin", "icon size", "spacing"],
  },
  {
    id: "startmenu",
    title: "Start Menu",
    description: "Custom Start Menu search, pinned apps, and recent history",
    keywords: ["start", "launcher", "pinned", "recent", "search"],
  },
  {
    id: "windows",
    title: "Windows",
    description: "Window open animations, Task Deck switcher, and focus",
    keywords: ["window", "animation", "task deck", "switcher", "minimize", "maximize"],
  },
  {
    id: "connectivity",
    title: "Network & Connectivity",
    description: "Wi-Fi status, Bluetooth devices, and Windows network shortcuts",
    keywords: ["wifi", "wi-fi", "bluetooth", "network", "internet", "devices"],
  },
  {
    id: "applications",
    title: "Applications",
    description: "Installed & registered apps, launching, and dock membership",
    keywords: ["apps", "installed", "launch", "default", "registry"],
  },
  {
    id: "notifications",
    title: "Notifications",
    description: "Motion Island alerts and browser notification permissions",
    keywords: ["notifications", "alerts", "island", "do not disturb"],
  },
  {
    id: "sound",
    title: "Sound & Media",
    description: "Live media playback controls and audio session status",
    keywords: ["sound", "audio", "media", "music", "play", "pause", "volume"],
  },
  {
    id: "security",
    title: "Security & Privacy",
    description: "App permissions, DPAPI protection, and security event log",
    keywords: ["security", "privacy", "permissions", "dpapi", "audit", "events"],
  },
  {
    id: "storage",
    title: "Storage & Files",
    description: "Safe System Cleaner, Quarantine Vault, and browser storage",
    keywords: ["storage", "cleaner", "temp", "cache", "quarantine", "files", "disk"],
  },
  {
    id: "sysmon",
    title: "System Monitor",
    description: "Live CPU, RAM, GPU, disk, battery, and network telemetry",
    keywords: ["cpu", "ram", "memory", "gpu", "battery", "monitor", "performance"],
  },
  {
    id: "personalization",
    title: "Personalization",
    description: "Local display name and personal shell preferences",
    keywords: ["profile", "name", "avatar", "personalization"],
  },
  {
    id: "about",
    title: "About System",
    description: "DEXOS version, build info, and local update checker",
    keywords: ["about", "version", "updates", "github", "credits", "winget"],
  },
];

const RECENT_SETTINGS_KEY = "dexos_recent_settings_v1";

export function loadRecentSettings(): SettingsCategoryId[] {
  try {
    const raw = localStorage.getItem(RECENT_SETTINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function recordRecentSetting(id: SettingsCategoryId) {
  if (id === "home") return;
  try {
    const next = [id, ...loadRecentSettings().filter((x) => x !== id)].slice(0, 4);
    localStorage.setItem(RECENT_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}
