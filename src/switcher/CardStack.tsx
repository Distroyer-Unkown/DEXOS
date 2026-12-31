import { CSSProperties, MouseEvent } from "react";
import ApplicationCard from "./ApplicationCard";
import { OpenWindowCard, SwitcherMode } from "./types";

interface CardStackProps {
  cards: OpenWindowCard[];
  selectedIndex: number;
  mode: SwitcherMode;
  entered: boolean;
  onCardClick: (idx: number, card: OpenWindowCard) => void;
  onCloseCard: (e: MouseEvent, card: OpenWindowCard) => void;
  onMinimizeCard: (e: MouseEvent, card: OpenWindowCard) => void;
}

export default function CardStack({
  cards,
  selectedIndex,
  mode,
  entered,
  onCardClick,
  onCloseCard,
  onMinimizeCard,
}: CardStackProps) {
  const count = cards.length;

  if (count === 0) {
    return (
      <div className="deck-empty">
        <p>No open application windows found.</p>
      </div>
    );
  }

  return (
    <div className={`deck-stage ${mode === "expanded" ? "is-expanded" : "is-deck"}`}>
      {cards.map((card, idx) => {
        const isFront = idx === selectedIndex;

        if (mode === "expanded") {
          return (
            <ApplicationCard
              key={card.hwnd}
              card={card}
              isFront={isFront}
              style={{
                transitionDelay: entered ? "0ms" : `${Math.min(idx * 40, 240)}ms`,
              }}
              onSelect={() => onCardClick(idx, card)}
              onClose={(e) => onCloseCard(e, card)}
              onMinimize={(e) => onMinimizeCard(e, card)}
            />
          );
        }

        // Circular distance from selectedIndex so switching physically shuffles the deck
        const rel = (idx - selectedIndex + count) % count;
        const clampedDepth = Math.min(rel, 6);

        // Alternate slight rotation left/right for physical deck feel (-3deg..+3deg)
        const rot =
          rel === 0 ? 0 : (rel % 2 === 1 ? -1 : 1) * Math.min(1.4 + rel * 0.45, 3.2);
        const tx = rel === 0 ? 0 : (rel % 2 === 1 ? -1 : 1) * Math.min(rel * 16, 72);
        const ty = rel * 15;
        const tz = -clampedDepth * 42;
        const scale = Math.max(0.76, 1 - clampedDepth * 0.045);
        const opacity = entered ? (rel > 6 ? 0 : 1 - clampedDepth * 0.08) : 0;

        const style: CSSProperties = {
          zIndex: count - rel,
          opacity,
          transform: entered
            ? `translate3d(${tx}px, ${ty}px, ${tz}px) rotate(${rot}deg) scale(${scale})`
            : `translate3d(${tx}px, ${ty + 40}px, ${tz - 80}px) rotate(${
                rot * 1.6
              }deg) scale(0.86)`,
          transitionDelay: entered ? "0ms" : `${Math.min(idx * 45, 240)}ms`,
          pointerEvents: rel > 6 ? "none" : "auto",
        };

        return (
          <ApplicationCard
            key={card.hwnd}
            card={card}
            isFront={isFront}
            style={style}
            onSelect={() => onCardClick(idx, card)}
            onClose={(e) => onCloseCard(e, card)}
            onMinimize={(e) => onMinimizeCard(e, card)}
          />
        );
      })}
    </div>
  );
}
