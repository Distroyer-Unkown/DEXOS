import { useMemo, useState } from "react";
import { ArrowRight, Cpu, Search } from "lucide-react";
import { getCategoryIcon } from "./SettingsSidebar";
import {
  SETTINGS_CATEGORIES,
  SettingsCategoryId,
  SettingsCategoryMeta,
} from "./settingsRegistry";

interface SettingsHomeProps {
  sysInfo: { os_name: string; arch: string; app_version: string } | null;
  recentIds: SettingsCategoryId[];
  onNavigate: (id: SettingsCategoryId) => void;
}

export default function SettingsHome({
  sysInfo,
  recentIds,
  onNavigate,
}: SettingsHomeProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const searchResults = useMemo(() => {
    if (!q) return [];
    const results: { cat: SettingsCategoryMeta; matchedKeyword?: string }[] = [];
    for (const cat of SETTINGS_CATEGORIES) {
      const titleMatch = cat.title.toLowerCase().includes(q);
      const descMatch = cat.description.toLowerCase().includes(q);
      const kwMatch = cat.keywords.find((k) => k.toLowerCase().includes(q));
      if (titleMatch || descMatch || kwMatch) {
        results.push({ cat, matchedKeyword: kwMatch });
      }
    }
    return results;
  }, [q]);

  const recentCats = useMemo(
    () =>
      recentIds
        .map((id) => SETTINGS_CATEGORIES.find((c) => c.id === id))
        .filter((c): c is SettingsCategoryMeta => Boolean(c)),
    [recentIds]
  );

  const quickShortcuts: SettingsCategoryId[] = [
    "dock",
    "connectivity",
    "sysmon",
    "security",
  ];

  return (
    <div className="settings-home">
      <div className="home-hero">
        <div>
          <h1>Settings</h1>
          <p>Configure and manage every part of your DEXOS environment.</p>
        </div>
        <div className="home-sys-pill">
          <Cpu size={14} />
          <span>
            {sysInfo
              ? `DEXOS ${sysInfo.app_version} • ${sysInfo.os_name} (${sysInfo.arch})`
              : "Loading system info..."}
          </span>
        </div>
      </div>

      {/* Working Settings Search */}
      <div className="home-search-bar">
        <Search size={16} />
        <input
          type="text"
          placeholder="Search settings (e.g. dock, wi-fi, blur, cleaner, permissions)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {q ? (
        <div className="home-search-results">
          <div className="home-sec-label">
            Search Results ({searchResults.length})
          </div>
          {searchResults.length > 0 ? (
            <div className="home-cat-grid">
              {searchResults.map(({ cat, matchedKeyword }) => {
                const Icon = getCategoryIcon(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className="home-cat-card"
                    onClick={() => onNavigate(cat.id)}
                  >
                    <div className="home-cat-icon">
                      <Icon size={18} />
                    </div>
                    <div className="home-cat-text">
                      <strong>{cat.title}</strong>
                      <span>
                        {matchedKeyword
                          ? `Matches "${matchedKeyword}" — ${cat.description}`
                          : cat.description}
                      </span>
                    </div>
                    <ArrowRight size={14} className="home-cat-arrow" />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="home-empty-search">
              No settings matched &ldquo;{query}&rdquo;. Try searching for Dock,
              Wi-Fi, Security, Cleaner, or Updates.
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Quick Access */}
          <div>
            <div className="home-sec-label">Quick Access</div>
            <div className="home-quick-row">
              {quickShortcuts.map((id) => {
                const cat = SETTINGS_CATEGORIES.find((c) => c.id === id);
                if (!cat) return null;
                const Icon = getCategoryIcon(cat.id);
                return (
                  <button
                    key={id}
                    type="button"
                    className="home-quick-chip"
                    onClick={() => onNavigate(id)}
                  >
                    <Icon size={15} />
                    <span>{cat.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recently Accessed */}
          {recentCats.length > 0 && (
            <div>
              <div className="home-sec-label">Recently Accessed</div>
              <div className="home-quick-row">
                {recentCats.map((cat) => {
                  const Icon = getCategoryIcon(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className="home-quick-chip"
                      onClick={() => onNavigate(cat.id)}
                    >
                      <Icon size={15} />
                      <span>{cat.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* All Categories */}
          <div>
            <div className="home-sec-label">All Settings</div>
            <div className="home-cat-grid">
              {SETTINGS_CATEGORIES.map((cat) => {
                const Icon = getCategoryIcon(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className="home-cat-card"
                    onClick={() => onNavigate(cat.id)}
                  >
                    <div className="home-cat-icon">
                      <Icon size={18} />
                    </div>
                    <div className="home-cat-text">
                      <strong>{cat.title}</strong>
                      <span>{cat.description}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
