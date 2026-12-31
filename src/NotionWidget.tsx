import { FormEvent, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Check,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
  Settings2,
  X,
} from "lucide-react";
import { useWindowAnimation } from "./windowAnimator";
import "./widgets.css";

interface NotionConfigStatus {
  configured: boolean;
  database_id: string;
}

interface NotionTask {
  id: string;
  title: string;
  completed: boolean;
  check_prop_name: string;
  check_prop_type: string;
}

export default function NotionWidget() {
  const [configured, setConfigured] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [token, setToken] = useState("");
  const [databaseId, setDatabaseId] = useState("");
  const [tasks, setTasks] = useState<NotionTask[]>([]);
  const [newTask, setNewTask] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const {
    focused,
    maximized,
    isClosing,
    animStyle,
    requestClose,
    requestMinimize,
    requestToggleMaximize,
  } = useWindowAnimation("notion");

  useEffect(() => {
    document.body.classList.add("widget-mode");
    return () => document.body.classList.remove("widget-mode");
  }, []);

  const loadTasks = () => {
    setLoading(true);
    setError("");
    invoke<NotionTask[]>("fetch_notion_tasks")
      .then((list) => setTasks(list))
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    invoke<NotionConfigStatus>("get_notion_config")
      .then((cfg) => {
        setConfigured(cfg.configured);
        setDatabaseId(cfg.database_id);
        if (cfg.configured) {
          loadTasks();
        } else {
          setShowSetup(true);
        }
      })
      .catch(() => setShowSetup(true));
  }, []);

  const handleSaveConfig = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    invoke<NotionConfigStatus>("save_notion_config", {
      token,
      databaseId,
    })
      .then((res) => {
        setConfigured(res.configured);
        if (res.configured) {
          setShowSetup(false);
          setToken("");
          loadTasks();
        }
      })
      .catch((err) => setError(String(err)));
  };

  const handleToggle = (task: NotionTask) => {
    if (!task.check_prop_name) return;
    const next = !task.completed;
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, completed: next } : t))
    );
    invoke("toggle_notion_task", {
      pageId: task.id,
      propName: task.check_prop_name,
      propType: task.check_prop_type,
      completed: next,
    }).catch((err) => {
      setError(String(err));
      loadTasks();
    });
  };

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!newTask.trim()) return;
    const title = newTask.trim();
    setNewTask("");
    invoke("add_notion_task", { title })
      .then(() => loadTasks())
      .catch((err) => setError(String(err)));
  };

  return (
    <div className={`widget-root ${isClosing ? "is-closing" : ""}`}>
      <div
        className={`widget-card notion-card ${focused ? "is-focused" : "is-blurred"}`}
        style={animStyle}
      >
        <div className="widget-header" data-tauri-drag-region>
          <div className="widget-title-group" data-tauri-drag-region>
            <span className={`widget-dot ${configured ? "active" : ""}`} />
            <span className="widget-label" data-tauri-drag-region>
              Notion
            </span>
          </div>
          <div className="widget-header-right">
            {configured && (
              <button
                type="button"
                className="widget-ctrl-btn"
                onClick={loadTasks}
                title="Refresh"
              >
                <RefreshCw size={10} className={loading ? "spin" : ""} />
              </button>
            )}
            <button
              type="button"
              className="widget-ctrl-btn"
              onClick={() => setShowSetup((s) => !s)}
              title="Notion Settings"
            >
              <Settings2 size={10} />
            </button>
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

        {showSetup ? (
          <form className="notion-setup" onSubmit={handleSaveConfig}>
            <p className="notion-hint">
              Stored locally on your PC. Connect a Notion integration token &amp;
              database ID.
            </p>
            <input
              type="password"
              className="notion-input"
              placeholder="Notion Integration Token (secret_...)"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
            />
            <input
              type="text"
              className="notion-input"
              placeholder="Database ID"
              value={databaseId}
              onChange={(e) => setDatabaseId(e.target.value)}
              required
            />
            {error && <p className="notion-error">{error}</p>}
            <button type="submit" className="glass-primary-btn full-btn">
              Connect Notion
            </button>
          </form>
        ) : (
          <>
            <div className="notion-list">
              {error && <p className="notion-error">{error}</p>}
              {!error && tasks.length === 0 && !loading && (
                <p className="notion-empty">No tasks in this database.</p>
              )}
              {tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  className={`notion-task ${task.completed ? "done" : ""}`}
                  onClick={() => handleToggle(task)}
                >
                  <span className="notion-check">
                    {task.completed && <Check size={10} />}
                  </span>
                  <span className="notion-task-title">{task.title}</span>
                </button>
              ))}
            </div>

            <form className="notion-add-row" onSubmit={handleAdd}>
              <input
                type="text"
                className="notion-add-input"
                placeholder="Add Notion task..."
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
              />
              <button type="submit" className="glass-icon-btn" title="Add task">
                <Plus size={13} />
              </button>
            </form>
          </>
        )}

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
