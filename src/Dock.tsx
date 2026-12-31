import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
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

type CategoryId = "apps" | "splits" | "widgets" | "hub";

interface SubAction {
  id: string;
  label: string;
  active?: boolean;
  onClick: () => void;
}

const CX = 356;
const CY = 230;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcWedge(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): string {
  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, endAngle);
  const p3 = polarToCartesian(cx, cy, innerR, endAngle);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

export default function Dock() {
  const [expanded, setExpanded] = useState(false);
  const [activeCategory, setActiveCategory] = useState<CategoryId>("apps");
  const [hoveredSub, setHoveredSub] = useState<string | null>(null);
  const [config, setConfig] = useState<DockConfig>({
    favorites: [],
    split_views: [],
  });
  const [focusOn, setFocusOn] = useState(false);
  const [notionOn, setNotionOn] = useState(false);
  const [iconsVisible, setIconsVisible] = useState(true);

  useEffect(() => {
    document.body.classList.add("dock-mode");
    return () => document.body.classList.remove("dock-mode");
  }, []);

  const refreshStates = () => {
    invoke<boolean>("is_widget_visible", { id: "focus" })
      .then(setFocusOn)
      .catch(() => {});
    invoke<boolean>("is_widget_visible", { id: "notion" })
      .then(setNotionOn)
      .catch(() => {});
    invoke<boolean>("are_desktop_icons_visible")
      .then(setIconsVisible)
      .catch(() => {});
  };

  useEffect(() => {
    invoke<DockConfig>("get_dock_config").then(setConfig).catch(() => {});
    refreshStates();

    let unlistenExpand: (() => void) | undefined;
    let unlistenConfig: (() => void) | undefined;

    listen<boolean>("dock-expand", (event) => {
      setExpanded(event.payload);
      if (event.payload) {
        refreshStates();
      } else {
        setHoveredSub(null);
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

  const categories: { id: CategoryId; label: string; sub: string }[] = [
    { id: "apps", label: "Apps", sub: `${config.favorites.length} pinned` },
    { id: "splits", label: "Splits", sub: `${config.split_views.length} saved` },
    { id: "widgets", label: "Widgets", sub: `${(focusOn ? 1 : 0) + (notionOn ? 1 : 0)} active` },
    { id: "hub", label: "DEXOS", sub: "System & Hub" },
  ];

  const subActions: SubAction[] = useMemo(() => {
    switch (activeCategory) {
      case "apps":
        return config.favorites.slice(0, 5).map((app) => ({
          id: app.id,
          label: app.name,
          onClick: () => invoke("launch_app", { target: app.target }).catch(() => {}),
        }));
      case "splits":
        return config.split_views.slice(0, 5).map((view) => ({
          id: view.id,
          label: `${view.name} ${view.left_ratio}/${100 - view.left_ratio}`,
          onClick: () => invoke("apply_split_view", { id: view.id }).catch(() => {}),
        }));
      case "widgets":
        return [
          {
            id: "w-focus",
            label: focusOn ? "Focus • On" : "Focus • Off",
            active: focusOn,
            onClick: () =>
              invoke<boolean>("set_widget_visible", {
                id: "focus",
                visible: !focusOn,
              })
                .then(setFocusOn)
                .catch(() => {}),
          },
          {
            id: "w-notion",
            label: notionOn ? "Notion • On" : "Notion • Off",
            active: notionOn,
            onClick: () =>
              invoke<boolean>("set_widget_visible", {
                id: "notion",
                visible: !notionOn,
              })
                .then(setNotionOn)
                .catch(() => {}),
          },
          {
            id: "w-icons",
            label: iconsVisible ? "Hide Icons" : "Show Icons",
            active: !iconsVisible,
            onClick: () =>
              invoke<boolean>("set_desktop_icons_visible", {
                visible: !iconsVisible,
              })
                .then(setIconsVisible)
                .catch(() => {}),
          },
        ];
      case "hub":
        return [
          {
            id: "h-open",
            label: "Open Hub",
            onClick: () => invoke("open_main_window").catch(() => {}),
          },
          {
            id: "h-island",
            label: "Motion Island",
            onClick: () =>
              invoke<boolean>("is_island_visible")
                .then((v) => invoke("set_island_visible", { visible: !v }))
                .catch(() => {}),
          },
        ];
    }
  }, [activeCategory, config, focusOn, notionOn, iconsVisible]);

  // Inner ring spans 104deg to 256deg (left-facing semi-circle)
  const innerStart = 104;
  const innerEnd = 256;
  const gap = 3.5;
  const sliceSpan = (innerEnd - innerStart - gap * (categories.length - 1)) / categories.length;

  // Outer sub-ring fans out around 102deg..258deg
  const outerCount = Math.max(subActions.length, 1);
  const outerTotalSpan = Math.min(outerCount * 32, 156);
  const outerMid = 180;
  const outerStart = outerMid - outerTotalSpan / 2;
  const outerGap = 3.5;
  const outerSliceSpan =
    (outerTotalSpan - outerGap * (outerCount - 1)) / outerCount;

  const activeCatMeta = categories.find((c) => c.id === activeCategory)!;

  // Subtle radial tick marks around outer perimeter
  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let a = 96; a <= 264; a += 6) {
      arr.push(a);
    }
    return arr;
  }, []);

  return (
    <div className={`dock-root ${expanded ? "is-expanded" : "is-hidden"}`}>
      <div className="radial-stage">
        <div className="dock-peek-lip" />

        <svg
          className="radial-svg"
          width="360"
          height="460"
          viewBox="0 0 360 460"
        >
          <defs>
            <radialGradient id="glassGrad" cx="70%" cy="50%" r="80%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.08)" />
            </radialGradient>
            <radialGradient id="activeGrad" cx="50%" cy="50%" r="75%">
              <stop offset="0%" stopColor="rgba(20,24,34,0.88)" />
              <stop offset="100%" stopColor="rgba(10,13,20,0.94)" />
            </radialGradient>
            <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow
                dx="-2"
                dy="2"
                stdDeviation="5"
                floodColor="rgba(0,0,0,0.32)"
              />
            </filter>
          </defs>

          {/* Outer perimeter dial ticks */}
          <g className="dial-ticks">
            {ticks.map((angle, i) => {
              const major = i % 4 === 0;
              const p1 = polarToCartesian(CX, CY, major ? 216 : 219, angle);
              const p2 = polarToCartesian(CX, CY, 224, angle);
              return (
                <line
                  key={angle}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={
                    major
                      ? "rgba(255,255,255,0.45)"
                      : "rgba(255,255,255,0.18)"
                  }
                  strokeWidth={major ? 1.4 : 1}
                  strokeLinecap="round"
                />
              );
            })}
          </g>

          {/* Outer Sub-Ring: Expanded items for the hovered category */}
          <g className="outer-ring">
            {subActions.map((item, idx) => {
              const a1 = outerStart + idx * (outerSliceSpan + outerGap);
              const a2 = a1 + outerSliceSpan;
              const mid = (a1 + a2) / 2;
              const isHov = hoveredSub === item.id;
              const rIn = isHov ? 152 : 150;
              const rOut = isHov ? 210 : 202;
              const labelPos = polarToCartesian(CX, CY, (rIn + rOut) / 2, mid);

              return (
                <g
                  key={item.id}
                  className={`arc-btn ${isHov ? "is-hovered" : ""} ${
                    item.active ? "is-active-item" : ""
                  }`}
                  onMouseEnter={() => setHoveredSub(item.id)}
                  onMouseLeave={() => setHoveredSub(null)}
                  onClick={item.onClick}
                >
                  <path
                    d={describeArcWedge(CX, CY, rIn, rOut, a1, a2)}
                    fill={isHov ? "url(#activeGrad)" : "url(#glassGrad)"}
                    stroke={
                      isHov
                        ? "rgba(255,255,255,0.55)"
                        : item.active
                        ? "rgba(61,220,151,0.6)"
                        : "rgba(255,255,255,0.28)"
                    }
                    strokeWidth={isHov ? 1.4 : 1}
                    filter="url(#softGlow)"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="arc-sub-label"
                  >
                    {item.label.length > 12
                      ? `${item.label.slice(0, 11)}…`
                      : item.label}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Inner Ring: Feature Categories */}
          <g className="inner-ring">
            {categories.map((cat, idx) => {
              const a1 = innerStart + idx * (sliceSpan + gap);
              const a2 = a1 + sliceSpan;
              const mid = (a1 + a2) / 2;
              const isSelected = activeCategory === cat.id;
              const rIn = 80;
              const rOut = isSelected ? 142 : 134;
              const labelPos = polarToCartesian(CX, CY, (rIn + rOut) / 2, mid);

              return (
                <g
                  key={cat.id}
                  className={`arc-btn ${isSelected ? "is-selected" : ""}`}
                  onMouseEnter={() => {
                    setActiveCategory(cat.id);
                    setHoveredSub(null);
                  }}
                >
                  <path
                    d={describeArcWedge(CX, CY, rIn, rOut, a1, a2)}
                    fill={isSelected ? "url(#activeGrad)" : "url(#glassGrad)"}
                    stroke={
                      isSelected
                        ? "rgba(255,255,255,0.5)"
                        : "rgba(255,255,255,0.26)"
                    }
                    strokeWidth={isSelected ? 1.4 : 1}
                    filter="url(#softGlow)"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="arc-cat-label"
                  >
                    {cat.label}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Center Semi-Circle Hub */}
          <g className="center-hub">
            <path
              d={describeArcWedge(CX, CY, 0, 72, 92, 268)}
              fill="url(#glassGrad)"
              stroke="rgba(255,255,255,0.3)"
              strokeWidth="1"
              filter="url(#softGlow)"
            />
            <text
              x={CX - 34}
              y={CY - 8}
              textAnchor="middle"
              className="hub-title"
            >
              {activeCatMeta.label}
            </text>
            <text
              x={CX - 34}
              y={CY + 10}
              textAnchor="middle"
              className="hub-sub"
            >
              {activeCatMeta.sub}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
