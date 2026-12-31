import { AppWindow } from "lucide-react";

interface WindowPreviewProps {
  appName: string;
  previewUrl: string | null;
  isMinimized: boolean;
}

export default function WindowPreview({
  appName,
  previewUrl,
  isMinimized,
}: WindowPreviewProps) {
  if (previewUrl) {
    return (
      <div className="card-preview-frame">
        <img
          src={previewUrl}
          alt={appName}
          className="card-preview-img"
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div className="card-preview-fallback">
      <div className="card-fallback-badge">
        <AppWindow size={26} />
      </div>
      <span className="card-fallback-label">
        {isMinimized ? "Minimized" : appName}
      </span>
    </div>
  );
}
