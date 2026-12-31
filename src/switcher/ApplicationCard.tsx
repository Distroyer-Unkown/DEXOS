import { CSSProperties, MouseEvent } from "react";
import { Minus, X } from "lucide-react";
import WindowPreview from "./WindowPreview";
import { OpenWindowCard } from "./types";

interface ApplicationCardProps {
  card: OpenWindowCard;
  isFront: boolean;
  style: CSSProperties;
  onSelect: () => void;
  onClose: (e: MouseEvent) => void;
  onMinimize: (e: MouseEvent) => void;
}

export default function ApplicationCard({
  card,
  isFront,
  style,
  onSelect,
  onClose,
  onMinimize,
}: ApplicationCardProps) {
  return (
    <div
      className={`deck-card ${isFront ? "is-front" : ""} ${
        card.is_minimized ? "is-minimized" : ""
      }`}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <div className="deck-card-header">
        <div className="deck-card-app">
          <span className="deck-app-initial">
            {card.app_name.charAt(0).toUpperCase()}
          </span>
          <div className="deck-card-titles">
            <span className="deck-app-name">{card.app_name}</span>
            <span className="deck-win-title">{card.title}</span>
          </div>
        </div>

        <div className="deck-card-actions">
          <button
            type="button"
            className="deck-icon-btn"
            onClick={onMinimize}
            title={card.is_minimized ? "Restore" : "Minimize"}
          >
            <Minus size={12} />
          </button>
          <button
            type="button"
            className="deck-icon-btn close"
            onClick={onClose}
            title="Close window"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      <WindowPreview
        appName={card.app_name}
        previewUrl={card.preview_data_url}
        isMinimized={card.is_minimized}
      />
    </div>
  );
}
