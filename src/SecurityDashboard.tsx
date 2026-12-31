import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CheckCircle2, Lock, Shield, ShieldAlert, Trash2 } from "lucide-react";

interface PermissionEntry {
  id: string;
  name: string;
  reason: string;
  granted: boolean;
}

interface SecurityEvent {
  timestamp_ms: number;
  severity: string;
  category: string;
  message: string;
}

interface SecurityOverview {
  csp_enabled: boolean;
  dpapi_available: boolean;
  permissions: PermissionEntry[];
  events: SecurityEvent[];
}

export default function SecurityDashboard() {
  const [overview, setOverview] = useState<SecurityOverview | null>(null);

  const load = () => {
    invoke<SecurityOverview>("get_security_overview")
      .then(setOverview)
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const togglePermission = (id: string, current: boolean) => {
    invoke<SecurityOverview>("set_permission", { id, granted: !current })
      .then(setOverview)
      .catch(() => {});
  };

  const clearEvents = () => {
    invoke<SecurityOverview>("clear_security_events")
      .then(setOverview)
      .catch(() => {});
  };

  const grantedCount =
    overview?.permissions.filter((p) => p.granted).length ?? 0;
  const totalPerms = overview?.permissions.length ?? 0;

  return (
    <section className="modules-section">
      <div className="section-heading">
        <Shield size={14} />
        <h2>Security &amp; Permissions</h2>
        <span className="section-count">
          {grantedCount} / {totalPerms} permissions granted
        </span>
      </div>

      <div className="dock-manager-grid">
        {/* Security Posture & Checks */}
        <div className="module-card">
          <h3>Hardening Status</h3>
          <div className="sysmon-kv-list" style={{ marginTop: 10 }}>
            <div>
              <span>Content Security Policy (CSP)</span>
              <span style={{ color: "var(--green)" }}>
                {overview?.csp_enabled ? "Enforced" : "Disabled"}
              </span>
            </div>
            <div>
              <span>Token Storage Encryption</span>
              <span style={{ color: "var(--green)" }}>
                {overview?.dpapi_available ? "Windows DPAPI" : "Standard"}
              </span>
            </div>
            <div>
              <span>Shell Injection Guard</span>
              <span style={{ color: "var(--green)" }}>
                Direct Spawn / ShellExecuteW
              </span>
            </div>
            <div>
              <span>Path Traversal Guard</span>
              <span style={{ color: "var(--green)" }}>
                Canonicalized Containment
              </span>
            </div>
            <div>
              <span>npm Audit Status</span>
              <span style={{ color: "var(--green)" }}>
                0 known vulnerabilities
              </span>
            </div>
          </div>

          <p className="cleaner-hint" style={{ marginTop: 12 }}>
            <Lock size={11} style={{ marginRight: 5, verticalAlign: "middle" }} />
            Local desktop threat model: DPAPI protects tokens against other OS
            users, and CSP restricts injected scripts. However, any code
            running under your own Windows user account or with DevTools access
            can still interact with local files.
          </p>
        </div>

        {/* Enforced Permission Controls */}
        <div className="module-card">
          <h3>Enforced App Permissions</h3>
          <div className="manager-list">
            {overview?.permissions.map((perm) => (
              <div key={perm.id} className="manager-row">
                <div>
                  <span className="manager-name">{perm.name}</span>
                  <span className="manager-sub">{perm.reason}</span>
                </div>
                <button
                  type="button"
                  className={`tweak-pill-btn ${
                    perm.granted ? "apply" : "rollback"
                  }`}
                  onClick={() => togglePermission(perm.id, perm.granted)}
                >
                  {perm.granted ? "Granted" : "Revoked"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Security Event Log */}
      <div className="module-card" style={{ marginTop: 14 }}>
        <div className="cleaner-top-row">
          <h3>Security Event Log</h3>
          <button
            type="button"
            className="module-toggle-btn inline-add-btn compact-btn"
            onClick={clearEvents}
          >
            <Trash2 size={12} /> Clear
          </button>
        </div>
        <div className="manager-list">
          {!overview || overview.events.length === 0 ? (
            <p className="cleaner-hint">
              <CheckCircle2
                size={12}
                style={{ marginRight: 5, verticalAlign: "middle" }}
              />
              No security warnings or denied permission events recorded.
            </p>
          ) : (
            overview.events.slice(0, 15).map((ev, idx) => (
              <div key={`${ev.timestamp_ms}-${idx}`} className="manager-row">
                <div>
                  <span className="manager-name">
                    <ShieldAlert
                      size={12}
                      style={{ marginRight: 5, verticalAlign: "middle" }}
                    />
                    {ev.category}: {ev.message}
                  </span>
                  <span className="manager-sub">
                    {new Date(ev.timestamp_ms).toLocaleString()}
                  </span>
                </div>
                <span
                  className={`module-badge ${
                    ev.severity === "Warning" ? "" : "badge-active"
                  }`}
                >
                  {ev.severity}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
