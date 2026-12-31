import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { EyeOff, Maximize2, Minimize2, Minus, Pause, Play, RotateCcw, X } from "lucide-react";
import { useWindowAnimation } from "./windowAnimator";
import "./widgets.css";

const PRESETS = [15, 25, 45, 60];

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function FocusWidget() {
  const [goal, setGoal] = useState("Deep Work");
  const [durationMins, setDurationMins] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionsDone, setSessionsDone] = useState(0);
  const [cleanDesktop, setCleanDesktop] = useState(false);
  const {
    focused,
    maximized,
    isClosing,
    animStyle,
    requestClose,
    requestMinimize,
    requestToggleMaximize,
  } = useWindowAnimation("focus");

  useEffect(() => {
    document.body.classList.add("widget-mode");
    return () => document.body.classList.remove("widget-mode");
  }, []);

  useEffect(() => {
    if (!running) return;
    if (secondsLeft <= 0) {
      setRunning(false);
      setSessionsDone((s) => s + 1);
      if (cleanDesktop) {
        invoke("set_desktop_icons_visible", { visible: true }).catch(() => {});
      }
      return;
    }
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, secondsLeft, cleanDesktop]);

  const toggleRunning = () => {
    const next = !running;
    setRunning(next);
    if (cleanDesktop) {
      invoke("set_desktop_icons_visible", { visible: !next }).catch(() => {});
    }
  };

  const selectPreset = (mins: number) => {
    setRunning(false);
    setDurationMins(mins);
    setSecondsLeft(mins * 60);
    if (cleanDesktop) {
      invoke("set_desktop_icons_visible", { visible: true }).catch(() => {});
    }
  };

  const resetTimer = () => {
    setRunning(false);
    setSecondsLeft(durationMins * 60);
    if (cleanDesktop) {
      invoke("set_desktop_icons_visible", { visible: true }).catch(() => {});
    }
  };

  const toggleCleanDesktop = () => {
    const next = !cleanDesktop;
    setCleanDesktop(next);
    if (running) {
      invoke("set_desktop_icons_visible", { visible: !next }).catch(() => {});
    } else if (!next) {
      invoke("set_desktop_icons_visible", { visible: true }).catch(() => {});
    }
  };

  const totalSeconds = durationMins * 60;
  const progress = totalSeconds > 0 ? secondsLeft / totalSeconds : 0;
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className={`widget-root ${isClosing ? "is-closing" : ""}`}>
      <div
        className={`widget-card focus-card ${focused ? "is-focused" : "is-blurred"}`}
        style={animStyle}
      >
        <div className="widget-header" data-tauri-drag-region>
          <div className="widget-title-group" data-tauri-drag-region>
            <span className={`widget-dot ${running ? "active" : ""}`} />
            <span className="widget-label" data-tauri-drag-region>
              Focus Mode
            </span>
          </div>
          <div className="widget-header-right">
            <span className="session-pill">{sessionsDone} done</span>
            <button
              type="button"
              className="widget-ctrl-btn"
              onClick={requestMinimize}
              title="Minimize (Ctrl+M)"
            >
              <Minus size={11} />
            </button>
            <button
              type="button"
              className="widget-ctrl-btn"
              onClick={requestToggleMaximize}
              title={maximized ? "Restore size" : "Maximize"}
            >
              {maximized ? <Minimize2 size={10} /> : <Maximize2 size={10} />}
            </button>
            <button
              type="button"
              className="widget-ctrl-btn close-btn"
              onClick={() => requestClose("hub")}
              title="Close (Esc)"
            >
              <X size={11} />
            </button>
          </div>
        </div>

        <input
          className="focus-goal-input"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="What are you focusing on?"
          maxLength={42}
        />

        <div className="focus-ring-wrap">
          <svg className="focus-ring" width="88" height="88" viewBox="0 0 88 88">
            <circle
              className="focus-ring-track"
              cx="44"
              cy="44"
              r={radius}
              strokeWidth="4"
              fill="none"
            />
            <circle
              className="focus-ring-progress"
              cx="44"
              cy="44"
              r={radius}
              strokeWidth="4"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <span className="focus-time">{formatTimer(secondsLeft)}</span>
        </div>

        <div className="focus-presets">
          {PRESETS.map((m) => (
            <button
              key={m}
              type="button"
              className={`glass-chip-btn ${durationMins === m ? "selected" : ""}`}
              onClick={() => selectPreset(m)}
            >
              {m}m
            </button>
          ))}
        </div>

        <div className="focus-actions">
          <button
            type="button"
            className={`glass-chip-btn ${cleanDesktop ? "selected" : ""}`}
            onClick={toggleCleanDesktop}
            title="Auto-hide desktop icons while focusing"
          >
            <EyeOff size={11} />
            Clean
          </button>

          <div className="focus-transport">
            <button
              type="button"
              className="glass-icon-btn"
              onClick={resetTimer}
              title="Reset"
            >
              <RotateCcw size={12} />
            </button>
            <button
              type="button"
              className="glass-primary-btn"
              onClick={toggleRunning}
              title={running ? "Pause" : "Start Focus"}
            >
              {running ? <Pause size={13} /> : <Play size={13} />}
              <span>{running ? "Pause" : "Start"}</span>
            </button>
          </div>
        </div>

        <div
          className="widget-resize-grip"
          onMouseDown={(e) => {
            e.preventDefault();
            getCurrentWindow().startResizeDragging("SouthEast").catch(() => {});
          }}
          title="Drag to resize"
        />
      </div>
    </div>
  );
}
