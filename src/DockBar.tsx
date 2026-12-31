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
  startMenuOpen?: boolean;
  onStartClick?: () => void;
}

function CustomStartMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <defs>
        <linearGradient id="dexStartGlass" x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(129, 140, 248, 0.34)" />
          <stop offset="100%" stopColor="rgba(30, 41, 59, 0.72)" />
        </linearGradient>
        <linearGradient id="dexStartPrism" x1="14" y1="12" x2="34" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <rect
        x="3"
        y="3"
        width="42"
        height="42"
        rx="12"
        fill="url(#dexStartGlass)"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.2"
      />
      <circle
        cx="24"
        cy="24"
        r="11.5"
        stroke="rgba(165, 180, 252, 0.38)"
        strokeWidth="1.4"
      />
      <path
        d="M24 12.5L32.5 24L24 35.5L15.5 24L24 12.5Z"
        fill="url(#dexStartPrism)"
      />
      <circle cx="24" cy="24" r="3.1" fill="#0F172A" />
    </svg>
  );
}

export default function DockBar({
  settings,
  expanded,
  apps,
  utils,
  previewMode = false,
  startMenuOpen = false,
  onStartClick,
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
          <button
            type="button"
            className={`dock-app-btn dock-start-btn ${
              startMenuOpen ? "is-active" : ""
            }`}
            onClick={onStartClick}
            aria-label="DEXOS Start"
          >
            <span className="dock-tooltip">Start</span>
            <span className="dock-icon-slot">
              <CustomStartMark size={settings.iconSize} />
            </span>
            {startMenuOpen && <span className="dock-active-dot" />}
          </button>

          <div className="dock-divider" />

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
