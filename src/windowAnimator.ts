import { CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type WindowAnimPhase =
  | "opening"
  | "open"
  | "closing"
  | "minimizing"
  | "minimized"
  | "restoring";

interface WindowAnimPayload {
  action: "open" | "close" | "minimize" | "restore";
  origin_dx: number;
  origin_dy: number;
}

export const ANIM_DURATIONS = {
  open: 380,
  close: 280,
  minimize: 380,
  restore: 380,
  maximize: 340,
  focus: 180,
} as const;

export function useWindowAnimation(widgetId: "focus" | "notion") {
  const [phase, setPhase] = useState<WindowAnimPhase>("open");
  const [focused, setFocused] = useState(true);
  const [maximized, setMaximized] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [originOffset, setOriginOffset] = useState({ dx: -90, dy: 70 });

  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const phaseRef = useRef<WindowAnimPhase>("open");
  phaseRef.current = phase;

  const clearPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    invoke<boolean>("get_reduced_motion")
      .then((osReduced) => {
        if (osReduced) setReducedMotion(true);
      })
      .catch(() => {});

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMq = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onMq);
    return () => mq.removeEventListener("change", onMq);
  }, []);

  useEffect(() => {
    let unlistenFocus: (() => void) | undefined;
    getCurrentWindow()
      .onFocusChanged(({ payload }) => {
        setFocused(payload);
      })
      .then((fn) => {
        unlistenFocus = fn;
      })
      .catch(() => {});
    return () => unlistenFocus?.();
  }, []);

  const triggerOpen = useCallback(
    (dx: number, dy: number, isRestore: boolean) => {
      clearPending();
      setOriginOffset({ dx, dy });

      if (reducedMotion) {
        setPhase("open");
        return;
      }

      setPhase(isRestore ? "restoring" : "opening");
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = window.requestAnimationFrame(() => {
          setPhase("open");
        });
      });
    },
    [clearPending, reducedMotion]
  );

  const triggerClose = useCallback(
    (dx: number, dy: number, isMinimize: boolean) => {
      if (
        phaseRef.current === "closing" ||
        phaseRef.current === "minimizing"
      ) {
        return;
      }
      clearPending();
      setOriginOffset({ dx, dy });

      if (reducedMotion) {
        setPhase(isMinimize ? "minimized" : "open");
        invoke("finish_hide_widget", {
          id: widgetId,
          minimized: isMinimize,
        }).catch(() => {});
        return;
      }

      setPhase(isMinimize ? "minimizing" : "closing");
      const dur = isMinimize ? ANIM_DURATIONS.minimize : ANIM_DURATIONS.close;
      timerRef.current = window.setTimeout(() => {
        setPhase(isMinimize ? "minimized" : "open");
        invoke("finish_hide_widget", {
          id: widgetId,
          minimized: isMinimize,
        }).catch(() => {});
      }, dur);
    },
    [clearPending, reducedMotion, widgetId]
  );

  useEffect(() => {
    let unlistenAnim: (() => void) | undefined;
    listen<WindowAnimPayload>("window-anim", (event) => {
      const { action, origin_dx, origin_dy } = event.payload;
      if (action === "open") {
        triggerOpen(origin_dx, origin_dy, false);
      } else if (action === "restore") {
        triggerOpen(origin_dx, origin_dy, true);
      } else if (action === "close") {
        triggerClose(origin_dx, origin_dy, false);
      } else if (action === "minimize") {
        triggerClose(origin_dx, origin_dy, true);
      }
    }).then((fn) => {
      unlistenAnim = fn;
    });

    return () => {
      unlistenAnim?.();
      clearPending();
    };
  }, [clearPending, triggerClose, triggerOpen]);

  const requestClose = useCallback(
    (origin: "hub" | "dock" = "hub") => {
      const dx = origin === "dock" ? 140 : -90;
      const dy = origin === "dock" ? 0 : 70;
      triggerClose(dx, dy, false);
    },
    [triggerClose]
  );

  const requestMinimize = useCallback(() => {
    triggerClose(160, 40, true);
  }, [triggerClose]);

  const requestToggleMaximize = useCallback(() => {
    invoke<boolean>("toggle_maximize_widget", { id: widgetId })
      .then(setMaximized)
      .catch(() => {});
  }, [widgetId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        requestClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "m") {
        e.preventDefault();
        requestMinimize();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [requestClose, requestMinimize]);

  const isDestroyedOrClosing =
    phase === "closing" || phase === "minimizing" || phase === "minimized";

  const animStyle: CSSProperties = (() => {
    if (reducedMotion) {
      return {
        opacity: isDestroyedOrClosing ? 0 : 1,
        transform: "translate3d(0, 0, 0) scale(1)",
        transition: "none",
      };
    }

    switch (phase) {
      case "opening":
        return {
          opacity: 0,
          transform: `translate3d(${originOffset.dx}px, ${originOffset.dy}px, 0) scale(0.8)`,
          transition: "none",
        };
      case "restoring":
        return {
          opacity: 0,
          transform: `perspective(900px) translate3d(${originOffset.dx}px, ${originOffset.dy}px, 0) rotateY(-14deg) skewY(6deg) scale(0.35, 0.78)`,
          transition: "none",
        };
      case "open":
        return {
          opacity: 1,
          transform:
            "perspective(900px) translate3d(0, 0, 0) rotateY(0deg) skewY(0deg) scale(1, 1)",
          transition: `transform ${ANIM_DURATIONS.open}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(
            ANIM_DURATIONS.open * 0.72
          )}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        };
      case "closing":
        return {
          opacity: 0,
          transform: `perspective(900px) translate3d(${originOffset.dx}px, ${originOffset.dy}px, 0) scale(0.8)`,
          transition: `transform ${ANIM_DURATIONS.close}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${Math.round(
            ANIM_DURATIONS.close * 0.85
          )}ms cubic-bezier(0.16, 1, 0.3, 1)`,
          pointerEvents: "none",
        };
      case "minimizing":
      case "minimized":
        return {
          opacity: 0,
          transform: `perspective(900px) translate3d(${originOffset.dx}px, ${originOffset.dy}px, 0) rotateY(-14deg) skewY(6deg) scale(0.35, 0.78)`,
          transition: `transform ${ANIM_DURATIONS.minimize}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(
            ANIM_DURATIONS.minimize * 0.82
          )}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          pointerEvents: "none",
        };
    }
  })();

  return {
    phase,
    focused,
    maximized,
    isClosing: isDestroyedOrClosing,
    animStyle,
    requestClose,
    requestMinimize,
    requestToggleMaximize,
  };
}
