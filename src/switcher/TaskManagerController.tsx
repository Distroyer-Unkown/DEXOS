import { MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Layers, LayoutGrid, X } from "lucide-react";
import CardStack from "./CardStack";
import { OpenWindowCard, SwitcherMode } from "./types";
import "./switcher.css";

export default function TaskManagerController() {
  const [cards, setCards] = useState<OpenWindowCard[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mode, setMode] = useState<SwitcherMode>("deck");
  const [entered, setEntered] = useState(false);
  const wheelLockRef = useRef<number>(0);

  const loadWindows = useCallback(() => {
    invoke<OpenWindowCard[]>("list_open_windows")
      .then((list) => {
        setCards(list);
        setSelectedIndex((prev) =>
          list.length === 0 ? 0 : Math.min(prev, list.length - 1)
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    document.body.classList.add("switcher-mode");
    loadWindows();

    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setEntered(true));
    });

    const syncId = window.setInterval(loadWindows, 2500);
    return () => {
      document.body.classList.remove("switcher-mode");
      window.cancelAnimationFrame(raf);
      window.clearInterval(syncId);
    };
  }, [loadWindows]);

  const dismiss = useCallback(() => {
    invoke("close_task_switcher").catch(() => {});
  }, []);

  const activateCard = useCallback((card: OpenWindowCard) => {
    invoke("activate_window", { hwnd: card.hwnd }).catch(() => {});
  }, []);

  const stepSelection = useCallback(
    (delta: number) => {
      setCards((curr) => {
        if (curr.length === 0) return curr;
        setSelectedIndex((prev) => (prev + delta + curr.length) % curr.length);
        return curr;
      });
    },
    []
  );

  useEffect(() => {
    let unlistenStep: (() => void) | undefined;
    listen<number>("switcher-step", (event) => {
      stepSelection(event.payload);
    }).then((fn) => {
      unlistenStep = fn;
    });
    return () => unlistenStep?.();
  }, [stepSelection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (cards[selectedIndex]) {
          activateCard(cards[selectedIndex]);
        }
      } else if (
        e.key === "ArrowRight" ||
        (e.key === "Tab" && !e.shiftKey) ||
        (e.ctrlKey && e.code === "Space" && !e.shiftKey)
      ) {
        e.preventDefault();
        stepSelection(1);
      } else if (
        e.key === "ArrowLeft" ||
        (e.key === "Tab" && e.shiftKey) ||
        (e.ctrlKey && e.code === "Space" && e.shiftKey)
      ) {
        e.preventDefault();
        stepSelection(-1);
      } else if (e.key.toLowerCase() === "e") {
        setMode((m) => (m === "deck" ? "expanded" : "deck"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activateCard, cards, dismiss, selectedIndex, stepSelection]);

  const handleWheel = (e: React.WheelEvent) => {
    const now = performance.now();
    if (now - wheelLockRef.current < 160) return;

    if (Math.abs(e.deltaX) > 18) {
      wheelLockRef.current = now;
      stepSelection(e.deltaX > 0 ? 1 : -1);
    } else if (Math.abs(e.deltaY) > 26) {
      wheelLockRef.current = now;
      if (e.deltaY < 0) setMode("expanded");
      else setMode("deck");
    }
  };

  const handleCardClick = (idx: number, card: OpenWindowCard) => {
    if (mode === "expanded" || idx === selectedIndex) {
      activateCard(card);
    } else {
      // Shuffle selected card to the front of the deck
      setSelectedIndex(idx);
    }
  };

  const handleCloseCard = (e: MouseEvent, card: OpenWindowCard) => {
    e.stopPropagation();
    invoke("close_external_window", { hwnd: card.hwnd })
      .then(() => {
        setCards((prev) => prev.filter((c) => c.hwnd !== card.hwnd));
      })
      .catch(() => {});
  };

  const handleMinimizeCard = (e: MouseEvent, card: OpenWindowCard) => {
    e.stopPropagation();
    invoke<boolean>("toggle_minimize_external_window", { hwnd: card.hwnd })
      .then((minState) => {
        setCards((prev) =>
          prev.map((c) =>
            c.hwnd === card.hwnd ? { ...c, is_minimized: minState } : c
          )
        );
      })
      .catch(() => {});
  };

  return (
    <div
      className={`switcher-backdrop ${entered ? "is-open" : ""}`}
      onClick={dismiss}
      onWheel={handleWheel}
    >
      <div
        className="switcher-topbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="switcher-brand">
          <span className="switcher-dot" />
          <span>Task Deck</span>
          <span className="switcher-count">{cards.length} open</span>
        </div>

        <div className="switcher-controls">
          <button
            type="button"
            className={`switcher-mode-btn ${mode === "deck" ? "active" : ""}`}
            onClick={() => setMode("deck")}
          >
            <Layers size={13} />
            Deck
          </button>
          <button
            type="button"
            className={`switcher-mode-btn ${mode === "expanded" ? "active" : ""}`}
            onClick={() => setMode("expanded")}
          >
            <LayoutGrid size={13} />
            Spread
          </button>
          <button
            type="button"
            className="switcher-mode-btn"
            onClick={dismiss}
            title="Close (Esc)"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <CardStack
        cards={cards}
        selectedIndex={selectedIndex}
        mode={mode}
        entered={entered}
        onCardClick={handleCardClick}
        onCloseCard={handleCloseCard}
        onMinimizeCard={handleMinimizeCard}
      />

      <div className="switcher-hints">
        <span>Ctrl+Space / ← / → to shuffle</span>
        <span>Enter or Click front card to focus</span>
        <span>E to {mode === "deck" ? "spread" : "stack"}</span>
        <span>Esc to dismiss</span>
      </div>
    </div>
  );
}
