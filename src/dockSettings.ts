import { CSSProperties } from "react";

export type DockAlignment = "left" | "center" | "right";
export type DockPresetId = "minimal" | "glass" | "dark" | "clear";

export interface FavoriteApp {
  id: string;
  name: string;
  target: string;
  pinned?: boolean;
}

export interface DockConfig {
  favorites: FavoriteApp[];
}

export interface AvailableApp {
  name: string;
  target: string;
  category: string;
}

export interface OpenWindowCard {
  hwnd: number;
  title: string;
  app_name: string;
  is_minimized: boolean;
  is_active: boolean;
  icon_data_url?: string | null;
}

export interface DockSettings {
  dockScale: number;
  iconSize: number;
  iconSpacing: number;
  paddingX: number;
  paddingY: number;
  bottomOffset: number;
  cornerRadius: number;
  maxWidth: number;
  bgOpacity: number;
  bgColor: string;
  blurIntensity: number;
  borderOpacity: number;
  borderWidth: number;
  shadowIntensity: number;
  shadowBlur: number;
  highlightIntensity: number;
  reflectionEnabled: boolean;
  reflectionIntensity: number;
  reflectionBlur: number;
  reflectionWidthPct: number;
  reflectionOffsetY: number;
  reflectionColor: string;
  reflectionFade: number;
  appearMs: number;
  disappearMs: number;
  hoverScale: number;
  hoverLift: number;
  hoverEnabled: boolean;
  revealSensitivityPx: number;
  autoHideDelayMs: number;
  alignment: DockAlignment;
  autoHide: boolean;
  touchTapEnabled: boolean;
}

export const DEFAULT_DOCK_SETTINGS: DockSettings = {
  dockScale: 1.0,
  iconSize: 44,
  iconSpacing: 12,
  paddingX: 14,
  paddingY: 8,
  bottomOffset: 14,
  cornerRadius: 17,
  maxWidth: 960,
  bgOpacity: 0.32,
  bgColor: "#0e121c",
  blurIntensity: 18,
  borderOpacity: 0.14,
  borderWidth: 1,
  shadowIntensity: 0.38,
  shadowBlur: 24,
  highlightIntensity: 0.14,
  reflectionEnabled: true,
  reflectionIntensity: 0.28,
  reflectionBlur: 8,
  reflectionWidthPct: 106,
  reflectionOffsetY: 12,
  reflectionColor: "#d2e2ff",
  reflectionFade: 76,
  appearMs: 240,
  disappearMs: 200,
  hoverScale: 1.1,
  hoverLift: 4,
  hoverEnabled: true,
  revealSensitivityPx: 5,
  autoHideDelayMs: 260,
  alignment: "center",
  autoHide: true,
  touchTapEnabled: true,
};

export const DOCK_PRESETS: Record<
  DockPresetId,
  { label: string; patch: Partial<DockSettings> }
> = {
  minimal: {
    label: "Minimal",
    patch: {
      bgOpacity: 0.3,
      bgColor: "#0e121c",
      blurIntensity: 16,
      cornerRadius: 18,
      borderOpacity: 0.12,
      borderWidth: 1,
      shadowIntensity: 0.34,
      highlightIntensity: 0.12,
      reflectionEnabled: true,
      reflectionIntensity: 0.24,
      reflectionBlur: 8,
    },
  },
  glass: {
    label: "Glass",
    patch: {
      bgOpacity: 0.38,
      bgColor: "#141b2d",
      blurIntensity: 24,
      cornerRadius: 18,
      borderOpacity: 0.22,
      borderWidth: 1,
      shadowIntensity: 0.45,
      highlightIntensity: 0.2,
      reflectionEnabled: true,
      reflectionIntensity: 0.34,
      reflectionBlur: 10,
    },
  },
  dark: {
    label: "Dark",
    patch: {
      bgOpacity: 0.65,
      bgColor: "#080b12",
      blurIntensity: 20,
      cornerRadius: 16,
      borderOpacity: 0.16,
      borderWidth: 1,
      shadowIntensity: 0.55,
      highlightIntensity: 0.1,
      reflectionEnabled: true,
      reflectionIntensity: 0.2,
      reflectionBlur: 9,
    },
  },
  clear: {
    label: "Clear",
    patch: {
      bgOpacity: 0.12,
      bgColor: "#ffffff",
      blurIntensity: 10,
      cornerRadius: 18,
      borderOpacity: 0.1,
      borderWidth: 1,
      shadowIntensity: 0.22,
      highlightIntensity: 0.16,
      reflectionEnabled: true,
      reflectionIntensity: 0.18,
      reflectionBlur: 6,
    },
  },
};

export function findMatchingWindow(
  fav: FavoriteApp,
  openWindows: OpenWindowCard[]
): OpenWindowCard | undefined {
  const needle = fav.name.toLowerCase();
  const targetStem =
    fav.target
      .toLowerCase()
      .replace(".exe", "")
      .split(/[\\/]/)
      .pop() || "";

  return openWindows.find((w) => {
    const appLower = w.app_name.toLowerCase();
    const titleLower = w.title.toLowerCase();
    return (
      appLower.includes(needle) ||
      titleLower.includes(needle) ||
      (targetStem.length > 2 && appLower.includes(targetStem))
    );
  });
}

export function hexToRgb(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "14, 18, 28";
  const r = parseInt(clean.slice(0, 2), 16) || 14;
  const g = parseInt(clean.slice(2, 4), 16) || 18;
  const b = parseInt(clean.slice(4, 6), 16) || 28;
  return `${r}, ${g}, ${b}`;
}

export function buildDockCssVars(
  s: DockSettings,
  expanded: boolean
): CSSProperties {
  const bgRgb = hexToRgb(s.bgColor);
  const reflRgb = hexToRgb(s.reflectionColor);

  return {
    "--dock-scale": s.dockScale,
    "--dock-icon-size": `${s.iconSize}px`,
    "--dock-slot-size": `${s.iconSize + 6}px`,
    "--dock-gap": `${s.iconSpacing}px`,
    "--dock-pad-x": `${s.paddingX}px`,
    "--dock-pad-y": `${s.paddingY}px`,
    "--dock-bottom": `${s.bottomOffset}px`,
    "--dock-radius": `${s.cornerRadius}px`,
    "--dock-max-width": `${s.maxWidth}px`,
    "--dock-bg": `rgba(${bgRgb}, ${s.bgOpacity})`,
    "--dock-blur": `${s.blurIntensity}px`,
    "--dock-border": `${s.borderWidth}px solid rgba(255, 255, 255, ${s.borderOpacity})`,
    "--dock-shadow": `0 10px ${s.shadowBlur}px -6px rgba(0, 0, 0, ${s.shadowIntensity})`,
    "--dock-highlight": `inset 0 1px 0 rgba(255, 255, 255, ${s.highlightIntensity})`,
    "--dock-refl-bg": `radial-gradient(ellipse at 50% 0%, rgba(${reflRgb}, ${s.reflectionIntensity}) 0%, rgba(${reflRgb}, ${(
      s.reflectionIntensity * 0.35
    ).toFixed(3)}) 48%, transparent ${s.reflectionFade}%)`,
    "--dock-refl-blur": `${s.reflectionBlur}px`,
    "--dock-refl-width": `${s.reflectionWidthPct}%`,
    "--dock-refl-y": `-${s.reflectionOffsetY}px`,
    "--dock-anim-ms": `${expanded ? s.appearMs : s.disappearMs}ms`,
    "--dock-hover-scale": s.hoverEnabled ? s.hoverScale : 1,
    "--dock-hover-lift": s.hoverEnabled ? `-${s.hoverLift}px` : "0px",
  } as CSSProperties;
}
