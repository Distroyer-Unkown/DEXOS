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

function describeRoundedArcWedge(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number,
  cornerR = 7
): string {
  const minA = Math.min(startAngle, endAngle);
  const maxA = Math.max(startAngle, endAngle);
  const cr = Math.min(cornerR, (outerR - innerR) * 0.42);

  const dAOuter = (cr / outerR) * (180 / Math.PI);
  const dAInner = (cr / innerR) * (180 / Math.PI);

  const oStart = polarToCartesian(cx, cy, outerR, minA + dAOuter);
  const oEnd = polarToCartesian(cx, cy, outerR, maxA - dAOuter);
  const oEndSide = polarToCartesian(cx, cy, outerR - cr, maxA);
  const iEndSide = polarToCartesian(cx, cy, innerR + cr, maxA);
  const iEnd = polarToCartesian(cx, cy, innerR, maxA - dAInner);
  const iStart = polarToCartesian(cx, cy, innerR, minA + dAInner);
  const iStartSide = polarToCartesian(cx, cy, innerR + cr, minA);
  const oStartSide = polarToCartesian(cx, cy, outerR - cr, minA);

  const cOuterEnd = polarToCartesian(cx, cy, outerR, maxA);
  const cInnerEnd = polarToCartesian(cx, cy, innerR, maxA);
  const cInnerStart = polarToCartesian(cx, cy, innerR, minA);
  const cOuterStart = polarToCartesian(cx, cy, outerR, minA);

  const largeArc = maxA - minA > 180 ? 1 : 0;

  return [
    `M ${oStart.x.toFixed(2)} ${oStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${oEnd.x.toFixed(2)} ${oEnd.y.toFixed(2)}`,
    `Q ${cOuterEnd.x.toFixed(2)} ${cOuterEnd.y.toFixed(2)} ${oEndSide.x.toFixed(2)} ${oEndSide.y.toFixed(2)}`,
    `L ${iEndSide.x.toFixed(2)} ${iEndSide.y.toFixed(2)}`,
    `Q ${cInnerEnd.x.toFixed(2)} ${cInnerEnd.y.toFixed(2)} ${iEnd.x.toFixed(2)} ${iEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${iStart.x.toFixed(2)} ${iStart.y.toFixed(2)}`,
    `Q ${cInnerStart.x.toFixed(2)} ${cInnerStart.y.toFixed(2)} ${iStartSide.x.toFixed(2)} ${iStartSide.y.toFixed(2)}`,
    `L ${oStartSide.x.toFixed(2)} ${oStartSide.y.toFixed(2)}`,
    `Q ${cOuterStart.x.toFixed(2)} ${cOuterStart.y.toFixed(2)} ${oStart.x.toFixed(2)} ${oStart.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function shortLabel(text: string, maxLen = 8): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const firstWord = clean.split(/\s+/)[0];
  if (firstWord.length <= maxLen) return firstWord;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export default function Dock() {
  const [expanded, setExpanded] = useState(false);
  const [activeCategory, setActiveCategory] = useState<CategoryId | null>(null);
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
        setActiveCategory(null);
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
    { id: "apps", label: "Apps", sub: `${config.favorites.length} saved` },
    { id: "splits", label: "Splits", sub: `${config.split_views.length} views` },
    {
      id: "widgets",
      label: "Widgets",
      sub: `${(focusOn ? 1 : 0) + (notionOn ? 1 : 0)} on`,
    },
    { id: "hub", label: "DEXOS", sub: "Controls" },
  ];

  const subActions: SubAction[] = useMemo(() => {
    if (!activeCategory) return [];
    switch (activeCategory) {
      case "apps":
        return config.favorites.slice(0, 5).map((app) => ({
          id: app.id,
          label: shortLabel(app.name, 8),
          onClick: () =>
            invoke("launch_app", { target: app.target }).catch(() => {}),
        }));
      case "splits":
        return config.split_views.slice(0, 5).map((view) => ({
          id: view.id,
          label: shortLabel(view.name, 8),
          onClick: () =>
            invoke("apply_split_view", { id: view.id }).catch(() => {}),
        }));
      case "widgets":
        return [
          {
            id: "w-focus",
            label: "Focus",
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
            label: "Notion",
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
            label: iconsVisible ? "Hide" : "Icons",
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
            label: "Hub",
            onClick: () => invoke("open_main_window").catch(() => {}),
          },
          {
            id: "h-island",
            label: "Island",
            onClick: () =>
              invoke<boolean>("is_island_visible")
                .then((v) => invoke("set_island_visible", { visible: !v }))
                .catch(() => {}),
          },
        ];
    }
  }, [activeCategory, config, focusOn, notionOn, iconsVisible]);

  const innerTop = 254;
  const innerBottom = 106;
  const innerGap = 4;
  const innerSpan =
    (innerTop - innerBottom - innerGap * (categories.length - 1)) /
    categories.length;

  const outerCount = Math.max(subActions.length, 1);
  const outerSliceSpan = 26;
  const outerGap = 4;
  const outerTotal = outerCount * outerSliceSpan + (outerCount - 1) * outerGap;
  const outerTop = 180 + outerTotal / 2;

  const activeCatMeta = categories.find((c) => c.id === activeCategory);

  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let a = 100; a <= 260; a += 6) {
      arr.push(a);
    }
    return arr;
  }, []);

  return (
    <div className={`dock-root ${expanded ? "is-expanded" : "is-hidden"}`}>
      <div
        className="radial-stage"
        onMouseLeave={() => {
          setActiveCategory(null);
          setHoveredSub(null);
        }}
      >
        <div className="dock-peek-lip" />

        <svg
          className="radial-svg"
          width="360"
          height="460"
          viewBox="0 0 360 460"
        >
          <defs>
            <radialGradient id="glassGrad" cx="70%" cy="50%" r="80%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.2)" />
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
                stdDeviation="4"
                floodColor="rgba(0,0,0,0.28)"
              />
            </filter>
          </defs>

          {/* Outer dial ticks */}
          <g className={`dial-ticks ${activeCategory ? "has-sub" : ""}`}>
            {ticks.map((angle, i) => {
              const major = i % 4 === 0;
              const p1 = polarToCartesian(CX, CY, major ? 162 : 165, angle);
              const p2 = polarToCartesian(CX, CY, 169, angle);
              return (
                <line
                  key={angle}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={
                    major
                      ? "rgba(255,255,255,0.42)"
                      : "rgba(255,255,255,0.16)"
                  }
                  strokeWidth={major ? 1.3 : 0.9}
                  strokeLinecap="round"
                />
              );
            })}
          </g>

          {/* Outer Sub-Ring: Stretches outward only when a category is hovered */}
          <g className={`outer-ring ${activeCategory ? "is-open" : ""}`}>
            {subActions.map((item, idx) => {
              const a2 = outerTop - idx * (outerSliceSpan + outerGap);
              const a1 = a2 - outerSliceSpan;
              const mid = (a1 + a2) / 2;
              const isHov = hoveredSub === item.id;
              const rIn = 110;
              const rOut = 152;
              const labelPos = polarToCartesian(CX, CY, (rIn + rOut) / 2, mid);

              return (
                <g
                  key={item.id}
                  className={`arc-btn ${isHov ? "is-hovered" : ""}`}
                  onMouseEnter={() => setHoveredSub(item.id)}
                  onMouseLeave={() => setHoveredSub(null)}
                  onClick={item.onClick}
                >
                  <path
                    d={describeRoundedArcWedge(CX, CY, rIn, rOut, a1, a2, 8)}
                    fill={isHov ? "url(#activeGrad)" : "url(#glassGrad)"}
                    stroke={
                      isHov
                        ? "rgba(255,255,255,0.58)"
                        : item.active
                        ? "rgba(61,220,151,0.65)"
                        : "rgba(255,255,255,0.28)"
                    }
                    strokeWidth={isHov ? 1.3 : 1}
                    filter="url(#softGlow)"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="arc-sub-label"
                  >
                    {item.label}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Inner Ring: Category slices */}
          <g className="inner-ring">
            {categories.map((cat, idx) => {
              const a2 = innerTop - idx * (innerSpan + innerGap);
              const a1 = a2 - innerSpan;
              const mid = (a1 + a2) / 2;
              const isSelected = activeCategory === cat.id;
              const rIn = 58;
              const rOut = 100;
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
                    d={describeRoundedArcWedge(CX, CY, rIn, rOut, a1, a2, 8)}
                    fill={isSelected ? "url(#activeGrad)" : "url(#glassGrad)"}
                    stroke={
                      isSelected
                        ? "rgba(255,255,255,0.55)"
                        : "rgba(255,255,255,0.26)"
                    }
                    strokeWidth={isSelected ? 1.3 : 1}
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
              d={describeRoundedArcWedge(CX, CY, 0, 52, 92, 268, 6)}
              fill="url(#glassGrad)"
              stroke="rgba(255,255,255,0.3)"
              strokeWidth="1"
              filter="url(#softGlow)"
            />
            <text
              x={CX - 25}
              y={CY - 6}
              textAnchor="middle"
              className="hub-title"
            >
              {activeCatMeta ? activeCatMeta.label : "DEXOS"}
            </text>
            <text
              x={CX - 25}
              y={CY + 9}
              textAnchor="middle"
              className="hub-sub"
            >
              {activeCatMeta ? activeCatMeta.sub : "Hover"}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
