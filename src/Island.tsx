import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Cpu,
  ExternalLink,
  Music2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Timer,
} from "lucide-react";
import "./island.css";

interface MediaStatus {
  has_session: boolean;
  title: string;
  artist: string;
  is_playing: boolean;
}

interface QuickTelemetry {
  cpu_percent: number;
  ram_percent: number;
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function Island() {
  const [expanded, setExpanded] = useState(false);
  const [clock, setClock] = useState(() => formatClock(new Date()));
  const [media, setMedia] = useState<MediaStatus>({
    has_session: false,
    title: "",
    artist: "",
    is_playing: false,
  });
  const [telemetry, setTelemetry] = useState<QuickTelemetry>({
    cpu_percent: 0,
    ram_percent: 0,
  });
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const collapseTimer = useRef<number | null>(null);

  useEffect(() => {
    document.body.classList.add("island-mode");
    return () => document.body.classList.remove("island-mode");
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatClock(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const poll = () => {
      invoke<MediaStatus>("get_media_status")
        .then(setMedia)
        .catch(() => {});
      invoke<QuickTelemetry>("get_quick_telemetry")
        .then(setTelemetry)
        .catch(() => {});
    };
    poll();
    const id = window.setInterval(poll, 2000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!timerRunning || timerSeconds <= 0) {
      if (timerSeconds === 0 && timerRunning) {
        setTimerRunning(false);
      }
      return;
    }
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerSeconds]);

  const setExpandedState = (next: boolean) => {
    if (collapseTimer.current !== null) {
      window.clearTimeout(collapseTimer.current);
      collapseTimer.current = null;
    }
    setExpanded(next);
    invoke("set_island_expanded", { expanded: next }).catch(() => {});
  };

  const handleMouseEnter = () => {
    setExpandedState(true);
  };

  const handleMouseLeave = () => {
    collapseTimer.current = window.setTimeout(() => {
      setExpandedState(false);
    }, 180);
  };

  const handleMedia = (action: "toggle" | "next" | "prev") => {
    invoke<boolean>("media_control", { action })
      .then(() => invoke<MediaStatus>("get_media_status").then(setMedia))
      .catch(() => {});
  };

  const startPresetTimer = (minutes: number) => {
    setTimerSeconds(minutes * 60);
    setTimerRunning(true);
  };

  const hasAlert = media.is_playing || timerRunning;

  return (
    <div
      className={`island-root ${expanded ? "is-expanded" : "is-compact"}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="island-pill">
        {/* Compact Header Row */}
        <div
          className="island-compact-row"
          onClick={() => setExpandedState(!expanded)}
        >
          <div className="island-left">
            <span className={`island-dot ${hasAlert ? "active" : ""}`} />
            <span className="island-clock">{clock}</span>
          </div>

          <div className="island-right">
            {timerSeconds > 0 ? (
              <span className="island-chip timer-chip">
                <Timer size={11} />
                {formatTimer(timerSeconds)}
              </span>
            ) : media.is_playing ? (
              <span className="island-eq" aria-label="Playing">
                <i />
                <i />
                <i />
              </span>
            ) : (
              <span className="island-chip">
                {telemetry.cpu_percent}% CPU
              </span>
            )}
          </div>
        </div>

        {/* Expanded Minimalist Drawer */}
        {expanded && (
          <div className="island-body">
            <div className="island-media">
              <div className="island-media-meta">
                <div className="island-media-icon">
                  <Music2 size={14} />
                </div>
                <div className="island-media-text">
                  <span className="media-title">
                    {media.has_session ? media.title : "No active media"}
                  </span>
                  <span className="media-artist">
                    {media.has_session && media.artist
                      ? media.artist
                      : "Play music or video to control"}
                  </span>
                </div>
              </div>

              <div className="island-media-actions">
                <button
                  type="button"
                  onClick={() => handleMedia("prev")}
                  title="Previous"
                >
                  <SkipBack size={13} />
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => handleMedia("toggle")}
                  title={media.is_playing ? "Pause" : "Play"}
                >
                  {media.is_playing ? <Pause size={13} /> : <Play size={13} />}
                </button>
                <button
                  type="button"
                  onClick={() => handleMedia("next")}
                  title="Next"
                >
                  <SkipForward size={13} />
                </button>
              </div>
            </div>

            <div className="island-footer">
              <div className="island-timer-controls">
                <Timer size={12} className="muted-icon" />
                {[5, 15, 25].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="mini-pill-btn"
                    onClick={() => startPresetTimer(m)}
                  >
                    {m}m
                  </button>
                ))}
                {timerSeconds > 0 && (
                  <>
                    <button
                      type="button"
                      className="mini-pill-btn"
                      onClick={() => setTimerRunning((r) => !r)}
                      title={timerRunning ? "Pause timer" : "Resume timer"}
                    >
                      {timerRunning ? <Pause size={10} /> : <Play size={10} />}
                    </button>
                    <button
                      type="button"
                      className="mini-pill-btn"
                      onClick={() => {
                        setTimerRunning(false);
                        setTimerSeconds(0);
                      }}
                      title="Reset timer"
                    >
                      <RotateCcw size={10} />
                    </button>
                  </>
                )}
              </div>

              <div className="island-telemetry">
                <span className="tel-item">
                  <Cpu size={11} />
                  {telemetry.cpu_percent}%
                </span>
                <span className="tel-item">RAM {telemetry.ram_percent}%</span>
                <button
                  type="button"
                  className="mini-pill-btn"
                  onClick={() => invoke("open_main_window").catch(() => {})}
                  title="Open DEXOS Hub"
                >
                  <ExternalLink size={11} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
