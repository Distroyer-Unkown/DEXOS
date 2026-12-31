import {
  Activity,
  AppWindow,
  Bell,
  FolderOpen,
  HardDrive,
  Home,
  Info,
  LayoutGrid,
  Monitor,
  Palette,
  PanelBottom,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  Volume2,
  Wifi,
  X,
} from "lucide-react";
import { SETTINGS_CATEGORIES, SettingsCategoryId } from "./settingsRegistry";

export function getCategoryIcon(id: SettingsCategoryId) {
  switch (id) {
    case "home":
      return Home;
    case "general":
      return Settings;
    case "appearance":
      return Palette;
    case "desktop":
      return Monitor;
    case "dock":
      return PanelBottom;
    case "startmenu":
      return LayoutGrid;
    case "windows":
      return AppWindow;
    case "connectivity":
      return Wifi;
    case "applications":
      return FolderOpen;
    case "notifications":
      return Bell;
    case "sound":
      return Volume2;
    case "security":
      return ShieldCheck;
    case "storage":
      return HardDrive;
    case "sysmon":
      return Activity;
    case "personalization":
      return User;
    case "about":
      return Info;
  }
}

interface SettingsSidebarProps {
  active: SettingsCategoryId;
  onSelect: (id: SettingsCategoryId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export default function SettingsSidebar({
  active,
  onSelect,
  mobileOpen,
  onCloseMobile,
}: SettingsSidebarProps) {
  const handlePick = (id: SettingsCategoryId) => {
    onSelect(id);
    onCloseMobile();
  };

  return (
    <aside className={`settings-sidebar ${mobileOpen ? "is-open" : ""}`}>
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <Sparkles size={16} />
        </div>
        <div>
          <span className="sidebar-title">DEXOS</span>
          <span className="sidebar-sub">Control Center</span>
        </div>
        <button
          type="button"
          className="sidebar-mobile-close"
          onClick={onCloseMobile}
          aria-label="Close navigation"
        >
          <X size={16} />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Settings Navigation">
        <button
          type="button"
          className={`sidebar-nav-item ${active === "home" ? "is-active" : ""}`}
          onClick={() => handlePick("home")}
        >
          <Home size={16} />
          <span>Home</span>
        </button>

        <div className="sidebar-divider" />

        {SETTINGS_CATEGORIES.map((cat) => {
          const Icon = getCategoryIcon(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              className={`sidebar-nav-item ${active === cat.id ? "is-active" : ""}`}
              onClick={() => handlePick(cat.id)}
            >
              <Icon size={16} />
              <span>{cat.title}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
