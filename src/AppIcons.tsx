interface AppIconProps {
  name: string;
  target?: string;
  iconDataUrl?: string | null;
  size?: number;
}

export default function AppIcon({
  name,
  target = "",
  iconDataUrl,
  size = 48,
}: AppIconProps) {
  if (iconDataUrl) {
    return (
      <img
        src={iconDataUrl}
        alt={name}
        width={size}
        height={size}
        className="dock-real-icon"
        draggable={false}
      />
    );
  }

  const key = `${name} ${target}`.toLowerCase();

  if (key.includes("explorer") || key.includes("files")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <defs>
          <linearGradient id="filesBg" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="44" height="44" rx="11" fill="url(#filesBg)" />
        <path d="M11 16C11 14.34 12.34 13 14 13H21L23.5 16H34C35.66 16 37 17.34 37 19V32C37 33.66 35.66 35 34 35H14C12.34 35 11 33.66 11 32V16Z" fill="#EFF6FF" />
        <rect x="11" y="19" width="26" height="16" rx="3" fill="#DBEAFE" />
      </svg>
    );
  }

  if (key.includes("code") || key.includes("vscode")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#182032" />
        <path d="M33 11L19 24L33 37L37 34.5V13.5L33 11Z" fill="#3B82F6" />
        <path d="M12 18L20 24L12 30L10 28.2L15.5 24L10 19.8L12 18Z" fill="#60A5FA" />
      </svg>
    );
  }

  if (key.includes("notion")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#F8FAFC" />
        <rect x="9" y="9" width="30" height="30" rx="5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.2" />
        <path d="M17 31V17H20.5L27.5 26.5V17H31V31H27.5L20.5 21.5V31H17Z" fill="#0F172A" />
      </svg>
    );
  }

  if (key.includes("spotify")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#1DB954" />
        <path d="M14 19.5C20.5 17.5 28 18 34 21" stroke="#0B1410" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M15.5 24.5C21 23 27 23.5 32 26" stroke="#0B1410" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M17 29.2C21.5 28 26 28.4 30 30.5" stroke="#0B1410" strokeWidth="2.1" strokeLinecap="round" />
      </svg>
    );
  }

  if (key.includes("terminal") || key.includes("powershell") || key.includes("cmd")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#181A20" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
        <path d="M13 18L20 24L13 30" stroke="#F8FAFC" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="23" y1="30" x2="33" y2="30" stroke="#3DDC97" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  }

  if (key.includes("notepad")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#38BDF8" />
        <rect x="12" y="10" width="24" height="28" rx="4" fill="#F8FAFC" />
        <line x1="16" y1="18" x2="32" y2="18" stroke="#0284C7" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="16" y1="24" x2="32" y2="24" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
        <line x1="16" y1="30" x2="26" y2="30" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (key.includes("settings") || key.includes("dexos hub")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#2A3142" stroke="rgba(255,255,255,0.2)" strokeWidth="1.2" />
        <circle cx="24" cy="24" r="9.5" stroke="#E2E8F0" strokeWidth="2.6" strokeDasharray="4 3" />
        <circle cx="24" cy="24" r="4.5" stroke="#E2E8F0" strokeWidth="2.4" />
      </svg>
    );
  }

  if (key.includes("task deck")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#1E293B" />
        <rect x="15" y="11" width="22" height="16" rx="4" fill="#475569" />
        <rect x="11" y="16" width="22" height="16" rx="4" fill="#64748B" />
        <rect x="13" y="21" width="22" height="16" rx="4" fill="#E2E8F0" />
      </svg>
    );
  }

  if (key.includes("focus")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#111827" />
        <circle cx="24" cy="24" r="12" stroke="rgba(255,255,255,0.18)" strokeWidth="3.2" />
        <path d="M24 12A12 12 0 1 1 13.5 30" stroke="#3DDC97" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="24" cy="24" r="3" fill="#3DDC97" />
      </svg>
    );
  }

  if (key.includes("chrome") || key.includes("brave") || key.includes("edge")) {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#EFF6FF" />
        <circle cx="24" cy="24" r="13" fill="#2563EB" />
        <circle cx="24" cy="24" r="6" fill="#FFFFFF" />
        <circle cx="24" cy="24" r="4" fill="#38BDF8" />
      </svg>
    );
  }

  // Clean fallback app icon
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <defs>
        <linearGradient id="defAppBg" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="11" fill="url(#defAppBg)" />
      <rect x="12" y="13" width="24" height="22" rx="4" stroke="#E2E8F0" strokeWidth="2.2" />
      <line x1="12" y1="19" x2="36" y2="19" stroke="#E2E8F0" strokeWidth="2" />
    </svg>
  );
}
