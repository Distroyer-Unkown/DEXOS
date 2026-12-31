import AppIcon from "./AppIcons";
import { buildDockCssVars, DockSettings } from "./dockSettings";

export interface DockBarApp {
  key: string;
  label: string;
  isRunning: boolean;
  isActive: boolean;
  iconDataUrl?: string | null;
  target?: string;
  onClick: () => void;
}

export interface DockBarUtil {
  key: string;
  label: string;
  isActive?: boolean;
  onClick: () => void;
}

interface DockBarProps {
  settings: DockSettings;
  expanded: boolean;
  apps: DockBarApp[];
  utils: DockBarUtil[];
  previewMode?: boolean;
}

export default function DockBar({
  settings,
  expanded,
  apps,
  utils,
  previewMode = false,
}: DockBarProps) {
  const vars = buildDockCssVars(settings, expanded);

  return (
    <div
      className={`dock-anchor align-${settings.alignment} ${
        expanded ? "is-expanded" : "is-hidden"
      } ${previewMode ? "is-preview" : ""}`}
      style={vars}
    >
      <div className="glass-dock-wrap">
        {settings.reflectionEnabled && (
          <div className="glass-dock-reflection" aria-hidden="true" />
        )}

        <div className="glass-dock">
          <div className="dock-apps-strip">
            {apps.map((app) => (
              <button
                key={app.key}
                type="button"
                className={`dock-app-btn ${app.isActive ? "is-active" : ""}`}
                onClick={app.onClick}
                aria-label={app.label}
              >
                <span className="dock-tooltip">{app.label}</span>
                <span className="dock-icon-slot">
                  <AppIcon
                    name={app.label}
                    target={app.target}
                    iconDataUrl={app.iconDataUrl}
                    size={settings.iconSize}
                  />
                </span>
                {app.isRunning && <span className="dock-active-dot" />}
              </button>
            ))}
          </div>

          {utils.length > 0 && <div className="dock-divider" />}

          <div className="dock-utils-strip">
            {utils.map((util) => (
              <button
                key={util.key}
                type="button"
                className={`dock-app-btn ${util.isActive ? "is-active" : ""}`}
                onClick={util.onClick}
                aria-label={util.label}
              >
                <span className="dock-tooltip">{util.label}</span>
                <span className="dock-icon-slot">
                  <AppIcon name={util.label} size={settings.iconSize} />
                </span>
                {util.isActive && <span className="dock-active-dot" />}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
