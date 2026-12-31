import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RotateCcw, Sliders } from "lucide-react";
import DockBar, { DockBarApp, DockBarUtil } from "./DockBar";
import {
  DEFAULT_DOCK_SETTINGS,
  DOCK_PRESETS,
  DockAlignment,
  DockSettings,
} from "./dockSettings";
import "./taskbar.css";

function RangeRow({
  label,
  value,
  min,
  max,
  step,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}) {
  return (
    <label className="dock-slider-row">
      <span className="dock-slider-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="dock-slider-val">
        {Number.isInteger(step) ? value : value.toFixed(2)}
        {unit}
      </span>
    </label>
  );
}

export default function DockCustomization() {
  const [settings, setSettings] = useState<DockSettings>(DEFAULT_DOCK_SETTINGS);
  const [previewExpanded, setPreviewExpanded] = useState(true);

  useEffect(() => {
    invoke<DockSettings>("get_dock_settings")
      .then(setSettings)
      .catch(() => {});
  }, []);

  const applySettings = (next: DockSettings) => {
    setSettings(next);
    invoke<DockSettings>("save_dock_settings", { settings: next })
      .then(setSettings)
      .catch(() => {});
  };

  const patch = (partial: Partial<DockSettings>) => {
    applySettings({ ...settings, ...partial });
  };

  const handleReset = () => {
    invoke<DockSettings>("reset_dock_settings")
      .then(setSettings)
      .catch(() => setSettings(DEFAULT_DOCK_SETTINGS));
  };

  const previewApps: DockBarApp[] = useMemo(
    () => [
      {
        key: "p-files",
        label: "Files",
        isRunning: true,
        isActive: true,
        onClick: () => {},
      },
      {
        key: "p-code",
        label: "VS Code",
        isRunning: true,
        isActive: false,
        onClick: () => {},
      },
      {
        key: "p-notion",
        label: "Notion",
        isRunning: false,
        isActive: false,
        onClick: () => {},
      },
      {
        key: "p-spotify",
        label: "Spotify",
        isRunning: true,
        isActive: false,
        onClick: () => {},
      },
      {
        key: "p-terminal",
        label: "Terminal",
        isRunning: false,
        isActive: false,
        onClick: () => {},
      },
    ],
    []
  );

  const previewUtils: DockBarUtil[] = useMemo(
    () => [
      { key: "pu-deck", label: "Task Deck", onClick: () => {} },
      { key: "pu-focus", label: "Focus Mode", isActive: true, onClick: () => {} },
      { key: "pu-hub", label: "DEXOS Hub", onClick: () => {} },
    ],
    []
  );

  return (
    <section className="modules-section">
      <div className="section-heading">
        <Sliders size={14} />
        <h2>Dock Customization</h2>
        <button
          type="button"
          className="tweak-pill-btn rollback"
          style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5 }}
          onClick={handleReset}
        >
          <RotateCcw size={12} /> Reset to Default
        </button>
      </div>

      {/* Live Preview Stage */}
      <div className="module-card dock-preview-stage">
        <div className="cleaner-top-row">
          <h3>Live Preview</h3>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {Object.entries(DOCK_PRESETS).map(([id, preset]) => (
              <button
                key={id}
                type="button"
                className="tweak-pill-btn apply"
                onClick={() => patch(preset.patch)}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              className="tweak-pill-btn"
              onClick={() => setPreviewExpanded((v) => !v)}
            >
              {previewExpanded ? "Test Hide" : "Test Reveal"}
            </button>
          </div>
        </div>

        <div className="dock-preview-wallpaper">
          <DockBar
            settings={settings}
            expanded={previewExpanded}
            apps={previewApps}
            utils={previewUtils}
            previewMode
          />
        </div>
      </div>

      {/* Control Groups */}
      <div className="dock-manager-grid" style={{ marginTop: 14 }}>
        <div className="module-card">
          <h3>Size &amp; Layout</h3>
          <div className="dock-controls-list">
            <RangeRow
              label="Dock Scale"
              value={settings.dockScale}
              min={0.75}
              max={1.25}
              step={0.05}
              unit="x"
              onChange={(v) => patch({ dockScale: v })}
            />
            <RangeRow
              label="Icon Size"
              value={settings.iconSize}
              min={32}
              max={56}
              step={2}
              unit="px"
              onChange={(v) => patch({ iconSize: v })}
            />
            <RangeRow
              label="Icon Spacing"
              value={settings.iconSpacing}
              min={6}
              max={24}
              step={1}
              unit="px"
              onChange={(v) => patch({ iconSpacing: v })}
            />
            <RangeRow
              label="Horizontal Padding"
              value={settings.paddingX}
              min={8}
              max={32}
              step={1}
              unit="px"
              onChange={(v) => patch({ paddingX: v })}
            />
            <RangeRow
              label="Vertical Padding"
              value={settings.paddingY}
              min={4}
              max={18}
              step={1}
              unit="px"
              onChange={(v) => patch({ paddingY: v })}
            />
            <RangeRow
              label="Bottom Distance"
              value={settings.bottomOffset}
              min={4}
              max={36}
              step={1}
              unit="px"
              onChange={(v) => patch({ bottomOffset: v })}
            />
            <RangeRow
              label="Corner Radius"
              value={settings.cornerRadius}
              min={6}
              max={28}
              step={1}
              unit="px"
              onChange={(v) => patch({ cornerRadius: v })}
            />
            <RangeRow
              label="Max Width"
              value={settings.maxWidth}
              min={420}
              max={1400}
              step={20}
              unit="px"
              onChange={(v) => patch({ maxWidth: v })}
            />
          </div>
        </div>

        <div className="module-card">
          <h3>Glass Appearance</h3>
          <div className="dock-controls-list">
            <RangeRow
              label="Background Opacity"
              value={settings.bgOpacity}
              min={0.02}
              max={0.85}
              step={0.02}
              onChange={(v) => patch({ bgOpacity: v })}
            />
            <label className="dock-slider-row">
              <span className="dock-slider-label">Background Tint</span>
              <input
                type="color"
                value={settings.bgColor}
                onChange={(e) => patch({ bgColor: e.target.value })}
              />
              <span className="dock-slider-val">{settings.bgColor}</span>
            </label>
            <RangeRow
              label="Blur Intensity"
              value={settings.blurIntensity}
              min={0}
              max={36}
              step={1}
              unit="px"
              onChange={(v) => patch({ blurIntensity: v })}
            />
            <RangeRow
              label="Border Opacity"
              value={settings.borderOpacity}
              min={0}
              max={0.65}
              step={0.02}
              onChange={(v) => patch({ borderOpacity: v })}
            />
            <RangeRow
              label="Border Thickness"
              value={settings.borderWidth}
              min={0}
              max={3}
              step={0.5}
              unit="px"
              onChange={(v) => patch({ borderWidth: v })}
            />
            <RangeRow
              label="Shadow Intensity"
              value={settings.shadowIntensity}
              min={0}
              max={0.85}
              step={0.05}
              onChange={(v) => patch({ shadowIntensity: v })}
            />
            <RangeRow
              label="Shadow Blur"
              value={settings.shadowBlur}
              min={4}
              max={48}
              step={2}
              unit="px"
              onChange={(v) => patch({ shadowBlur: v })}
            />
            <RangeRow
              label="Inner Highlight"
              value={settings.highlightIntensity}
              min={0}
              max={0.45}
              step={0.02}
              onChange={(v) => patch({ highlightIntensity: v })}
            />
          </div>
        </div>

        <div className="module-card">
          <div className="cleaner-top-row">
            <h3>Reflection</h3>
            <label className="dock-check-toggle">
              <input
                type="checkbox"
                checked={settings.reflectionEnabled}
                onChange={(e) => patch({ reflectionEnabled: e.target.checked })}
              />
              <span>Enabled</span>
            </label>
          </div>
          <div className="dock-controls-list">
            <RangeRow
              label="Intensity"
              value={settings.reflectionIntensity}
              min={0}
              max={0.65}
              step={0.02}
              onChange={(v) => patch({ reflectionIntensity: v })}
            />
            <RangeRow
              label="Blur"
              value={settings.reflectionBlur}
              min={2}
              max={22}
              step={1}
              unit="px"
              onChange={(v) => patch({ reflectionBlur: v })}
            />
            <RangeRow
              label="Width"
              value={settings.reflectionWidthPct}
              min={80}
              max={125}
              step={2}
              unit="%"
              onChange={(v) => patch({ reflectionWidthPct: v })}
            />
            <RangeRow
              label="Vertical Distance"
              value={settings.reflectionOffsetY}
              min={2}
              max={22}
              step={1}
              unit="px"
              onChange={(v) => patch({ reflectionOffsetY: v })}
            />
            <label className="dock-slider-row">
              <span className="dock-slider-label">Reflection Color</span>
              <input
                type="color"
                value={settings.reflectionColor}
                onChange={(e) => patch({ reflectionColor: e.target.value })}
              />
              <span className="dock-slider-val">{settings.reflectionColor}</span>
            </label>
            <RangeRow
              label="Fade Span"
              value={settings.reflectionFade}
              min={30}
              max={95}
              step={2}
              unit="%"
              onChange={(v) => patch({ reflectionFade: v })}
            />
          </div>
        </div>

        <div className="module-card">
          <h3>Animations &amp; Behaviour</h3>
          <div className="dock-controls-list">
            <RangeRow
              label="Appear Speed"
              value={settings.appearMs}
              min={100}
              max={500}
              step={20}
              unit="ms"
              onChange={(v) => patch({ appearMs: v })}
            />
            <RangeRow
              label="Disappear Speed"
              value={settings.disappearMs}
              min={100}
              max={500}
              step={20}
              unit="ms"
              onChange={(v) => patch({ disappearMs: v })}
            />
            <RangeRow
              label="Hover Scale"
              value={settings.hoverScale}
              min={1}
              max={1.25}
              step={0.02}
              unit="x"
              onChange={(v) => patch({ hoverScale: v })}
            />
            <RangeRow
              label="Hover Lift"
              value={settings.hoverLift}
              min={0}
              max={12}
              step={1}
              unit="px"
              onChange={(v) => patch({ hoverLift: v })}
            />
            <RangeRow
              label="Reveal Edge Zone"
              value={settings.revealSensitivityPx}
              min={2}
              max={16}
              step={1}
              unit="px"
              onChange={(v) => patch({ revealSensitivityPx: v })}
            />
            <RangeRow
              label="Auto-Hide Delay"
              value={settings.autoHideDelayMs}
              min={80}
              max={800}
              step={20}
              unit="ms"
              onChange={(v) => patch({ autoHideDelayMs: v })}
            />
            <div className="dock-slider-row">
              <span className="dock-slider-label">Alignment</span>
              <select
                value={settings.alignment}
                onChange={(e) =>
                  patch({ alignment: e.target.value as DockAlignment })
                }
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
              <span className="dock-slider-val">{settings.alignment}</span>
            </div>
            <div className="dock-toggles-row">
              <label className="dock-check-toggle">
                <input
                  type="checkbox"
                  checked={settings.autoHide}
                  onChange={(e) => patch({ autoHide: e.target.checked })}
                />
                <span>Auto-Hide</span>
              </label>
              <label className="dock-check-toggle">
                <input
                  type="checkbox"
                  checked={settings.hoverEnabled}
                  onChange={(e) => patch({ hoverEnabled: e.target.checked })}
                />
                <span>Hover FX</span>
              </label>
              <label className="dock-check-toggle">
                <input
                  type="checkbox"
                  checked={settings.touchTapEnabled}
                  onChange={(e) => patch({ touchTapEnabled: e.target.checked })}
                />
                <span>Touch Tap</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
